package com.healthcheck.growth.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.growth.domain.*;
import com.healthcheck.growth.dto.LogDtos;
import com.healthcheck.growth.dto.PlanDtos;
import com.healthcheck.growth.mapper.*;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

@Service
@RequiredArgsConstructor
public class GrowthLogService {

    private final GrowthAccessService accessService;
    private final GrowthPlanService planService;
    private final PlanSessionMapper sessionMapper;
    private final SessionLogMapper logMapper;
    private final GrowthPlanMapper planMapper;
    private final ExerciseTemplateMapper templateMapper;
    private final AuditService auditService;
    private final Clock clock;

    @Transactional
    public LogDtos.LogResponse submitLog(SecurityUser student, Long sessionId, LogDtos.LogRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        if (request == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少打卡内容");
        }
        PlanSession peek = sessionMapper.findById(sessionId);
        if (peek == null) {
            throw ApiException.notFound("SESSION_NOT_FOUND", "训练课次不存在");
        }
        GrowthPlan plan = planMapper.findByIdForUpdate(peek.getPlanId());
        if (plan == null) {
            throw ApiException.notFound("PLAN_NOT_FOUND", "训练计划不存在");
        }
        if (!plan.getStudentId().equals(student.getId())) {
            throw ApiException.forbidden("FORBIDDEN", "无权为他人课次打卡");
        }
        plan = planService.refreshPlanState(plan);
        if (!"ACTIVE".equals(plan.getStatus())) {
            if ("EXPIRED".equals(plan.getStatus())) {
                throw ApiException.conflict("PLAN_EXPIRED", "该训练计划已过期，不能继续打卡或执行训练；请查看历史记录或重新生成新计划");
            }
            if ("PAUSED".equals(plan.getStatus())) {
                throw ApiException.conflict("PLAN_PAUSED", "计划已暂停，不能继续打卡或执行训练；如需恢复请由学生本人提交恢复申请");
            }
            if ("FROZEN".equals(plan.getStatus())) {
                throw ApiException.conflict("PLAN_FROZEN", GrowthLabels.label(GrowthLabels.FREEZE_REASON_TEXT, plan.getFreezeReason()));
            }
            throw ApiException.conflict("PLAN_NOT_ACTIVE", "计划当前状态为 " + plan.getStatus() + "，不能打卡");
        }
        PlanSession session = sessionMapper.findByIdForUpdate(sessionId);
        if (!"SCHEDULED".equals(session.getStatus())) {
            throw ApiException.conflict("SESSION_CANCELLED", "该课次已取消，不能打卡");
        }
        String outcome = request.outcome() == null ? null : request.outcome().trim().toUpperCase();
        if (outcome == null || !GrowthLabels.OUTCOME_LABELS.containsKey(outcome)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "打卡结果仅支持 DONE、PARTIAL、SKIPPED、ABORTED",
                    List.of(new FieldErrorItem("outcome", "不支持的打卡结果")));
        }
        boolean discomfort = Boolean.TRUE.equals(request.discomfort());
        Integer minutes = request.actualMinutes();
        Integer rpe = request.rpe();
        List<FieldErrorItem> errors = new ArrayList<>();
        boolean requiresMetrics = "DONE".equals(outcome) || "PARTIAL".equals(outcome) || ("ABORTED".equals(outcome) && !discomfort);
        if (requiresMetrics) {
            if (minutes == null) {
                errors.add(new FieldErrorItem("actualMinutes", "请填写实际训练分钟数"));
            } else if (minutes <= 0 || minutes > 600) {
                errors.add(new FieldErrorItem("actualMinutes", "实际训练分钟数需在 1 至 600 之间"));
            }
            if (rpe == null) {
                errors.add(new FieldErrorItem("rpe", "请填写主观用力程度 RPE（0~10 的整数）"));
            } else if (rpe < 0 || rpe > 10) {
                errors.add(new FieldErrorItem("rpe", "RPE 需为 0 至 10 的整数"));
            }
        } else {
            if (minutes != null && (minutes <= 0 || minutes > 600)) {
                errors.add(new FieldErrorItem("actualMinutes", "实际训练分钟数需在 1 至 600 之间"));
            }
            if (rpe != null && (rpe < 0 || rpe > 10)) {
                errors.add(new FieldErrorItem("rpe", "RPE 需为 0 至 10 的整数"));
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "打卡内容不符合要求", errors);
        }
        if ("SKIPPED".equals(outcome)) {
            // 跳过不采集 RPE 与时长
            minutes = null;
            rpe = null;
        }
        String reasonCode = request.reasonCode() == null || request.reasonCode().isBlank() ? null : request.reasonCode().trim().toUpperCase();
        if (reasonCode != null && reasonCode.length() > 30) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "原因编码过长",
                    List.of(new FieldErrorItem("reasonCode", "原因编码不能超过 30 个字符")));
        }

        SessionLog existing = logMapper.findBySessionId(sessionId);
        boolean idempotentReplay = false;
        if (existing != null) {
            boolean same = Objects.equals(existing.getOutcome(), outcome)
                    && Objects.equals(existing.getActualMinutes(), minutes)
                    && Objects.equals(existing.getRpe(), rpe)
                    && Boolean.TRUE.equals(existing.getDiscomfort()) == discomfort
                    && Objects.equals(existing.getReasonCode(), reasonCode);
            Integer expected = request.expectedVersion();
            if (same && (expected == null || expected == existing.getVersion())) {
                idempotentReplay = true;
            } else if (expected == null) {
                throw ApiException.conflict("VERSION_CONFLICT", "该课次已有打卡记录，修改内容需携带当前版本号（version=" + existing.getVersion() + "）");
            } else if (expected != existing.getVersion()) {
                throw ApiException.conflict("VERSION_CONFLICT", "打卡记录已被其他操作更新，请刷新后重试");
            }
        } else if (request.expectedVersion() != null && request.expectedVersion() > 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "该课次尚无打卡记录，不能按更新提交");
        }

        List<PlanDtos.AlternativeView> lighter = lighterCandidates(session);
        GrowthDecisionPolicy.Decision decision = GrowthDecisionPolicy.decide(outcome, discomfort, rpe,
                session.getIntensityHigh() == null ? 10 : session.getIntensityHigh(), !lighter.isEmpty());

        SessionLog log = existing == null ? new SessionLog() : existing;
        if (!idempotentReplay) {
            log.setSessionId(sessionId);
            log.setPlanId(plan.getId());
            log.setStudentId(student.getId());
            log.setOutcome(outcome);
            log.setActualMinutes(minutes);
            log.setRpe(rpe);
            log.setDiscomfort(discomfort);
            log.setReasonCode(reasonCode);
            if (existing == null) {
                logMapper.insert(log);
            } else {
                int updated = logMapper.update(log, request.expectedVersion());
                if (updated == 0) {
                    throw ApiException.conflict("VERSION_CONFLICT", "打卡记录已被其他操作更新，请刷新后重试");
                }
            }
            auditService.log(student.getId(), "GROWTH_LOG_SUBMIT", "plan_session", sessionId, outcome);
        }
        boolean pausedNow = false;
        boolean planPaused = "PAUSED".equals(plan.getStatus());
        if (decision.pause() && !idempotentReplay) {
            int paused = planMapper.pause(plan.getId(), "DISCOMFORT", null, LocalDateTime.now(clock), plan.getLockVersion());
            if (paused > 0) {
                pausedNow = true;
                planPaused = true;
                auditService.log(student.getId(), "GROWTH_PLAN_PAUSE", "growth_plan", plan.getId(), "DISCOMFORT");
            }
        }
        SessionLog freshLog = logMapper.findBySessionId(sessionId);
        Integer ownUnits = loadUnits(freshLog);
        List<SessionLog> planLogs = logMapper.findByPlanId(plan.getId());
        int totalLoad = 0;
        boolean complete = true;
        for (SessionLog l : planLogs) {
            Integer units = loadUnits(l);
            if (units == null) {
                complete = false;
            } else {
                totalLoad += units;
            }
        }
        String recommendedAction;
        String hint;
        if (decision.pause()) {
            recommendedAction = "PAUSED";
            hint = "停止入口保持可见；恢复需本人提交恢复申请并经教师确认，系统不会自动恢复。";
        } else if (decision.ease()) {
            recommendedAction = "CONFIRM_LIGHTER_OR_REST";
            hint = "请到计划页确认较轻替代或休息调整；未确认前下一次安排保持不变。";
        } else if (decision.manualReview()) {
            recommendedAction = "REQUEST_MANUAL_ADJUSTMENT";
            hint = "可提交人工调整申请，由教师审核后生效。";
        } else {
            recommendedAction = "KEEP";
            hint = "无需调整；系统不会自动提高强度。";
        }
        PlanSession refreshed = sessionMapper.findById(sessionId);
        PlanDtos.SessionView sessionView = planService.toSessionView(refreshed, freshLog);
        PlanDtos.SessionLogView logView = new PlanDtos.SessionLogView(freshLog.getId(), freshLog.getOutcome(),
                freshLog.getActualMinutes(), freshLog.getRpe(), Boolean.TRUE.equals(freshLog.getDiscomfort()),
                freshLog.getReasonCode(), freshLog.getVersion(), freshLog.getUpdatedAt());
        String message = idempotentReplay ? "重复提交相同打卡，已幂等返回原记录，未重复累计。" : decision.message();
        return new LogDtos.LogResponse(sessionView, logView, refreshed.getVersion(), decision.code(), message,
                planPaused, pausedNow, ownUnits, totalLoad, complete,
                decision.ease() ? lighter : List.of(), recommendedAction, hint);
    }

    public Integer loadUnits(SessionLog log) {
        if (log == null || log.getActualMinutes() == null || log.getRpe() == null) {
            return null;
        }
        if (!("DONE".equals(log.getOutcome()) || "PARTIAL".equals(log.getOutcome()))) {
            return null;
        }
        return log.getActualMinutes() * log.getRpe();
    }

    /**
     * 本人打卡记录（只读）：按课次日期倒序返回最近 limit 条（默认 50，最大 200）。
     * 决策文案复用与提交打卡相同的 GrowthDecisionPolicy 口径，不落库、不改变任何数据。
     */
    public List<LogDtos.LogHistoryItem> history(SecurityUser student, Integer limit) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        int max = limit == null ? 50 : Math.max(1, Math.min(limit, 200));
        List<LogDtos.LogHistoryItem> items = new ArrayList<>();
        for (SessionLog log : logMapper.findByStudent(student.getId())) {
            if (items.size() >= max) {
                break;
            }
            PlanSession session = sessionMapper.findById(log.getSessionId());
            if (session == null) {
                continue;
            }
            PlanDtos.SessionView view = planService.toSessionView(session, log);
            GrowthDecisionPolicy.Decision decision = decide(session, log.getOutcome(),
                    Boolean.TRUE.equals(log.getDiscomfort()), log.getRpe());
            String startTime = session.getStartTime() == null ? null
                    : session.getStartTime().format(DateTimeFormatter.ofPattern("HH:mm"));
            items.add(new LogDtos.LogHistoryItem(log.getId(), session.getId(), log.getPlanId(),
                    session.getSessionDate(), session.getSlot(), startTime, view.name(), view.category(),
                    log.getOutcome(), GrowthLabels.label(GrowthLabels.OUTCOME_LABELS, log.getOutcome()),
                    log.getActualMinutes(), log.getRpe(), Boolean.TRUE.equals(log.getDiscomfort()),
                    log.getReasonCode(), loadUnits(log), log.getVersion(), log.getUpdatedAt(),
                    decision.code(), decision.message()));
        }
        return items;
    }

    private GrowthDecisionPolicy.Decision decide(PlanSession session, String outcome, boolean discomfort, Integer rpe) {
        List<PlanDtos.AlternativeView> lighter = lighterCandidates(session);
        return GrowthDecisionPolicy.decide(outcome, discomfort, rpe,
                session.getIntensityHigh() == null ? 10 : session.getIntensityHigh(), !lighter.isEmpty());
    }

    private List<PlanDtos.AlternativeView> lighterCandidates(PlanSession session) {
        List<PlanDtos.AlternativeView> list = new ArrayList<>();
        ExerciseTemplate current = templateMapper.findById(session.getTemplateId());
        if (current == null || current.getAlternatives() == null || current.getAlternatives().isBlank()) {
            return list;
        }
        for (String code : GrowthPlanService.splitCodes(current.getAlternatives())) {
            ExerciseTemplate alt = templateMapper.findEnabledByCode(code);
            if (alt != null && alt.getIntensityHigh() < session.getIntensityHigh()) {
                list.add(new PlanDtos.AlternativeView(alt.getId(), alt.getCode(), alt.getName(), alt.getDurationMinutes(),
                        alt.getIntensityLow(), alt.getIntensityHigh(), alt.getVenue(), alt.getEquipment()));
            }
        }
        return list;
    }
}