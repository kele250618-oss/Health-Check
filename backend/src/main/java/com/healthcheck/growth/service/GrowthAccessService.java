package com.healthcheck.growth.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.Exemption;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.dto.MyTestSummary;
import com.healthcheck.growth.domain.GrowthConsent;
import com.healthcheck.growth.domain.GrowthPlan;
import com.healthcheck.growth.dto.ConsentDtos;
import com.healthcheck.growth.mapper.GrowthConsentMapper;
import com.healthcheck.growth.mapper.GrowthPlanMapper;
import com.healthcheck.growth.mapper.GrowthReviewMapper;
import com.healthcheck.mapper.ExemptionMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import com.healthcheck.service.AuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * 综合提升平台统一准入：功能开关（默认关闭）、角色、分用途授权、免测与已发布成绩资格判定。
 * 所有 growth 接口必须先经过本服务，服务端与前端同样受关闭状态约束。
 */
@Service
@RequiredArgsConstructor
public class GrowthAccessService {

    private final AppProperties appProperties;
    private final GrowthConsentMapper consentMapper;
    private final GrowthPlanMapper planMapper;
    private final GrowthReviewMapper reviewMapper;
    private final TestMapper testMapper;
    private final ExemptionMapper exemptionMapper;
    private final AuditService auditService;
    private final Clock clock;

    public AppProperties.Growth props() {
        return appProperties.getGrowth();
    }

    public void requireEnabled() {
        if (!appProperties.getGrowth().isEnabled()) {
            throw ApiException.forbidden("GROWTH_DISABLED",
                    "综合提升平台扩展当前未启用（服务端配置 GROWTH_ENABLED=false），原有体测功能不受影响");
        }
    }

    public SecurityUser requireStudent() {
        SecurityUser user = SecurityUtils.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        return user;
    }

    public SecurityUser requireStaff() {
        SecurityUser user = SecurityUtils.requireUser();
        if (!"TEACHER".equals(user.getRole()) && !"ADMIN".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向教师或管理员");
        }
        return user;
    }

    public SecurityUser requireAdmin() {
        SecurityUser user = SecurityUtils.requireUser();
        if (!"ADMIN".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向管理员");
        }
        return user;
    }

    public static String normalizePurpose(String purpose) {
        if (purpose == null) {
            throw ApiException.unprocessable("INVALID_PURPOSE", "未知的授权用途");
        }
        String p = purpose.trim().toUpperCase();
        if (!GrowthLabels.PURPOSE_LABELS.containsKey(p)) {
            throw ApiException.unprocessable("INVALID_PURPOSE", "未知的授权用途：" + purpose);
        }
        return p;
    }

    public boolean hasConsent(Long studentId, String purpose) {
        GrowthConsent consent = consentMapper.findByStudentAndPurpose(studentId, purpose);
        return consent != null && "ACTIVE".equals(consent.getStatus());
    }

    public void requireConsent(Long studentId, String purpose) {
        if (!hasConsent(studentId, purpose)) {
            throw ApiException.forbidden("CONSENT_REQUIRED",
                    "尚未开启「" + GrowthLabels.label(GrowthLabels.PURPOSE_LABELS, purpose) + "」用途授权，请先在个人设置中授权");
        }
    }

    public List<ConsentDtos.ConsentView> consentViews(Long studentId) {
        List<GrowthConsent> existing = consentMapper.findByStudent(studentId);
        List<ConsentDtos.ConsentView> views = new ArrayList<>();
        for (String purpose : GrowthLabels.PURPOSE_LABELS.keySet()) {
            GrowthConsent match = existing.stream().filter(c -> purpose.equals(c.getPurpose())).findFirst().orElse(null);
            String status = match == null ? "NOT_GRANTED" : match.getStatus();
            String statusLabel = "ACTIVE".equals(status) ? "已授权" : "WITHDRAWN".equals(status) ? "已撤回" : "未授权";
            views.add(new ConsentDtos.ConsentView(purpose, GrowthLabels.PURPOSE_LABELS.get(purpose),
                    GrowthLabels.PURPOSE_DESC.get(purpose), status, statusLabel,
                    match == null ? "v1" : match.getVersion(),
                    match == null ? null : match.getGrantedAt(), match == null ? null : match.getWithdrawnAt()));
        }
        return views;
    }

