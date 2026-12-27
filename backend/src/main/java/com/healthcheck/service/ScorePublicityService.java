package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.ScorePublicityProperties;
import com.healthcheck.domain.ScoreConfirmation;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.dto.MyTestSummary;
import com.healthcheck.dto.ScoreAppealView;
import com.healthcheck.dto.ScorePublicityView;
import com.healthcheck.mapper.ScoreAppealMapper;
import com.healthcheck.mapper.ScoreConfirmationMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * EXAM-03 学生成绩确认/公示：只读取本人当前已发布版本，公示期由 published_at 动态计算。
 * 确认不改变成绩，也不阻止学生在公示期内另行提交申诉。
 */
@Service
@RequiredArgsConstructor
public class ScorePublicityService {

    private final TestMapper testMapper;
    private final ScoreConfirmationMapper confirmationMapper;
    private final ScoreAppealMapper appealMapper;
    private final AccessService accessService;
    private final AuditService auditService;
    private final ScorePublicityProperties properties;

    public List<ScorePublicityView> listMine() {
        SecurityUser user = requireStudent();
        return buildForStudent(user.getId());
    }

    @Transactional
    public ScorePublicityView confirm(Long testId) {
        SecurityUser user = requireStudent();
        TestRecord test = requireOwnedCurrentPublished(testId, user);
        ScoreConfirmation existing = confirmationMapper.findByTestAndStudent(testId, user.getId());
        if (existing != null) {
            // 重复确认幂等：已确认后即使公示期结束也返回当前状态
            return buildCurrentView(user.getId(), testId);
        }
        LocalDateTime endsAt = publicityEndsAt(test.getPublishedAt());
        if (endsAt == null || LocalDateTime.now().isAfter(endsAt)) {
            throw ApiException.conflict("PUBLICITY_WINDOW_CLOSED", "成绩公示期已结束，无法确认成绩");
        }
        ScoreConfirmation confirmation = new ScoreConfirmation();
        confirmation.setTestId(testId);
        confirmation.setStudentId(user.getId());
        int inserted = confirmationMapper.insert(confirmation);
        if (inserted > 0) {
            auditService.log(user.getId(), "SCORE_CONFIRMED", "TEST", testId,
                    "学生确认成绩无异议（批次 " + test.getBatchId() + "，成绩版本 " + testId + "）");
        }
        return buildCurrentView(user.getId(), testId);
    }

    private List<ScorePublicityView> buildForStudent(Long studentId) {
        List<MyTestSummary> tests = testMapper.findCurrentPublishedByStudent(studentId);
        if (tests.isEmpty()) {
            return List.of();
        }
        Map<Long, ScoreConfirmation> confirmationByTest = new HashMap<>();
        for (ScoreConfirmation confirmation : confirmationMapper.findByStudentId(studentId)) {
            confirmationByTest.put(confirmation.getTestId(), confirmation);
        }
        Map<Long, ScoreAppealView> appealByTest = new HashMap<>();
        for (ScoreAppealView appeal : appealMapper.findViewsByStudent(studentId)) {
            appealByTest.put(appeal.getTestId(), appeal);
        }
        LocalDateTime now = LocalDateTime.now();
        return tests.stream()
                .map(test -> toView(test, confirmationByTest.get(test.getId()), appealByTest.get(test.getId()), now))
                .toList();
    }

    private ScorePublicityView toView(MyTestSummary test, ScoreConfirmation confirmation,
                                      ScoreAppealView appeal, LocalDateTime now) {
        LocalDateTime endsAt = publicityEndsAt(test.getPublishedAt());
        boolean inWindow = endsAt != null && !now.isAfter(endsAt);
        boolean confirmed = confirmation != null;
        ScorePublicityView view = new ScorePublicityView();
        view.setTestId(test.getId());
        view.setBatchId(test.getBatchId());
        view.setBatchName(test.getBatchName());
        view.setTerm(test.getTerm());
        view.setRevision(test.getRevision());
        view.setAttemptType(test.getAttemptType());
        view.setTotal(test.getTotal());
        view.setGrade(test.getGrade());
        view.setPublishedAt(test.getPublishedAt());
        view.setPublicityEndsAt(endsAt);
        view.setInPublicityWindow(inWindow);
        view.setConfirmed(confirmed);
        view.setConfirmedAt(confirmation == null ? null : confirmation.getConfirmedAt());
        view.setAppeal(appeal);
        view.setCanConfirm(inWindow && !confirmed);
        view.setCanAppeal(inWindow && appeal == null);
        view.setCanWithdraw(appeal != null && "PENDING".equals(appeal.getStatus()));
        return view;
    }

    private ScorePublicityView buildCurrentView(Long studentId, Long testId) {
        return buildForStudent(studentId).stream()
                .filter(view -> view.getTestId().equals(testId))
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在"));
    }

    private TestRecord requireOwnedCurrentPublished(Long testId, SecurityUser user) {
        TestRecord test = testMapper.findById(testId);
        if (test == null || !test.getStudentId().equals(user.getId())) {
            // 不区分“不存在”与“他人记录”，避免探测
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        if (!(Boolean.TRUE.equals(test.getIsCurrent()) && "PUBLISHED".equals(test.getStatus()))) {
            throw ApiException.conflict("NOT_CURRENT_PUBLISHED", "仅当前已发布版本可以确认或申诉");
        }
        return test;
    }

    private SecurityUser requireStudent() {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        return user;
    }

    private LocalDateTime publicityEndsAt(LocalDateTime publishedAt) {
        return publishedAt == null ? null : publishedAt.plusDays(properties.getWindowDays());
    }
}
