package com.healthcheck.growth.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.User;
import com.healthcheck.dto.ComparisonResponse;
import com.healthcheck.dto.MyTestSummary;
import com.healthcheck.growth.domain.GrowthPlan;
import com.healthcheck.growth.domain.GrowthReview;
import com.healthcheck.growth.domain.PlanSession;
import com.healthcheck.growth.domain.SessionLog;
import com.healthcheck.growth.dto.PlanDtos;
import com.healthcheck.growth.dto.ProfileDtos;
import com.healthcheck.growth.dto.ReviewDtos;
import com.healthcheck.growth.mapper.GrowthPlanMapper;
import com.healthcheck.growth.mapper.GrowthReviewMapper;
import com.healthcheck.growth.mapper.PlanSessionMapper;
import com.healthcheck.growth.mapper.SessionLogMapper;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.report.ReportModelClient;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AccessService;
import com.healthcheck.service.AuditService;
import com.healthcheck.service.NotificationService;
import com.healthcheck.service.TestQueryService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

@Service
public class GrowthReviewService {

    private final GrowthAccessService accessService;
    private final GrowthPlanService planService;
    private final GrowthPlanMapper planMapper;
    private final PlanSessionMapper sessionMapper;
    private final SessionLogMapper logMapper;
    private final GrowthReviewMapper reviewMapper;
    private final com.healthcheck.growth.mapper.PlanAdjustmentMapper adjustmentMapper;
    private final GrowthReviewGenerator generator;
    private final TestQueryService testQueryService;
    private final AccessService legacyAccessService;
    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    public GrowthReviewService(GrowthAccessService accessService, GrowthPlanService planService,
                               GrowthPlanMapper planMapper, PlanSessionMapper sessionMapper, SessionLogMapper logMapper,
                               GrowthReviewMapper reviewMapper, com.healthcheck.growth.mapper.PlanAdjustmentMapper adjustmentMapper,
                               ReportModelClient modelClient, com.healthcheck.config.AppProperties appProperties,
                               TestQueryService testQueryService, AccessService legacyAccessService, ClassMapper classMapper,
                               UserMapper userMapper, AuditService auditService, NotificationService notificationService,
                               ObjectMapper objectMapper, Clock clock) {
        this.accessService = accessService;
        this.planService = planService;
        this.planMapper = planMapper;
        this.sessionMapper = sessionMapper;
        this.logMapper = logMapper;
        this.reviewMapper = reviewMapper;
        this.adjustmentMapper = adjustmentMapper;
        this.generator = new GrowthReviewGenerator(modelClient, appProperties, objectMapper);
        this.testQueryService = testQueryService;
        this.legacyAccessService = legacyAccessService;
        this.classMapper = classMapper;
        this.userMapper = userMapper;
        this.auditService = auditService;
        this.notificationService = notificationService;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    // ------------------------------------------------------------------ 学生：周报

    @Transactional
    public ReviewDtos.WeeklyResponse generation(SecurityUser student, ReviewDtos.ReviewGenerateRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_PROFILE);
        LocalDate weekStart = normalizeWeekStart(request == null ? null : request.weekStart());
        GrowthPlan plan = planMapper.findLatestByStudentAndWeek(student.getId(), weekStart);
        if (plan == null) {
            throw ApiException.conflict("NO_PLAN_FOR_WEEK", "该周没有训练计划，无法生成周报");
        }
        WeekContext ctx = buildContext(student, weekStart, plan, request == null ? null : request.baseTestId(),
                request == null ? null : request.otherTestId());
        GrowthReview existing = reviewMapper.findBySource(student.getId(), weekStart, ctx.sourceVersion());
        if (existing != null) {
            if ("REVOKED".equals(existing.getStatus())) {
                throw ApiException.conflict("REVIEW_REVOKED", "该周周报已撤回，同一数据版本不能继续生成；数据更新后可重新生成");
            }
            return toWeeklyResponse(student, ctx, existing, List.of("相同数据版本已存在周报，直接返回原结果，未重复调用模型。"));
        }
        GrowthReviewGenerator.GenerationResult result = generator.generate(ctx.built());
        ReviewContent content = new ReviewContent(ctx.built().stats(), ctx.built().cards(), ctx.retestRows(),
                ctx.retestProvided(), ctx.retestComparable(), ctx.retestNote(), result.templateId(), result.templateText(),
                result.tipId(), result.tipText(), result.citedFacts(), result.conclusionText(), result.modelSource(),
                result.modelName(), result.fallbackReason(), result.fallbackDetail(), result.promptVersion(),
                result.durationMs(), LocalDateTime.now(clock).withNano(0));
        GrowthReview review = new GrowthReview();
        review.setStudentId(student.getId());
        review.setWeekStart(weekStart);
        review.setSourceVersion(ctx.sourceVersion());
        review.setStatus("PENDING_REVIEW");
        review.setContent(writeJson(content));
        review.setModelName(result.modelName());
        review.setModelSource(result.modelSource());
        review.setFallbackReason(result.fallbackReason());
        review.setPromptVersion(result.promptVersion());
        review.setDurationMs(result.durationMs());
        review.setRequestedBy(student.getId());
        reviewMapper.insert(review);
        auditService.log(student.getId(), "GROWTH_REVIEW_GENERATE", "growth_review", review.getId(), result.modelSource());
        notificationService.notifyClassTeachers(classMapper.findStudentClassId(student.getId()),
                NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED,
                "训练周报待复核",
                "学生" + student.getDisplayName() + "（" + student.getLogin()
                        + "）提交了训练周报，请及时复核。",
                "/teacher/growth/reviews");
        GrowthReview fresh = reviewMapper.findById(review.getId());
        return toWeeklyResponse(student, ctx, fresh, List.of("周报解释已生成，状态为「待教师复核」，复核通过前不展示解释内容。"));
    }