    @Transactional
    public ConsentDtos.ConsentView grantConsent(SecurityUser student, String purposeRaw, String versionRaw) {
        String purpose = normalizePurpose(purposeRaw);
        String version = versionRaw == null || versionRaw.isBlank() ? "v1" : versionRaw.trim();
        if (version.length() > 20) {
            throw ApiException.unprocessable("INVALID_VERSION", "授权版本号过长");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        GrowthConsent existing = consentMapper.findByStudentAndPurpose(student.getId(), purpose);
        if (existing == null) {
            GrowthConsent consent = new GrowthConsent();
            consent.setStudentId(student.getId());
            consent.setPurpose(purpose);
            consent.setVersion(version);
            consent.setStatus("ACTIVE");
            consent.setGrantedAt(now);
            consentMapper.insert(consent);
        } else {
            consentMapper.updateGrant(existing.getId(), version, now);
        }
        auditService.log(student.getId(), "GROWTH_CONSENT_GRANT", "growth_consent", student.getId(), purpose);
        return consentViews(student.getId()).stream().filter(v -> v.purpose().equals(purpose)).findFirst().orElseThrow();
    }

    @Transactional
    public ConsentDtos.ConsentView withdrawConsent(SecurityUser student, String purposeRaw) {
        String purpose = normalizePurpose(purposeRaw);
        LocalDateTime now = LocalDateTime.now(clock);
        GrowthConsent existing = consentMapper.findByStudentAndPurpose(student.getId(), purpose);
        if (existing != null && "ACTIVE".equals(existing.getStatus())) {
            consentMapper.updateWithdraw(existing.getId(), now);
            if (GrowthLabels.P_PROFILE.equals(purpose)) {
                // 撤回后立即停用已生成的待复核分析，避免继续展示或生成
                reviewMapper.revokePending(student.getId());
            }
            if (GrowthLabels.P_TRAINING.equals(purpose)) {
                // 撤回训练授权：过期计划先归档，仅冻结仍在执行/暂停中的计划
                planMapper.expirePastByStudent(student.getId(), LocalDate.now(clock));
                for (GrowthPlan plan : planMapper.findEffectiveByStudentAll(student.getId())) {
                    planMapper.freeze(plan.getId(), "CONSENT_WITHDRAWN", now);
                }
            }
            auditService.log(student.getId(), "GROWTH_CONSENT_WITHDRAW", "growth_consent", student.getId(), purpose);
        }
        return consentViews(student.getId()).stream().filter(v -> v.purpose().equals(purpose)).findFirst().orElseThrow();
    }

    public ConsentDtos.GrowthStatusResponse status(SecurityUser user) {
        boolean enabled = appProperties.getGrowth().isEnabled();
        String note = enabled
                ? "综合提升平台扩展已启用（GROWTH_ENABLED=true），原有体测功能保持可用。"
                : "综合提升平台扩展当前未启用（GROWTH_ENABLED=false），原有体测功能不受影响。";
        if (!"STUDENT".equals(user.getRole())) {
            return new ConsentDtos.GrowthStatusResponse(enabled, note, List.of(), false, null, null, null,
                    enabled ? "OK" : "GROWTH_DISABLED",
                    enabled ? "教师/管理员可使用模板审核、调整审核、周报复核与班级汇总。" : note, enabled);
        }
        List<ConsentDtos.ConsentView> consents = consentViews(user.getId());
        Eligibility el = eligibility(user.getId());
        MyTestSummary latest = latestPublishedSummary(user.getId());
        String latestTotal = latest == null || latest.getTotal() == null ? null
                : latest.getTotal().stripTrailingZeros().toPlainString();
        return new ConsentDtos.GrowthStatusResponse(enabled, note, consents, latest != null,
                latest == null ? null : latest.getId(), latest == null ? null : latest.getBatchName(), latestTotal,
                el.code(), el.message(), enabled);
    }

    public MyTestSummary latestPublishedSummary(Long studentId) {
        List<MyTestSummary> tests = testMapper.findCurrentPublishedByStudent(studentId);
        return tests.isEmpty() ? null : tests.get(0);
    }

    public List<MyTestSummary> publishedSummaries(Long studentId) {
        return testMapper.findCurrentPublishedByStudent(studentId);
    }

    public TestRecord requireOwnPublished(Long studentId, Long testId) {
        TestRecord test = testMapper.findById(testId);
        if (test == null) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        if (!test.getStudentId().equals(studentId)) {
            throw ApiException.forbidden("FORBIDDEN", "无权访问他人成绩");
        }
        if (!(Boolean.TRUE.equals(test.getIsCurrent()) && "PUBLISHED".equals(test.getStatus()))) {
            throw ApiException.forbidden("NOT_PUBLISHED", "仅可使用本人当前已发布的体测成绩");
        }
        return test;
    }

    public record Eligibility(boolean ok, String code, String message, Long testId, Long batchId, Integer revision,
                              String batchName) {
    }

    /**
     * 训练计划资格：需要当前已发布成绩，且该批次未处于免测待审或已批准免测状态。
     */
    public Eligibility eligibility(Long studentId) {
        MyTestSummary latest = latestPublishedSummary(studentId);
        if (latest == null) {
            return new Eligibility(false, "NO_PUBLISHED_TEST",
                    "尚无已发布体测成绩，暂不能生成个性化训练计划；仍可浏览一般知识、食堂菜单与授权设置。",
                    null, null, null, null);
        }
        Exemption exemption = exemptionMapper.findByBatchAndStudent(latest.getBatchId(), studentId);
        if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
            return new Eligibility(false, "EXEMPT_APPROVED",
                    "该批次已批准免测，系统不会自动下发训练计划；可浏览一般知识与食堂菜单。",
                    latest.getId(), latest.getBatchId(), latest.getRevision(), latest.getBatchName());
        }
        if (exemption != null && "PENDING".equals(exemption.getStatus())) {
            return new Eligibility(false, "EXEMPT_PENDING",
                    "免测申请正在审核中，审核完成前不生成训练计划。",
                    latest.getId(), latest.getBatchId(), latest.getRevision(), latest.getBatchName());
        }
        return new Eligibility(true, "OK", "满足生成个性化训练计划的条件。",
                latest.getId(), latest.getBatchId(), latest.getRevision(), latest.getBatchName());
    }
}