package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.ScorePublicityProperties;
import com.healthcheck.domain.Batch;
import com.healthcheck.domain.ScoreAppeal;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.dto.RevisionRequest;
import com.healthcheck.dto.ScoreAppealAcceptResponse;
import com.healthcheck.dto.ScoreAppealCreateRequest;
import com.healthcheck.dto.ScoreAppealResolveRequest;
import com.healthcheck.dto.ScoreAppealStaffView;
import com.healthcheck.dto.ScoreAppealView;
import com.healthcheck.dto.TestDetailResponse;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ScoreAppealMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

/**
 * EXAM-03 成绩申诉：学生提交/撤回，教师/管理员列表/驳回/受理。
 * 受理通过既有 TestService.createRevision 进入更正修订状态机；发布后的自动办结由 TestService.publish 直接使用
 * ScoreAppealMapper 完成，本服务不注入到 TestService，避免循环依赖。
 */
@Service
@RequiredArgsConstructor
public class ScoreAppealService {

    private static final Set<String> STATUSES = Set.of("PENDING", "ACCEPTED", "REJECTED", "WITHDRAWN", "CORRECTED");
    private static final String STUDENT_APPEAL_LINK = "/student/history?tab=appeals";

    private final ScoreAppealMapper appealMapper;
    private final TestMapper testMapper;
    private final BatchMapper batchMapper;
    private final TestService testService;
    private final AccessService accessService;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final ScorePublicityProperties properties;

    // ==================== 学生端 ====================

    @Transactional
    public ScoreAppealView submit(Long testId, ScoreAppealCreateRequest request) {
        SecurityUser actor = requireStudent();
        TestRecord test = testMapper.findByIdForUpdate(testId);
        if (test == null || !test.getStudentId().equals(actor.getId())) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        if (!isCurrentPublished(test)) {
            throw ApiException.conflict("NOT_CURRENT_PUBLISHED", "仅当前已发布版本可以提交申诉");
        }
        String reason = validateReason(request == null ? null : request.reason());
        if (appealMapper.findByTestAndStudent(testId, actor.getId()) != null) {
            throw ApiException.conflict("APPEAL_ALREADY_EXISTS", "该成绩版本已提交过申诉，不能重复提交");
        }
        LocalDateTime endsAt = publicityEndsAt(test.getPublishedAt());
        if (endsAt == null || LocalDateTime.now().isAfter(endsAt)) {
            throw ApiException.conflict("PUBLICITY_WINDOW_CLOSED", "成绩公示期已结束，无法提交申诉");
        }
        ScoreAppeal appeal = new ScoreAppeal();
        appeal.setTestId(testId);
        appeal.setBatchId(test.getBatchId());
        appeal.setStudentId(actor.getId());
        appeal.setReason(reason);
        appeal.setStatus("PENDING");
        try {
            appealMapper.insert(appeal);
        } catch (DuplicateKeyException ex) {
            throw ApiException.conflict("APPEAL_ALREADY_EXISTS", "该成绩版本已提交过申诉，不能重复提交");
        }
        auditService.log(actor.getId(), "SCORE_APPEAL_SUBMITTED", "SCORE_APPEAL", appeal.getId(),
                "学生提交成绩申诉（批次 " + test.getBatchId() + "，成绩版本 " + testId + "）");
        Batch batch = batchMapper.findById(test.getBatchId());
        if (batch != null) {
            notificationService.notifyClassTeachers(batch.getClassId(),
                    NotificationService.TYPE_SCORE_APPEAL_SUBMITTED,
                    "有新的成绩申诉待处理",
                    "学生 " + actor.getDisplayName() + "（" + actor.getLogin() + "）对批次「" + batch.getName()
                            + "」修订 " + test.getRevision() + " 的成绩提交了申诉，请前往批次工作台处理。",
                    "/teacher/batches/" + test.getBatchId() + "?tab=appeals");
        }
        return appealMapper.findViewById(appeal.getId());
    }

    @Transactional
    public ScoreAppealView withdraw(Long id) {
        SecurityUser actor = requireStudent();
        ScoreAppeal appeal = appealMapper.findById(id);
        if (appeal == null || !appeal.getStudentId().equals(actor.getId())) {
            // 不区分“不存在”与“他人申诉”，避免探测
            throw ApiException.notFound("APPEAL_NOT_FOUND", "成绩申诉不存在");
        }
        if (!"PENDING".equals(appeal.getStatus())) {
            throw ApiException.conflict("APPEAL_NOT_PENDING", "仅待处理申诉可以撤回");
        }
        if (appealMapper.withdraw(id, actor.getId()) == 0) {
            throw ApiException.conflict("APPEAL_NOT_PENDING", "仅待处理申诉可以撤回");
        }
        auditService.log(actor.getId(), "SCORE_APPEAL_WITHDRAWN", "SCORE_APPEAL", id,
                "学生撤回成绩申诉（批次 " + appeal.getBatchId() + "，成绩版本 " + appeal.getTestId() + "）");
        return appealMapper.findViewById(id);
    }

    // ==================== 教师 / 管理员端 ====================

    public List<ScoreAppealStaffView> listByBatch(Long batchId, String status, String keyword) {
        requireStaff();
        accessService.requireStaffBatchAccess(batchId);
        String normalizedStatus = null;
        if (status != null && !status.isBlank()) {
            normalizedStatus = status.trim().toUpperCase();
            if (!STATUSES.contains(normalizedStatus)) {
                throw ApiException.unprocessable("INVALID_PARAMETER", "申诉状态筛选不合法");
            }
        }
        String kw = keyword == null || keyword.isBlank() ? null : keyword.trim();
        return appealMapper.findStaffViews(batchId, normalizedStatus, kw);
    }

