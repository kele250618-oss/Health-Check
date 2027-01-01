package com.healthcheck.growth.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.Batch;
import com.healthcheck.domain.User;
import com.healthcheck.growth.domain.*;
import com.healthcheck.growth.dto.LogDtos;
import com.healthcheck.growth.dto.PlanDtos;
import com.healthcheck.growth.mapper.*;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AccessService;
import com.healthcheck.service.AuditService;
import com.healthcheck.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Service
@RequiredArgsConstructor
public class GrowthAdjustmentService {

    private final GrowthAccessService accessService;
    private final GrowthPlanService planService;
    private final AccessService legacyAccessService;
    private final PlanAdjustmentMapper adjustmentMapper;
    private final GrowthPlanMapper planMapper;
    private final PlanSessionMapper sessionMapper;
    private final SessionLogMapper logMapper;
    private final ExerciseTemplateMapper templateMapper;
    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final GrowthLogService logService;
    private final com.fasterxml.jackson.databind.ObjectMapper objectMapper;
    private final Clock clock;

    // ------------------------------------------------------------------ 学生：确认较轻替代 / 休息 / 申请人工调整

    @Transactional
    public LogDtos.AdjustmentView studentAdjust(SecurityUser student, Long planId, LogDtos.AdjustmentRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        if (request == null || request.type() == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请选择调整类型",
                    List.of(new FieldErrorItem("type", "调整类型不能为空")));
        }
        String type = request.type().trim().toUpperCase();
        if (!"LIGHTER".equals(type) && !"REST".equals(type) && !"MANUAL".equals(type)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "学生可提交的调整类型仅支持 LIGHTER、REST、MANUAL",
                    List.of(new FieldErrorItem("type", "不支持的调整类型")));
        }
        GrowthPlan plan = planMapper.findByIdForUpdate(planId);
        if (plan == null) {
            throw ApiException.notFound("PLAN_NOT_FOUND", "训练计划不存在");
        }
        if (!plan.getStudentId().equals(student.getId())) {
            throw ApiException.forbidden("FORBIDDEN", "无权调整他人的训练计划");
        }
        plan = planService.refreshPlanState(plan);
        if ("EXPIRED".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_EXPIRED", "该训练计划已过期，不能继续调整；请查看历史记录或重新生成新计划");
        }
        if ("PAUSED".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_PAUSED", "计划已暂停，请先提交恢复申请；暂停期间不能调整训练内容");
        }
        if (!"ACTIVE".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_NOT_ACTIVE", "计划当前状态为 " + plan.getStatus() + "，不能调整");
        }
        PlanSession target = resolveTargetSession(plan, request.sessionId());
        if (target == null) {
            throw ApiException.conflict("NO_TARGET_SESSION", "没有可调整的后续课次（均已打卡或已取消）");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        String note = request.note() == null ? null : truncate(request.note().trim(), 300);
        if ("LIGHTER".equals(type)) {
            ExerciseTemplate lighter = resolveLighter(target, request.templateCode());
            String oldSnapshot = target.getTemplateSnapshot();
            String newSnapshot = writeJson(new SnapshotPatch(target.getTemplateSnapshot(), lighter));
            String reason = appendReason(target.getReason(), "调整为已审核的较轻替代「" + lighter.getName() + "」（学生确认，触发：自报 RPE 高于模板上限）");
            int updated = sessionMapper.updateTemplate(target.getId(), lighter.getId(), lighter.getCode(), lighter.getVersion(),
                    newSnapshot, lighter.getDurationMinutes(), lighter.getIntensityLow(), lighter.getIntensityHigh(), reason,
                    target.getVersion());
            if (updated == 0) {
                throw ApiException.conflict("VERSION_CONFLICT", "课次已被其他操作更新，请刷新后重试");
            }
            PlanAdjustment adj = newAdj(plan, target.getId(), "LIGHTER", "RPE_HIGH", "RPE_HIGH", "APPROVED",
                    target.getTemplateCode(), lighter.getCode(), oldSnapshot, newSnapshot, note, student.getId(), now);
            auditService.log(student.getId(), "GROWTH_ADJUST_APPLY", "plan_session", target.getId(), "LIGHTER");
            return planService.toAdjustmentView(adj, null);
        }
        if ("REST".equals(type)) {
            int updated = sessionMapper.updateStatus(target.getId(), "CANCELLED", target.getVersion());
            if (updated == 0) {
                throw ApiException.conflict("VERSION_CONFLICT", "课次已被其他操作更新，请刷新后重试");
            }
            PlanAdjustment adj = newAdj(plan, target.getId(), "REST", "RPE_HIGH", "RPE_HIGH", "APPROVED",
                    target.getTemplateCode(), null, target.getTemplateSnapshot(), null, note, student.getId(), now);
            auditService.log(student.getId(), "GROWTH_ADJUST_APPLY", "plan_session", target.getId(), "REST");
            return planService.toAdjustmentView(adj, null);
        }
        // MANUAL：提交教师处理
        for (PlanAdjustment pending : adjustmentMapper.findPendingByPlan(planId)) {
            if ("MANUAL".equals(pending.getType())) {
                throw ApiException.conflict("ADJUSTMENT_PENDING", "已有待教师处理的人工调整申请，请等待处理结果");
            }
        }
        PlanAdjustment adj = newAdj(plan, target.getId(), "MANUAL", "RPE_HIGH", request.sessionId() == null ? "STUDENT_REQUEST" : "RPE_HIGH",
                "PENDING", target.getTemplateCode(), null, target.getTemplateSnapshot(), null, note, student.getId(), now);
        auditService.log(student.getId(), "GROWTH_ADJUST_REQUEST", "growth_plan", planId, "MANUAL");
        notificationService.notifyClassTeachers(classMapper.findStudentClassId(student.getId()),
                NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED,
                "训练计划调整申请待审核",
                "学生" + student.getDisplayName() + "（" + student.getLogin()
                        + "）提交了训练计划人工调整申请，请及时审核。",
                "/teacher/growth/adjustments");
        return planService.toAdjustmentView(adj, null);
    }

    private PlanSession resolveTargetSession(GrowthPlan plan, Long sessionId) {
        if (sessionId != null) {
            PlanSession s = sessionMapper.findById(sessionId);
            if (s == null || !s.getPlanId().equals(plan.getId())) {
                throw ApiException.notFound("SESSION_NOT_FOUND", "目标课次不属于当前计划");
            }
            if (!"SCHEDULED".equals(s.getStatus()) || logMapper.findBySessionId(s.getId()) != null) {
                throw ApiException.conflict("SESSION_NOT_ADJUSTABLE", "目标课次已打卡或已取消，不能调整");
            }
            return s;
        }
        LocalDate today = LocalDate.now(clock);
        return sessionMapper.findByPlanId(plan.getId()).stream()
                .filter(s -> "SCHEDULED".equals(s.getStatus()))
                .filter(s -> logMapper.findBySessionId(s.getId()) == null)
                .filter(s -> !s.getSessionDate().isBefore(today))
                .findFirst().orElse(null);
    }

    private ExerciseTemplate resolveLighter(PlanSession target, String templateCode) {
        ExerciseTemplate current = templateMapper.findById(target.getTemplateId());
        String code = templateCode == null || templateCode.isBlank() ? null : templateCode.trim().toUpperCase();
        if (code == null) {
            if (current != null && current.getAlternatives() != null) {
                for (String altCode : GrowthPlanService.splitCodes(current.getAlternatives())) {
                    ExerciseTemplate alt = templateMapper.findEnabledByCode(altCode);
                    if (alt != null && alt.getIntensityHigh() < target.getIntensityHigh()) {
                        return alt;
                    }
                }
            }
            throw ApiException.unprocessable("NO_LIGHTER_TEMPLATE", "该课次没有可用的已审核较轻替代，请选择休息或提交人工调整",
                    List.of(new FieldErrorItem("templateCode", "未指定可用的较轻替代模板")));
        }
        ExerciseTemplate alt = templateMapper.findEnabledByCode(code);
        if (alt == null) {
            throw ApiException.unprocessable("NO_LIGHTER_TEMPLATE", "模板 " + code + " 不存在或尚未审核启用",
                    List.of(new FieldErrorItem("templateCode", "模板不存在或未启用")));
        }
        boolean isAlternative = current != null && current.getAlternatives() != null
                && GrowthPlanService.splitCodes(current.getAlternatives()).contains(code);
        if (!isAlternative) {
            throw ApiException.unprocessable("NOT_APPROVED_ALTERNATIVE", "模板 " + code + " 不是当前模板已审核的替代项",
                    List.of(new FieldErrorItem("templateCode", "不是已审核的替代动作")));
        }
        if (alt.getIntensityHigh() >= target.getIntensityHigh()) {
            throw ApiException.unprocessable("NOT_LIGHTER", "所选替代模板强度未低于当前模板，不能作为减轻方案",
                    List.of(new FieldErrorItem("templateCode", "替代模板强度未低于当前模板")));
        }
        return alt;
    }

    private PlanAdjustment newAdj(GrowthPlan plan, Long sessionId, String type, String reasonCode, String triggerType,
                                  String status, String fromCode, String toCode, String oldSnapshot, String newSnapshot,
                                  String note, Long requestedBy, LocalDateTime now) {
        PlanAdjustment adj = new PlanAdjustment();
        adj.setPlanId(plan.getId());
        adj.setStudentId(plan.getStudentId());
        adj.setSessionId(sessionId);
        adj.setType(type);
        adj.setReasonCode(reasonCode);
        adj.setTriggerType(triggerType);
        adj.setStatus(status);
        adj.setFromTemplateCode(fromCode);
        adj.setToTemplateCode(toCode);
        adj.setOldSnapshot(oldSnapshot);
        adj.setNewSnapshot(newSnapshot);
        adj.setNote(note);
        adj.setRequestedBy(requestedBy);
        if ("APPROVED".equals(status)) {
            adj.setReviewedBy(requestedBy);
            adj.setReviewedAt(now);
        }
        adjustmentMapper.insert(adj);
        return adjustmentMapper.findById(adj.getId());
    }

    public record SnapshotPatch(Long templateId, String templateCode, Integer templateVersion, String name,
                                String category, String description, String instructions, String warmup,
                                String cooldown, Integer durationMinutes, Integer intensityLow, Integer intensityHigh,
                                String venue, java.util.Set<String> equipment,
                                List<PlanDtos.AlternativeView> alternatives, String stopTips, String source) {
        public SnapshotPatch(String oldJson, ExerciseTemplate t) {
            this(t.getId(), t.getCode(), t.getVersion(), t.getName(), t.getCategory(), t.getDescription(),
                    t.getInstructions(), t.getWarmup(), t.getCooldown(), t.getDurationMinutes(), t.getIntensityLow(),
                    t.getIntensityHigh(), t.getVenue(), GrowthPlanService.splitCodes(t.getEquipment()), List.of(),
                    t.getStopTips(), t.getSource());
        }
    }

    private String appendReason(String oldReason, String extra) {
        String base = oldReason == null ? "" : oldReason;
        String merged = base.isBlank() ? extra : base + " 调整记录：" + extra;
        return truncate(merged, 500);
    }

    // ------------------------------------------------------------------ 教师：调整队列与审核

    public List<LogDtos.AdjustmentView> teacherList(SecurityUser staff, Long classId, String status) {
        accessService.requireEnabled();
        legacyAccessService.requireStaffClassAccess(classId);
        String normalized = status == null || status.isBlank() ? "PENDING" : status.trim().toUpperCase();
        if (!"PENDING".equals(normalized) && !"APPROVED".equals(normalized) && !"REJECTED".equals(normalized)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "状态仅支持 PENDING、APPROVED、REJECTED",
                    List.of(new FieldErrorItem("status", "不支持的状态筛选")));
        }
        List<LogDtos.AdjustmentView> views = new ArrayList<>();
        for (PlanAdjustment a : adjustmentMapper.findByClassAndStatus(classId, normalized)) {
            User u = userMapper.findById(a.getStudentId());
            views.add(planService.toAdjustmentView(a, u == null ? null : u.getDisplayName()));
        }
        return views;
    }

    @Transactional
    public LogDtos.AdjustmentView teacherReview(SecurityUser staff, Long adjustmentId, LogDtos.AdjustmentReviewRequest request) {
        accessService.requireEnabled();
        accessService.requireStaff();
        PlanAdjustment adj = adjustmentMapper.findByIdForUpdate(adjustmentId);
        if (adj == null) {
            throw ApiException.notFound("ADJUSTMENT_NOT_FOUND", "调整申请不存在");
        }
        GrowthPlan plan = planMapper.findByIdForUpdate(adj.getPlanId());
        if (plan == null) {
            throw ApiException.notFound("PLAN_NOT_FOUND", "训练计划不存在");
        }
        Batch batch = batchMapper.findById(plan.getBatchId());
        legacyAccessService.requireStaffClassAccess(batch.getClassId());
        if (!"PENDING".equals(adj.getStatus())) {
            throw ApiException.conflict("ALREADY_REVIEWED", "该申请已处理，不能重复审核");
        }
        if (request == null || request.decision() == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请选择审核结果",
                    List.of(new FieldErrorItem("decision", "审核结果不能为空")));
        }
        String decision = request.decision().trim().toUpperCase();
        if (!"APPROVE".equals(decision) && !"REJECT".equals(decision)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "审核结果仅支持 APPROVE 或 REJECT",
                    List.of(new FieldErrorItem("decision", "不支持的审核结果")));
        }
        int expected = request.expectedVersion() == null ? adj.getVersion() : request.expectedVersion();
        if (expected != adj.getVersion()) {
            throw ApiException.conflict("VERSION_CONFLICT", "申请已被其他操作更新，请刷新后重试");
        }
        String comment = request.comment() == null ? null : truncate(request.comment().trim(), 300);
        String newStatus = "APPROVE".equals(decision) ? "APPROVED" : "REJECTED";
        LocalDateTime now = LocalDateTime.now(clock);
        plan = planService.refreshPlanState(plan);
        if ("APPROVE".equals(decision) && "EXPIRED".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_EXPIRED", "训练计划已过期，不能继续执行、调整或恢复");
        }
        if ("APPROVE".equals(decision)) {
            if ("RESUME".equals(adj.getType())) {
                if (!"PAUSED".equals(plan.getStatus())) {
                    throw ApiException.conflict("PLAN_NOT_PAUSED", "计划当前不是暂停状态，无需恢复");
                }
                int updated = planMapper.resume(plan.getId(), plan.getLockVersion());
                if (updated == 0) {
                    throw ApiException.conflict("VERSION_CONFLICT", "计划状态已变化，请刷新后重试");
                }
                auditService.log(staff.getId(), "GROWTH_PLAN_RESUME", "growth_plan", plan.getId(), "TEACHER_CONFIRMED");
            } else if ("MANUAL".equals(adj.getType())) {
                if (adj.getSessionId() != null) {
                    PlanSession session = sessionMapper.findByIdForUpdate(adj.getSessionId());
                    if (session != null && "SCHEDULED".equals(session.getStatus()) && logMapper.findBySessionId(session.getId()) == null) {
                        int updated = sessionMapper.updateStatus(session.getId(), "CANCELLED", session.getVersion());
                        if (updated == 0) {
                            throw ApiException.conflict("VERSION_CONFLICT", "课次已被其他操作更新，请刷新后重试");
                        }
                        adj.setNewSnapshot(writeJson(java.util.Map.of("action", "REST", "sessionId", session.getId())));
                    } else {
                        throw ApiException.conflict("SESSION_NOT_ADJUSTABLE", "目标课次已打卡或已取消，无法按休息调整处理");
                    }
                }
            }
        }
        int reviewed = adjustmentMapper.review(adjustmentId, newStatus, staff.getId(), comment, expected);
        if (reviewed == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "申请已被其他操作更新，请刷新后重试");
        }
        auditService.log(staff.getId(), "GROWTH_ADJUST_REVIEW", "plan_adjustment", adjustmentId, newStatus);
        return planService.toAdjustmentView(adjustmentMapper.findById(adjustmentId), null);
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new IllegalStateException("无法序列化调整快照", ex);
        }
    }

    private String truncate(String value, int max) {
        if (value == null) return null;
        return value.length() > max ? value.substring(0, max) : value;
    }
}