    @Transactional
    public ReviewDtos.WeeklyResponse weekly(SecurityUser student, LocalDate weekStartRaw) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_PROFILE);
        LocalDate weekStart = normalizeWeekStart(weekStartRaw);
        GrowthPlan plan = planMapper.findLatestByStudentAndWeek(student.getId(), weekStart);
        if (plan == null) {
            throw ApiException.conflict("NO_PLAN_FOR_WEEK", "该周没有训练计划，暂无周报数据");
        }
        WeekContext ctx = buildContext(student, weekStart, plan, null, null);
        GrowthReview latest = reviewMapper.findLatestByStudentWeek(student.getId(), weekStart);
        List<String> notices = new ArrayList<>();
        if (latest != null && !latest.getSourceVersion().equals(ctx.sourceVersion())) {
            notices.add("本周计划或打卡数据已变化，当前周报与最新数据版本不一致，请重新生成。");
        }
        return toWeeklyResponse(student, ctx, latest, notices);
    }

    public List<ReviewDtos.ReviewView> listMine(SecurityUser student) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_PROFILE);
        List<ReviewDtos.ReviewView> views = new ArrayList<>();
        for (GrowthReview r : reviewMapper.findByStudent(student.getId())) {
            views.add(toReviewView(r, null, false));
        }
        return views;
    }

    @Transactional
    public ReviewDtos.ReviewView revokeMine(SecurityUser student, Long reviewId) {
        accessService.requireEnabled();
        GrowthReview review = reviewMapper.findByIdForUpdate(reviewId);
        if (review == null) {
            throw ApiException.notFound("REVIEW_NOT_FOUND", "周报不存在");
        }
        if (!review.getStudentId().equals(student.getId())) {
            throw ApiException.forbidden("FORBIDDEN", "无权撤回他人的周报");
        }
        if (!"PENDING_REVIEW".equals(review.getStatus()) && !"APPROVED".equals(review.getStatus())) {
            throw ApiException.conflict("REVIEW_NOT_REVOCABLE", "仅待复核或已复核的周报可以撤回（当前状态：" + review.getStatus() + "）");
        }
        reviewMapper.revokeById(reviewId);
        auditService.log(student.getId(), "GROWTH_REVIEW_REVOKE", "growth_review", reviewId, "STUDENT_REVOKE");
        return toReviewView(reviewMapper.findById(reviewId), null, false);
    }

    // ------------------------------------------------------------------ 教师：复核与班级汇总

    public List<ReviewDtos.ReviewView> teacherList(SecurityUser staff, Long classId, String status) {
        accessService.requireEnabled();
        accessService.requireStaff();
        legacyAccessService.requireStaffClassAccess(classId);
        String normalized = status == null || status.isBlank() ? "PENDING_REVIEW" : status.trim().toUpperCase();
        if (!GrowthLabels.REVIEW_STATUS_LABELS.containsKey(normalized)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "不支持的周报状态筛选",
                    List.of(new FieldErrorItem("status", "支持 PENDING_REVIEW、APPROVED、REJECTED、REVOKED")));
        }
        List<ReviewDtos.ReviewView> views = new ArrayList<>();
        for (GrowthReview r : reviewMapper.findByClassAndStatus(classId, normalized)) {
            User u = userMapper.findById(r.getStudentId());
            views.add(toReviewView(r, u, true));
        }
        return views;
    }

    @Transactional
    public ReviewDtos.ReviewView teacherReview(SecurityUser staff, Long reviewId, String decisionRaw, String commentRaw) {
        accessService.requireEnabled();
        accessService.requireStaff();
        GrowthReview review = reviewMapper.findByIdForUpdate(reviewId);
        if (review == null) {
            throw ApiException.notFound("REVIEW_NOT_FOUND", "周报不存在");
        }
        requireStaffForStudent(staff, review.getStudentId());
        if (!"PENDING_REVIEW".equals(review.getStatus())) {
            throw ApiException.conflict("ALREADY_REVIEWED", "该周报已处理或已撤回，不能重复复核（当前状态：" + review.getStatus() + "）");
        }
        String decision = decisionRaw == null ? null : decisionRaw.trim().toUpperCase();
        if (!"APPROVE".equals(decision) && !"REJECT".equals(decision)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "复核结果仅支持 APPROVE 或 REJECT",
                    List.of(new FieldErrorItem("decision", "复核结果不能为空")));
        }
        String comment = commentRaw == null ? null : truncate(commentRaw.trim(), 300);
        String newStatus = "APPROVE".equals(decision) ? "APPROVED" : "REJECTED";
        int updated = reviewMapper.review(reviewId, newStatus, staff.getId(), comment);
        if (updated == 0) {
            throw ApiException.conflict("ALREADY_REVIEWED", "该周报已被其他操作处理，请刷新后重试");
        }
        auditService.log(staff.getId(), "GROWTH_REVIEW_REVIEW", "growth_review", reviewId, newStatus);
        return toReviewView(reviewMapper.findById(reviewId), userMapper.findById(review.getStudentId()), true);
    }

    public ReviewDtos.TeacherClassGrowthResponse classGrowth(SecurityUser staff, Long classId, LocalDate weekStartRaw) {
        accessService.requireEnabled();
        accessService.requireStaff();
        legacyAccessService.requireStaffClassAccess(classId);
        ClassEntity clazz = classMapper.findById(classId);
        if (clazz == null) {
            throw ApiException.notFound("CLASS_NOT_FOUND", "班级不存在");
        }
        LocalDate weekStart = normalizeWeekStart(weekStartRaw);
        LocalDate weekEnd = weekStart.plusDays(6);
        boolean adminGovernanceView = legacyAccessService.isAdmin(staff);
        List<User> students = classMapper.findStudents(classId);
        Set<Long> studentIds = new HashSet<>();
        students.forEach(s -> studentIds.add(s.getId()));
        Map<Long, GrowthPlan> planByStudent = new LinkedHashMap<>();
        for (GrowthPlan p : planMapper.findByWeek(weekStart)) {
            if (studentIds.contains(p.getStudentId())) {
                planByStudent.putIfAbsent(p.getStudentId(), p);
            }
        }
        int participantCount = planByStudent.size();
        int planCount = planByStudent.size();
        int minStudents = Math.max(1, accessService.props().getSmallGroupMinStudents());
        Set<Long> planIds = new HashSet<>();
        planByStudent.values().forEach(p -> planIds.add(p.getId()));
        int pendingAdjustments = 0;
        for (var adj : adjustmentMapper.findByClassAndStatus(classId, "PENDING")) {
            if (planIds.contains(adj.getPlanId())) {
                pendingAdjustments++;
            }
        }
        int pendingReviews = 0;
        for (GrowthReview r : reviewMapper.findByClassAndStatus(classId, "PENDING_REVIEW")) {
            if (r.getWeekStart().equals(weekStart)) {
                pendingReviews++;
            }
        }
        List<String> notices = new ArrayList<>(List.of(
                "班级汇总仅统计已确认训练计划的在班学生，按周聚合，不展示任何学生个人明细。"));
        if (adminGovernanceView) {
            notices.add("管理员治理视角：可查看全部班级聚合汇总用于系统核查；不展示学生个人明细与排名，小样本查看会记入审计日志。");
        } else {
            notices.add("参与学生少于 " + minStudents + " 人时隐藏全部汇总数字，避免小群体可识别。");
        }
        if (participantCount < minStudents && !adminGovernanceView) {
            String msg = "参与学生 " + participantCount + " 人，少于 " + minStudents + " 人，为保护隐私不展示班级汇总。";
            return new ReviewDtos.TeacherClassGrowthResponse(classId, clazz.getName(), weekStart, weekEnd, true,
                    "SMALL_GROUP", msg, participantCount, planCount, 0, 0, 0, null, "—", List.of(),
                    pendingAdjustments, pendingReviews, notices);
        }
        if (participantCount < minStudents) {
            auditService.log(staff.getId(), "GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW", "class", classId,
                    "weekStart=" + weekStart + ",participantCount=" + participantCount);
        }
        int due = 0, done = 0, partial = 0;
        Map<String, Integer> focusCounts = new LinkedHashMap<>();
        Map<String, String> focusNames = new LinkedHashMap<>();
        LocalDate today = LocalDate.now(clock);
        for (Map.Entry<Long, GrowthPlan> e : planByStudent.entrySet()) {
            GrowthPlan plan = e.getValue();
            if (plan.getGoalItemCode() != null) {
                focusCounts.merge(plan.getGoalItemCode(), 1, Integer::sum);
                focusNames.putIfAbsent(plan.getGoalItemCode(),
                        plan.getGoalItemName() == null ? plan.getGoalItemCode() : plan.getGoalItemName());
            }
            Map<Long, SessionLog> logs = new HashMap<>();
            for (SessionLog l : logMapper.findByPlanId(plan.getId())) {
                logs.put(l.getSessionId(), l);
            }
            for (PlanSession s : sessionMapper.findByPlanId(plan.getId())) {
                if ("CANCELLED".equals(s.getStatus()) || s.getSessionDate().isAfter(today)) {
                    continue;
                }
                due++;
                SessionLog log = logs.get(s.getId());
                if (log == null || log.getOutcome() == null) {
                    continue;
                }
                if ("DONE".equals(log.getOutcome())) {
                    done++;
                } else if ("PARTIAL".equals(log.getOutcome())) {
                    partial++;
                }
            }
        }
        Double rate = due == 0 ? null : (double) done / (double) due;
        List<ReviewDtos.FocusItemCount> focus = new ArrayList<>();
        focusCounts.entrySet().stream()
                .sorted((a, b) -> {
                    int c = Integer.compare(b.getValue(), a.getValue());
                    return c != 0 ? c : a.getKey().compareTo(b.getKey());
                })
                .forEach(en -> focus.add(new ReviewDtos.FocusItemCount(en.getKey(), focusNames.get(en.getKey()), en.getValue())));
        String rateText = rate == null ? "暂无到期任务" : WeeklyReviewBuilder.percent(round4(rate));
        return new ReviewDtos.TeacherClassGrowthResponse(classId, clazz.getName(), weekStart, weekEnd, false, null, null,
                participantCount, planCount, due, done, partial, rate == null ? null : round4(rate), rateText, focus,
                pendingAdjustments, pendingReviews, notices);
    }

    // ------------------------------------------------------------------ 内部

    private record WeekContext(GrowthPlan plan, List<PlanSession> sessions, Map<Long, SessionLog> logs,
                               WeeklyReviewBuilder.BuiltReview built, String sourceVersion,
                               List<ReviewDtos.RetestRow> retestRows, boolean retestProvided,
                               boolean retestComparable, String retestNote) {
    }

    public record ReviewContent(ReviewDtos.WeekStatsView stats, List<ReviewDtos.CardView> cards,
                                List<ReviewDtos.RetestRow> retestRows, boolean retestProvided,
                                boolean retestComparable, String retestNote, String templateId, String templateText,
                                String tipId, String tipText, List<String> citedFacts, String conclusionText,
                                String modelSource, String modelName, String fallbackReason, String fallbackDetail,
                                String promptVersion, int durationMs, LocalDateTime generatedAt) {
    }

    private WeekContext buildContext(SecurityUser student, LocalDate weekStart, GrowthPlan plan, Long baseTestId,
                                     Long otherTestId) {
        LocalDate weekEnd = weekStart.plusDays(6);
        List<PlanSession> all = sessionMapper.findByPlanId(plan.getId());
        List<PlanSession> sessions = new ArrayList<>();
        for (PlanSession s : all) {
            if (!s.getSessionDate().isBefore(weekStart) && !s.getSessionDate().isAfter(weekEnd)) {
                sessions.add(s);
            }
        }
        sessions.sort(Comparator.comparing(PlanSession::getSessionDate).thenComparing(PlanSession::getStartTime));
        Map<Long, SessionLog> logs = new LinkedHashMap<>();
        for (PlanSession s : sessions) {
            SessionLog log = logMapper.findBySessionId(s.getId());
            if (log != null) {
                logs.put(s.getId(), log);
            }
        }
        boolean retestProvided = baseTestId != null || otherTestId != null;
        boolean retestComparable = false;
        String retestNote = null;
        List<ReviewDtos.RetestRow> rows = List.of();
        if (!retestProvided) {
            List<MyTestSummary> published = accessService.publishedSummaries(student.getId());
            if (published.size() >= 2) {
                baseTestId = published.get(1).getId();
                otherTestId = published.get(0).getId();
                retestProvided = true;
            }
        }
        if (retestProvided) {
            if (baseTestId == null || otherTestId == null) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "复测对比需同时选择两次已发布的成绩",
                        List.of(new FieldErrorItem("baseTestId", "需同时提供 baseTestId 与 otherTestId")));
            }
            accessService.requireOwnPublished(student.getId(), baseTestId);
            accessService.requireOwnPublished(student.getId(), otherTestId);
            ComparisonResponse cmp = testQueryService.compare(baseTestId, otherTestId);
            retestComparable = cmp.comparable();
            retestNote = cmp.reason();
            if (cmp.comparable() && cmp.items() != null) {
                rows = buildRetestRows(cmp);
            }
        }
        WeeklyReviewBuilder.BuilderInput input = new WeeklyReviewBuilder.BuilderInput(weekStart, LocalDate.now(clock),
                plan.getStatus(), plan.getGoalItemName(), sessions, logs, rows, retestProvided, retestComparable,
                retestNote, planService.prescriptionSourceOf(plan));
        WeeklyReviewBuilder.BuiltReview built = WeeklyReviewBuilder.build(input);
        return new WeekContext(plan, sessions, logs, built, sourceVersion(plan, sessions, logs), rows,
                retestProvided, retestComparable, retestNote);
    }

    private List<ReviewDtos.RetestRow> buildRetestRows(ComparisonResponse cmp) {
        List<ReviewDtos.RetestRow> rows = new ArrayList<>();
        for (ComparisonResponse.ComparisonItem item : cmp.items()) {
            boolean lower = ("s".equalsIgnoreCase(item.unit()));
            String direction = lower ? "LOWER" : "HIGHER";
            var rawDelta = item.otherValue() == null || item.baseValue() == null ? null : item.otherValue().subtract(item.baseValue());
            String rawText = rawDelta == null ? "—"
                    : (lower ? "减少 " + rawDelta.abs().stripTrailingZeros().toPlainString() + " 秒"
                    : "增加 " + rawDelta.abs().stripTrailingZeros().toPlainString() + " " + item.unit());
            if (rawDelta != null && rawDelta.signum() == 0) {
                rawText = "持平";
            } else if (rawDelta != null && rawDelta.signum() < 0 && !lower) {
                rawText = "减少 " + rawDelta.abs().stripTrailingZeros().toPlainString() + " " + item.unit();
            } else if (rawDelta != null && rawDelta.signum() < 0 && lower) {
                rawText = "减少 " + rawDelta.abs().stripTrailingZeros().toPlainString() + " 秒";
            }
            var ptsDelta = item.pointsDelta();
            String pointsText = ptsDelta == null ? "—" : (ptsDelta.signum() > 0 ? "+" : "") + ptsDelta.stripTrailingZeros().toPlainString() + " 分";
            rows.add(new ReviewDtos.RetestRow(item.itemCode(), item.itemName(), item.unit(), direction, item.baseValue(),
                    item.otherValue(), rawDelta, rawText, item.basePoints(), item.otherPoints(), ptsDelta, pointsText));
        }
        return rows;
    }

    private String sourceVersion(GrowthPlan plan, List<PlanSession> sessions, Map<Long, SessionLog> logs) {
        StringBuilder sb = new StringBuilder();
        sb.append('W').append(plan.getWeekStart()).append("|P").append(plan.getId()).append('|').append(plan.getStatus())
                .append("|v").append(plan.getVersion()).append('|');
        for (PlanSession s : sessions) {
            SessionLog log = logs.get(s.getId());
            sb.append(s.getId()).append(':').append(s.getVersion()).append(':').append(s.getStatus()).append(':')
                    .append(s.getTemplateCode()).append(':').append(s.getDurationMinutes()).append(':')
                    .append(s.getIntensityHigh());
            if (log != null) {
                sb.append(':').append(log.getId()).append(':').append(log.getVersion()).append(':').append(log.getOutcome())
                        .append(':').append(log.getActualMinutes()).append(':').append(log.getRpe()).append(':')
                        .append(Boolean.TRUE.equals(log.getDiscomfort()) ? 1 : 0);
            }
            sb.append(';');
        }
        sb.append("|C").append(plan.getTestId()).append(':').append(plan.getTestRevision());
        return "W" + plan.getWeekStart() + "-P" + plan.getId() + "-" + sha256(sb.toString()).substring(0, 16);
    }

    private ReviewDtos.WeeklyResponse toWeeklyResponse(SecurityUser student, WeekContext ctx, GrowthReview review,
                                                       List<String> extraNotices) {
        List<PlanDtos.SessionView> sessionViews = new ArrayList<>();
        for (PlanSession s : ctx.sessions()) {
            sessionViews.add(planService.toSessionView(s, ctx.logs().get(s.getId())));
        }
        String status = review == null ? null : review.getStatus();
        boolean fresh = review != null && review.getSourceVersion().equals(ctx.sourceVersion());
        boolean visible = review != null && "APPROVED".equals(review.getStatus()) && fresh;
        ReviewContent content = review == null ? null : readContent(review.getContent());
        ReviewDtos.ExplanationView explanation = null;
        if (visible && content != null) {
            explanation = new ReviewDtos.ExplanationView(content.templateId(), content.templateText(), content.tipId(),
                    content.tipText(), content.modelSource(), content.modelName(), content.fallbackReason(),
                    fallbackText(content), content.conclusionText(), content.durationMs(), content.generatedAt());
        }
        List<String> notices = new ArrayList<>(ctx.built().notices());
        if (review != null && "PENDING_REVIEW".equals(status)) {
            notices.add("周报解释待教师复核，复核通过前不展示解释内容。");
        }
        if (review != null && "REJECTED".equals(status)) {
            notices.add("周报解释未通过教师复核（" + (review.getReviewComment() == null ? "无备注" : review.getReviewComment()) + "），不展示解释内容。");
        }
        if (review != null && "REVOKED".equals(status)) {
            notices.add("该周报已撤回，不展示解释内容，同一数据版本不能继续生成。");
        }
        if (review != null && !fresh && "APPROVED".equals(status)) {
            notices.add("数据版本已变化，之前的已复核解释不再展示，请重新生成并等待复核。");
        }
        notices.addAll(extraNotices);
        List<ProfileDtos.TestOption> options = new ArrayList<>();
        for (MyTestSummary t : accessService.publishedSummaries(student.getId())) {
            options.add(new ProfileDtos.TestOption(t.getId(), t.getBatchId(), t.getBatchName(), t.getTerm(), t.getTotal(),
                    t.getGrade(), t.getPublishedAt(), t.getRevision(), t.getRuleSetCode(), t.getRuleSetVersion(),
                    Boolean.TRUE.equals(t.getRuleSetDemo()), t.getAttemptType()));
        }
        return new ReviewDtos.WeeklyResponse(ctx.built().stats().weekStart(), ctx.built().stats().weekEnd(), ctx.plan().getId(),
                ctx.plan().getStatus(), GrowthLabels.label(GrowthLabels.PLAN_STATUS_LABELS, ctx.plan().getStatus()),
                ctx.plan().getGoalItemCode(), ctx.plan().getGoalItemName(), ctx.built().stats(), ctx.built().cards(),
                sessionViews, review == null ? null : review.getId(), status,
                status == null ? "未生成" : GrowthLabels.label(GrowthLabels.REVIEW_STATUS_LABELS, status), visible,
                explanation, options, notices, ctx.plan().getPrescriptionId(), planService.prescriptionSourceOf(ctx.plan()));
    }

    private String fallbackText(ReviewContent content) {
        if ("FALLBACK".equals(content.modelSource())) {
            String reason = content.fallbackReason() == null ? "UNKNOWN" : content.fallbackReason();
            return "模型未通过校验或不可用（原因：" + reason + "），已回退为规则首选候选。";
        }
        if ("TEMPLATE".equals(content.modelSource())) {
            return "候选唯一，由规则直接渲染，未调用模型。";
        }
        return null;
    }

    /**
     * @param staffViewer true 表示教师/管理员视角：复核人始终可以看到草稿文本；学生视角仅在复核通过后可见。
     *                    explanationVisible 字段恒表示「该解释内容当前是否对学生可见」。
     */
    private ReviewDtos.ReviewView toReviewView(GrowthReview r, User user, boolean staffViewer) {
        ReviewContent content = readContent(r.getContent());
        boolean visible = "APPROVED".equals(r.getStatus());
        boolean showText = staffViewer || visible;
        ReviewDtos.ExplanationView explanation = null;
        if (content != null) {
            explanation = new ReviewDtos.ExplanationView(content.templateId(), showText ? content.templateText() : null,
                    content.tipId(), showText ? content.tipText() : null, content.modelSource(), content.modelName(),
                    content.fallbackReason(), fallbackText(content), showText ? content.conclusionText() : null,
                    content.durationMs(), content.generatedAt());
        }
        GrowthPlan plan = planMapper.findLatestByStudentAndWeek(r.getStudentId(), r.getWeekStart());
        Long prescriptionId = plan == null ? null : plan.getPrescriptionId();
        PlanDtos.PrescriptionSourceView prescriptionSource = plan == null ? null : planService.prescriptionSourceOf(plan);
        return new ReviewDtos.ReviewView(r.getId(), r.getStudentId(), user == null ? null : user.getDisplayName(),
                user == null ? null : user.getLogin(), r.getWeekStart(), r.getSourceVersion(), r.getStatus(),
                GrowthLabels.label(GrowthLabels.REVIEW_STATUS_LABELS, r.getStatus()), r.getModelSource(), r.getModelName(),
                r.getFallbackReason(), r.getPromptVersion(), r.getDurationMs() == null ? 0 : r.getDurationMs(), visible,
                explanation, content == null ? List.of() : content.cards(), r.getCreatedAt(), r.getReviewedAt(),
                r.getReviewComment(), prescriptionId, prescriptionSource);
    }

    private void requireStaffForStudent(SecurityUser staff, Long studentId) {
        if ("ADMIN".equals(staff.getRole())) {
            return;
        }
        for (ClassEntity c : classMapper.findByMember(studentId, "STUDENT")) {
            try {
                legacyAccessService.requireStaffClassAccess(c.getId());
                return;
            } catch (ApiException ignored) {
                // 尝试下一条班级关系
            }
        }
        throw ApiException.forbidden("CLASS_FORBIDDEN", "无权复核其他班级学生的周报");
    }

    private LocalDate normalizeWeekStart(LocalDate raw) {
        LocalDate thisMonday = LocalDate.now(clock).with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        if (raw == null) {
            return thisMonday;
        }
        if (raw.getDayOfWeek() != DayOfWeek.MONDAY) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "周报按周一至周日统计，weekStart 必须为周一",
                    List.of(new FieldErrorItem("weekStart", "需为周一日期")));
        }
        if (raw.isAfter(thisMonday)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "不能查看或生成未来周的周报",
                    List.of(new FieldErrorItem("weekStart", "不能晚于本周一")));
        }
        return raw;
    }

    private ReviewContent readContent(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, new TypeReference<ReviewContent>() {
            });
        } catch (Exception ex) {
            return null;
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new IllegalStateException("无法序列化周报内容", ex);
        }
    }

    private String sha256(String text) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(text.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception ex) {
            throw new IllegalStateException(ex);
        }
    }

    private double round4(double value) {
        return java.math.BigDecimal.valueOf(value).setScale(4, java.math.RoundingMode.HALF_UP).doubleValue();
    }

    private String truncate(String value, int max) {
        if (value == null) return null;
        return value.length() > max ? value.substring(0, max) : value;
    }
}