    @Transactional
    public ScoreAppealView reject(Long id, ScoreAppealResolveRequest request) {
        SecurityUser actor = requireStaff();
        ScoreAppeal appeal = requireAppealForStaff(id);
        if (!"PENDING".equals(appeal.getStatus())) {
            throw ApiException.conflict("APPEAL_NOT_PENDING", "仅待处理申诉可以驳回");
        }
        String note = validateNote(request == null ? null : request.note());
        if (appealMapper.reject(id, actor.getId(), note) == 0) {
            throw ApiException.conflict("APPEAL_NOT_PENDING", "仅待处理申诉可以驳回");
        }
        auditService.log(actor.getId(), "SCORE_APPEAL_REJECTED", "SCORE_APPEAL", id,
                "驳回成绩申诉；处理意见：" + note);
        String batchName = batchName(appeal.getBatchId());
        notificationService.notify(appeal.getStudentId(), NotificationService.TYPE_SCORE_APPEAL_REJECTED,
                "成绩申诉已驳回",
                "批次「" + batchName + "」的成绩申诉已驳回，维持原成绩。处理意见：" + note,
                STUDENT_APPEAL_LINK);
        return appealMapper.findViewById(id);
    }

    @Transactional
    public ScoreAppealAcceptResponse accept(Long id, ScoreAppealResolveRequest request) {
        SecurityUser actor = requireStaff();
        ScoreAppeal appeal = requireAppealForStaff(id);
        if (!"PENDING".equals(appeal.getStatus())) {
            throw ApiException.conflict("APPEAL_NOT_PENDING", "仅待处理申诉可以受理");
        }
        TestRecord test = testMapper.findById(appeal.getTestId());
        if (test == null) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        if (!isCurrentPublished(test)) {
            throw ApiException.conflict("NOT_CURRENT_PUBLISHED", "仅当前已发布版本可以受理申诉并创建更正修订");
        }
        String note = validateNote(request == null ? null : request.note());
        String revisionReason = "成绩申诉受理：" + note;
        if (revisionReason.length() > 500) {
            revisionReason = revisionReason.substring(0, 500);
        }
        // 复用既有更正修订状态机；已有进行中修订时抛出 409 ACTIVE_REVISION_EXISTS，事务回滚，申诉保持 PENDING。
        TestDetailResponse revision = testService.createRevision(appeal.getTestId(), new RevisionRequest(revisionReason));
        Long revisionTestId = revision.id();
        if (appealMapper.accept(id, revisionTestId, actor.getId(), note) == 0) {
            throw ApiException.conflict("APPEAL_NOT_PENDING", "仅待处理申诉可以受理");
        }
        auditService.log(actor.getId(), "SCORE_APPEAL_ACCEPTED", "SCORE_APPEAL", id,
                "受理成绩申诉并创建更正修订 " + revisionTestId + "；处理意见：" + note);
        String batchName = batchName(appeal.getBatchId());
        notificationService.notify(appeal.getStudentId(), NotificationService.TYPE_SCORE_APPEAL_ACCEPTED,
                "成绩申诉已受理",
                "批次「" + batchName + "」的成绩申诉已受理，处理意见：" + note + "。教师将继续更正并重新发布成绩，请留意通知。",
                STUDENT_APPEAL_LINK);
        return new ScoreAppealAcceptResponse(appealMapper.findViewById(id), revisionTestId);
    }

    // ==================== 内部校验 ====================

    private ScoreAppeal requireAppealForStaff(Long id) {
        ScoreAppeal appeal = appealMapper.findById(id);
        if (appeal == null) {
            throw ApiException.notFound("APPEAL_NOT_FOUND", "成绩申诉不存在");
        }
        // 教师仅能处理已授权班级；管理员可处理全部；学生调用由控制器角色规则拦截。
        accessService.requireStaffTestAccess(appeal.getTestId());
        return appeal;
    }

    private String validateReason(String raw) {
        String reason = raw == null ? "" : raw.trim();
        if (reason.length() < 10 || reason.length() > 500) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败",
                    List.of(new FieldErrorItem("reason", "申诉理由须为 10~500 个字符")));
        }
        return reason;
    }

    private String validateNote(String raw) {
        String note = raw == null ? "" : raw.trim();
        if (note.length() < 2 || note.length() > 500) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败",
                    List.of(new FieldErrorItem("note", "处理意见须为 2~500 个字符")));
        }
        return note;
    }

    private boolean isCurrentPublished(TestRecord test) {
        return Boolean.TRUE.equals(test.getIsCurrent()) && "PUBLISHED".equals(test.getStatus());
    }

    private LocalDateTime publicityEndsAt(LocalDateTime publishedAt) {
        return publishedAt == null ? null : publishedAt.plusDays(properties.getWindowDays());
    }

    private String batchName(Long batchId) {
        Batch batch = batchMapper.findById(batchId);
        return batch == null ? String.valueOf(batchId) : batch.getName();
    }

    private SecurityUser requireStudent() {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        return user;
    }

    private SecurityUser requireStaff() {
        SecurityUser user = accessService.requireUser();
        if (!accessService.isStaff(user)) {
            throw ApiException.forbidden("FORBIDDEN", "仅教师或管理员可处理成绩申诉");
        }
        return user;
    }
}
