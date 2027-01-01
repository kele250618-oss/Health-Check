package com.healthcheck.growth.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.Exemption;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.ext.service.ExtTrainingService;
import com.healthcheck.ext.service.ExtTrainingService.PrescriptionView;
import com.healthcheck.growth.domain.*;
import com.healthcheck.growth.dto.LogDtos;
import com.healthcheck.growth.dto.PlanDtos;
import com.healthcheck.growth.mapper.*;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.ExemptionMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AuditService;
import com.healthcheck.service.NotificationService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.*;

@Service
@RequiredArgsConstructor
public class GrowthPlanService {

    private final GrowthAccessService accessService;
    private final AppProperties appProperties;
    private final ExerciseTemplateMapper templateMapper;
    private final GrowthPlanMapper planMapper;
    private final PlanSessionMapper sessionMapper;
    private final PlanPreviewMapper previewMapper;
    private final SessionLogMapper logMapper;
    private final PlanAdjustmentMapper adjustmentMapper;
    private final SessionRescheduleMapper rescheduleMapper;
    private final TestMapper testMapper;
    private final ExemptionMapper exemptionMapper;
    private final com.healthcheck.mapper.ResultMapper resultMapper;
    private final ClassMapper classMapper;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final ObjectMapper objectMapper;
    private final ExtTrainingService extTrainingService;
    private final Clock clock;

    // ------------------------------------------------------------------ 预览

    @Transactional
    public PlanDtos.PlanPreviewResponse preview(SecurityUser student, PlanDtos.PlanPreviewRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        if (request == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少预览请求参数");
        }
        GrowthAccessService.Eligibility el = accessService.eligibility(student.getId());
        if (!el.ok()) {
            throw ApiException.conflict(el.code(), el.message());
        }
        Long testId = request.testId() != null ? request.testId() : el.testId();
        TestRecord test = accessService.requireOwnPublished(student.getId(), testId);
        PlanDtos.PrescriptionSourceView prescriptionSource = resolvePrescriptionSource(student, request.prescriptionId(), test);
        String focus = request.focus() == null ? null : request.focus().trim();
        if ((focus == null || focus.isBlank()) && prescriptionSource != null && !prescriptionSource.focusItems().isEmpty()) {
            focus = prescriptionSource.focusItems().get(0);
        }
        if (focus == null || focus.isBlank()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请选择训练目标项目",
                    List.of(new FieldErrorItem("focus", "训练目标不能为空")));
        }
        ExerciseTemplate probe = templateMapper.findEnabledByItem(focus).stream().findFirst().orElse(null);
        if (probe == null) {
            throw ApiException.unprocessable("FOCUS_UNSUPPORTED", "目标项目 " + focus + " 暂无已审核启用的训练模板");
        }
        String focusName = focusName(test, focus);
        List<String> notes = new ArrayList<>();
        LocalDate weekStart = resolveWeekStart(student, request.weekStart());
        List<PlanPlanner.TimeWindow> windows = resolveAvailabilityWindows(request.availabilityWindows(), weekStart);
        PlanPlanner.PlannerRequest plannerRequest = toPlannerRequest(request, focus, focusName, prescriptionSource, weekStart, windows);
        List<PlanPlanner.PlannerTemplate> plannerTemplates = templateMapper.findEnabledByItem(focus).stream()
                .map(this::toPlannerTemplate).toList();
        PlanPlanner.PlanResult result = PlanPlanner.plan(plannerRequest, plannerTemplates);

        List<PlanDtos.PlannedSessionView> sessions = new ArrayList<>();
        for (PlanPlanner.PlannedSession planned : result.sessions()) {
            List<PlanDtos.AlternativeView> alternatives = enabledAlternatives(planned.template().alternativeCodes());
            String description = prescriptionSource == null
                    ? planned.template().description()
                    : enrichDescription(planned.template().description(), prescriptionSource);
            String stopTips = prescriptionSource == null
                    ? planned.template().stopTips()
                    : enrichStopTips(planned.template().stopTips(), prescriptionSource);
            String reason = planned.reason();
            if (prescriptionSource != null) {
                reason = truncate(reason + "；已按训练指南 #" + prescriptionSource.prescriptionId()
                        + " 补充运动类型、强度区间与安全提示", 500);
            }
            sessions.add(new PlanDtos.PlannedSessionView(planned.slot().day(), planned.date(), planned.slot().slot(),
                    formatTime(planned.start().toLocalTime()), planned.template().id(),
                    planned.template().code(), planned.template().version(), planned.template().name(),
                    planned.template().category(), planned.template().durationMinutes(),
                    planned.template().intensityLow(), planned.template().intensityHigh(),
                    planned.template().venue(), new ArrayList<>(planned.template().equipment()),
                    reason, description, alternatives,
                    planned.template().warmup(), planned.template().cooldown(), stopTips,
                    prescriptionSource == null ? null : prescriptionSource.prescriptionId(),
                    prescriptionSource == null ? null : prescriptionSource.guideSummary(),
                    prescriptionSource == null ? List.of() : prescriptionSource.safety()));
        }
        List<PlanDtos.UnfilledView> unfilled = result.unfilled().stream()
                .map(u -> new PlanDtos.UnfilledView(u.day(), u.slot(), u.reasonCode(), u.reasonText())).toList();
        if (prescriptionSource != null) {
            notes.add("已引用教师审核通过的训练指南 #" + prescriptionSource.prescriptionId()
                    + "：运动类型与强度区间已写入每次训练内容，安全提示已写入注意事项；确认计划后将保存指南来源与快照。");
        }
        String sourceRevision = "test:" + test.getId() + ":r" + test.getRevision();
        String strategy = appProperties.getGrowth().getStrategyVersion();

        PreviewResult stored = new PreviewResult(sessions, unfilled, notes, result.conflictMessage());
        PlanPreview preview = new PlanPreview();
        preview.setPreviewNo(UUID.randomUUID().toString());
        preview.setStudentId(student.getId());
        preview.setTestId(test.getId());
        preview.setTestRevision(test.getRevision());
        preview.setWeekStart(weekStart);
        preview.setRequestDigest(sha256(canonicalRequest(focus, plannerRequest)
                + "|rx:" + (prescriptionSource == null ? "none"
                : prescriptionSource.prescriptionId() + ":v" + prescriptionSource.sourceLockVersion())));
        preview.setRequestJson(writeJson(plannerRequest));
        preview.setResultJson(writeJson(stored));
        preview.setPrescriptionId(prescriptionSource == null ? null : prescriptionSource.prescriptionId());
        preview.setPrescriptionSnapshot(prescriptionSource == null ? null : writeJson(prescriptionSource));
        preview.setFeasible(result.feasible());
        preview.setStatus("PREVIEW");
        preview.setExpiresAt(LocalDateTime.now(clock).plusMinutes(Math.max(1, appProperties.getGrowth().getPlanPreviewTtlMinutes())));
        previewMapper.insert(preview);
        return new PlanDtos.PlanPreviewResponse(preview.getPreviewNo(), preview.getPreviewNo(), preview.getExpiresAt(),
                test.getId(), test.getRevision(), sourceRevision, weekStart, strategy, focus, focusName,
                plannerRequest.targetSessions(), result.feasible(), result.conflictMessage(), sessions, unfilled, notes,
                prescriptionSource == null ? null : prescriptionSource.prescriptionId(), prescriptionSource);
    }

    private String focusName(TestRecord test, String focus) {
        return resultMapper.findViewsByTestId(test.getId()).stream()
                .filter(v -> v.getItemCode().equals(focus)).map(v -> v.getItemName()).findFirst()
                .orElse(focus);
    }

    /** 校验并解析计划周起始：必须为周一、不早于本周、最多未来 12 周，且不能早于已生效计划的周起始。 */
    private LocalDate resolveWeekStart(SecurityUser student, LocalDate requested) {
        LocalDate current = currentWeekStart();
        if (requested == null) {
            return current;
        }
        if (requested.getDayOfWeek() != DayOfWeek.MONDAY) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "计划周起始日期必须为周一",
                    List.of(new FieldErrorItem("weekStart", "请选择周一作为计划周起始")));
        }
        if (requested.isBefore(current)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "计划周起始不能早于本周（" + current + "）",
                    List.of(new FieldErrorItem("weekStart", "不能选择已过去的周")));
        }
        if (requested.isAfter(current.plusWeeks(12))) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "计划周起始最多可选择未来 12 周内（至 " + current.plusWeeks(12) + "）",
                    List.of(new FieldErrorItem("weekStart", "超出允许的未来周范围")));
        }
        expirePastPlans(student.getId());
        for (GrowthPlan existing : planMapper.findEffectiveByStudentAll(student.getId())) {
            if (existing.getWeekStart() != null && existing.getWeekStart().isAfter(requested)) {
                throw ApiException.unprocessable("VALIDATION_ERROR",
                        "所选周早于已生效计划的周起始（" + existing.getWeekStart() + "），请选择更晚的周",
                        List.of(new FieldErrorItem("weekStart", "不能早于已生效计划")));
            }
        }
        return requested;
    }

    /**
     * 校验精确到秒的可用日期时间区间：最多 7 段、每段 15 分钟–12 小时、必须位于计划周内且不早于当前时间，
     * 不能重叠，也不能在同一天同一半天时段内重复（兼容 plan_sessions 唯一键与 slot 约束）。
     * 返回 null 表示未启用新字段，沿用旧的星期 + 时段逻辑。
     */
    private List<PlanPlanner.TimeWindow> resolveAvailabilityWindows(List<PlanDtos.AvailabilityWindow> raw,
                                                                    LocalDate weekStart) {
        if (raw == null) {
            return null;
        }
        if (raw.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请至少添加一个可用时间区间",
                    List.of(new FieldErrorItem("availabilityWindows", "至少需要一个可用时间区间")));
        }
        if (raw.size() > 7) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "最多可选择 7 个可用时间区间",
                    List.of(new FieldErrorItem("availabilityWindows", "最多 7 个时间区间")));
        }
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        LocalDate weekEnd = weekStart.plusDays(6);
        List<PlanPlanner.TimeWindow> result = new ArrayList<>();
        List<LocalDateTime[]> accepted = new ArrayList<>();
        Set<String> occupiedSlots = new HashSet<>();
        for (int i = 0; i < raw.size(); i++) {
            PlanDtos.AvailabilityWindow w = raw.get(i);
            String field = "availabilityWindows[" + i + "]";
            if (w == null || w.startAt() == null) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "第 " + (i + 1) + " 个时间区间缺少开始时间",
                        List.of(new FieldErrorItem(field + ".startAt", "请选择开始时间")));
            }
            if (w.endAt() == null) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "第 " + (i + 1) + " 个时间区间缺少结束时间",
                        List.of(new FieldErrorItem(field + ".endAt", "请选择结束时间")));
            }
            LocalDateTime start = w.startAt().truncatedTo(ChronoUnit.SECONDS);
            LocalDateTime end = w.endAt().truncatedTo(ChronoUnit.SECONDS);
            if (!start.isBefore(end)) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "第 " + (i + 1) + " 个时间区间的结束时间必须晚于开始时间",
                        List.of(new FieldErrorItem(field + ".endAt", "结束时间必须晚于开始时间")));
            }
            long minutes = Duration.between(start, end).toMinutes();
            if (minutes < 15) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "每个可用时间区间至少 15 分钟",
                        List.of(new FieldErrorItem(field, "时间区间过短（至少 15 分钟）")));
            }
            if (minutes > 12 * 60L) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "每个可用时间区间最长 12 小时",
                        List.of(new FieldErrorItem(field, "时间区间过长（最多 12 小时）")));
            }
            if (start.toLocalDate().isBefore(weekStart) || end.toLocalDate().isAfter(weekEnd)) {
                throw ApiException.unprocessable("VALIDATION_ERROR",
                        "时间区间必须完全位于所选计划周内（" + weekStart + " 至 " + weekEnd + "）",
                        List.of(new FieldErrorItem(field, "不能超出计划周范围")));
            }
            if (start.isBefore(now)) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "第 " + (i + 1) + " 个时间区间的开始时间不能早于当前时间",
                        List.of(new FieldErrorItem(field + ".startAt", "不能选择已经过去的时间")));
            }
            String slotKey = start.toLocalDate() + "|" + PlanPlanner.slotForStart(start).slot();
            if (occupiedSlots.contains(slotKey)) {
                throw ApiException.unprocessable("VALIDATION_ERROR",
                        "同一天同一时段只能选择一个时间区间（" + start.toLocalDate() + " " + PlanPlanner.slotForStart(start).slot() + "）",
                        List.of(new FieldErrorItem(field, "同一日期同一时段重复")));
            }
            for (LocalDateTime[] prev : accepted) {
                if (start.isBefore(prev[1]) && end.isAfter(prev[0])) {
                    throw ApiException.unprocessable("VALIDATION_ERROR", "可用时间区间不能相互重叠",
                            List.of(new FieldErrorItem(field, "与已有时间区间重叠")));
                }
            }
            occupiedSlots.add(slotKey);
            accepted.add(new LocalDateTime[]{start, end});
            result.add(new PlanPlanner.TimeWindow(start, end));
        }
        return result;
    }

    private PlanPlanner.PlannerRequest toPlannerRequest(PlanDtos.PlanPreviewRequest request, String focus, String focusName,
                                                        PlanDtos.PrescriptionSourceView prescriptionSource,
                                                        LocalDate weekStart, List<PlanPlanner.TimeWindow> windows) {
        Integer requestedMax = request.maxMinutes();
        if (requestedMax == null && prescriptionSource != null && prescriptionSource.minutesHigh() != null) {
            requestedMax = Math.min(120, Math.max(5, prescriptionSource.minutesHigh()));
        }
        int maxMinutes = requestedMax == null ? 20 : requestedMax;
        if (maxMinutes < 5 || maxMinutes > 120) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "单次时长上限需在 5 至 120 分钟之间",
                    List.of(new FieldErrorItem("maxMinutes", "需在 5 至 120 分钟之间")));
        }
        Integer requestedSessions = request.targetSessions();
        if (requestedSessions == null && prescriptionSource != null && prescriptionSource.sessionsPerWeek() != null) {
            requestedSessions = Math.min(7, Math.max(1, prescriptionSource.sessionsPerWeek()));
        }
        int targetSessions = requestedSessions == null ? 2 : requestedSessions;
        // 与已审核处方 frequency.sessionsPerWeek（1–7）和前端预填钳制范围保持一致。
        if (targetSessions < 1 || targetSessions > 7) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "每周目标课次需在 1 至 7 次之间",
                    List.of(new FieldErrorItem("targetSessions", "需在 1 至 7 次之间")));
        }
        String venue = request.venue() == null || request.venue().isBlank() ? "ANY" : request.venue().trim().toUpperCase();
        if (!GrowthLabels.VENUE_LABELS.containsKey(venue)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "未知的场地类型：" + venue,
                    List.of(new FieldErrorItem("venue", "未知的场地类型")));
        }
        Set<String> equipment = new LinkedHashSet<>();
        if (request.equipment() != null) {
            for (String e : request.equipment()) {
                if (e == null || e.isBlank()) continue;
                String code = e.trim().toUpperCase();
                if (!GrowthLabels.EQUIPMENT_LABELS.containsKey(code)) {
                    throw ApiException.unprocessable("VALIDATION_ERROR", "未知的器材类型：" + code,
                            List.of(new FieldErrorItem("equipment", "未知的器材类型：" + code)));
                }
                if (!"NONE".equals(code)) {
                    equipment.add(code);
                }
            }
        }
        List<PlanPlanner.Slot> availability = new ArrayList<>();
        if (windows == null) {
            if (request.availability() != null && !request.availability().isEmpty()) {
                for (PlanDtos.Availability a : request.availability()) {
                    if (a == null) continue;
                    String slot = a.slot() == null ? "EVENING" : a.slot().trim().toUpperCase();
                    availability.add(new PlanPlanner.Slot(a.day(), slot));
                }
            } else if (request.days() != null && !request.days().isEmpty()) {
                String slot = request.slot() == null ? "EVENING" : request.slot().trim().toUpperCase();
                for (Integer day : request.days()) {
                    if (day != null) {
                        availability.add(new PlanPlanner.Slot(day, slot));
                    }
                }
            } else if (prescriptionSource != null) {
                // 按指南一键生成：未显式提供可用时段时，按每周课次自动带入默认可用星期与晚上时段。
                String slot = request.slot() == null || request.slot().isBlank() ? "EVENING" : request.slot().trim().toUpperCase();
                for (int day : defaultPrescriptionPlanDays(targetSessions)) {
                    availability.add(new PlanPlanner.Slot(day, slot));
                }
            }
        }
        return new PlanPlanner.PlannerRequest(focus, focusName, weekStart, availability, maxMinutes,
                equipment, venue, targetSessions, windows == null ? List.of() : windows);
    }

    /** 默认可用星期：按每周目标课次均匀错开并优先留出恢复间隔（1=周一 … 7=周日）。 */
    public static List<Integer> defaultPrescriptionPlanDays(int sessionsPerWeek) {
        int n = Math.max(1, Math.min(7, sessionsPerWeek));
        return switch (n) {
            case 1 -> List.of(3);
            case 2 -> List.of(2, 4);
            case 3 -> List.of(1, 3, 5);
            case 4 -> List.of(1, 2, 4, 6);
            case 5 -> List.of(1, 2, 3, 5, 6);
            case 6 -> List.of(1, 2, 3, 4, 5, 6);
            default -> List.of(1, 2, 3, 4, 5, 6, 7);
        };
    }

    /** 仅接受学生本人、已通过教师复核、非 HIGH 且关联当前成绩的训练指南处方。 */
    private PlanDtos.PrescriptionSourceView resolvePrescriptionSource(SecurityUser student, Long prescriptionId,
                                                                      TestRecord test) {
        if (prescriptionId == null) {
            return null;
        }
        PrescriptionView prescription = extTrainingService.getMine(prescriptionId);
        if (prescription == null) {
            throw ApiException.notFound("PRESCRIPTION_NOT_FOUND", "训练指南不存在");
        }
        if ("HIGH".equalsIgnoreCase(prescription.screeningLevel())) {
            throw ApiException.conflict("PRESCRIPTION_HIGH_RISK", "高风险健康筛查仅提供转诊建议，不能用于生成训练计划");
        }
        if (!"APPROVED".equals(prescription.state())) {
            throw ApiException.conflict("PRESCRIPTION_NOT_APPROVED", "训练指南尚未通过教师复核，不能用于生成训练计划");
        }
        JsonNode draft = prescription.fittVpDraft();
        if (draft == null || draft.isNull() || !draft.isObject()) {
            throw ApiException.conflict("PRESCRIPTION_NO_DRAFT", "训练指南缺少 FITT-VP 草案，不能用于生成训练计划");
        }
        if (prescription.testId() == null || !Objects.equals(prescription.testId(), test.getId())) {
            throw ApiException.conflict("PRESCRIPTION_TEST_MISMATCH", "训练指南关联的体测成绩与当前计划不一致，请使用当前已发布成绩对应的训练指南");
        }
        List<String> focusItems = textList(draft.path("focusItems"));
        JsonNode frequency = draft.path("frequency");
        JsonNode intensity = draft.path("intensity");
        JsonNode time = draft.path("time");
        JsonNode type = draft.path("type");
        List<String> aerobic = textList(type.path("aerobic"));
        List<String> strength = textList(type.path("strength"));
        List<String> flexibility = textList(type.path("flexibility"));
        List<String> safety = textList(draft.path("safety")).stream().limit(10).toList();
        Integer sessionsPerWeek = intOrNull(frequency.path("sessionsPerWeek"));
        Integer rpeLow = intOrNull(intensity.path("rpeLow"));
        Integer rpeHigh = intOrNull(intensity.path("rpeHigh"));
        Integer minutesLow = intOrNull(time.path("minutesLow"));
        Integer minutesHigh = intOrNull(time.path("minutesHigh"));
        String intensityNote = textOrNull(intensity.path("note"));

        List<String> typeParts = new ArrayList<>();
        if (!aerobic.isEmpty()) typeParts.add("有氧：" + String.join("、", aerobic));
        if (!strength.isEmpty()) typeParts.add("力量：" + String.join("、", strength));
        if (!flexibility.isEmpty()) typeParts.add("柔韧：" + String.join("、", flexibility));
        String contentSummary = typeParts.isEmpty() ? "按已审核训练指南执行" : String.join("；", typeParts);
        String intensitySummary;
        if (rpeLow != null || rpeHigh != null) {
            intensitySummary = "RPE " + (rpeLow == null ? "—" : rpeLow) + "–" + (rpeHigh == null ? "—" : rpeHigh);
        } else {
            intensitySummary = "按已审核训练指南强度区间";
        }
        if (intensityNote != null) {
            intensitySummary += "（" + truncate(intensityNote, 80) + "）";
        }
        String safetySummary = safety.isEmpty()
                ? "按模板停止提示执行，出现不适应立即停止并告知教师"
                : String.join("；", safety);
        String guideSummary = "运动类型：" + contentSummary + "；强度区间：" + intensitySummary;
        PlanDtos.PrescriptionTypeView typeView = new PlanDtos.PrescriptionTypeView(
                List.copyOf(aerobic), List.copyOf(strength), List.copyOf(flexibility));
        return new PlanDtos.PrescriptionSourceView(prescription.id(), prescription.testId(), prescription.lockVersion(),
                prescription.screeningLevel(), prescription.reviewerName(), prescription.reviewedAt(),
                sessionsPerWeek, rpeLow, rpeHigh, minutesLow, minutesHigh, List.copyOf(focusItems), typeView,
                List.copyOf(safety), contentSummary, intensitySummary, safetySummary, guideSummary);
    }

    private static List<String> textList(JsonNode node) {
        if (node == null || !node.isArray()) {
            return List.of();
        }
        List<String> values = new ArrayList<>();
        for (JsonNode item : node) {
            if (item != null && item.isTextual()) {
                String text = item.asText().trim();
                if (!text.isEmpty()) {
                    values.add(text);
                }
            }
        }
        return values;
    }

    private static Integer intOrNull(JsonNode node) {
        if (node == null || node.isMissingNode() || node.isNull()) {
            return null;
        }
        if (node.isNumber()) {
            return node.asInt();
        }
        if (node.isTextual()) {
            try {
                return Integer.parseInt(node.asText().trim());
            } catch (NumberFormatException ignored) {
                return null;
            }
        }
        return null;
    }

    private static String textOrNull(JsonNode node) {
        if (node == null || !node.isTextual()) {
            return null;
        }
        String text = node.asText().trim();
        return text.isEmpty() ? null : text;
    }

    private static String enrichDescription(String base, PlanDtos.PrescriptionSourceView source) {
        String guideLine = "训练指南要点：" + source.guideSummary();
        return base == null || base.isBlank() ? guideLine : base + "\n" + guideLine;
    }

    private static String enrichStopTips(String base, PlanDtos.PrescriptionSourceView source) {
        String safetyLine = "训练指南安全提示：" + source.safetySummary();
        return base == null || base.isBlank() ? safetyLine : base + "\n" + safetyLine;
    }

    private PlanDtos.PrescriptionSourceView readPrescriptionSource(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, PlanDtos.PrescriptionSourceView.class);
        } catch (Exception ex) {
            return null;
        }
    }

    /** 从已确认计划固化的快照读取指南来源；旧计划或未关联指南时返回 null。 */
    public PlanDtos.PrescriptionSourceView prescriptionSourceOf(GrowthPlan plan) {
        if (plan == null) {
            return null;
        }
        PlanDtos.PrescriptionSourceView parsed = readPrescriptionSource(plan.getPrescriptionSnapshot());
        if (parsed != null) {
            return parsed;
        }
        if (plan.getPrescriptionId() == null) {
            return null;
        }
        return new PlanDtos.PrescriptionSourceView(plan.getPrescriptionId(), plan.getTestId(), null,
                null, null, null, null, null, null, null, null, List.of(), null, List.of(),
                "按已审核训练指南执行", "按已审核训练指南强度区间", "按模板停止提示执行，出现不适应立即停止并告知教师",
                "运动类型：按已审核训练指南执行；强度区间：按已审核训练指南强度区间");
    }

    private PlanPlanner.PlannerTemplate toPlannerTemplate(ExerciseTemplate t) {
        return new PlanPlanner.PlannerTemplate(t.getId(), t.getCode(), t.getVersion(), t.getName(), t.getCategory(),
                t.getTargetItemCode(), t.getVenue(), splitCodes(t.getEquipment()), t.getDifficulty(),
                t.getDurationMinutes(), t.getIntensityLow(), t.getIntensityHigh(), t.getRecoveryHours(),
                new ArrayList<>(splitCodes(t.getAlternatives())), t.getDescription(), t.getWarmup(), t.getCooldown(), t.getStopTips(),
                t.getSource());
    }

    public static Set<String> splitCodes(String raw) {
        Set<String> set = new LinkedHashSet<>();
        if (raw == null || raw.isBlank()) {
            return set;
        }
        for (String part : raw.split("[,，]")) {
            String trimmed = part.trim().toUpperCase();
            if (!trimmed.isEmpty()) {
                set.add(trimmed);
            }
        }
        return set;
    }

    private List<PlanDtos.AlternativeView> enabledAlternatives(List<String> codes) {
        if (codes == null || codes.isEmpty()) {
            return List.of();
        }
        List<PlanDtos.AlternativeView> list = new ArrayList<>();
        for (String code : codes) {
            ExerciseTemplate alt = templateMapper.findEnabledByCode(code);
            if (alt != null) {
                list.add(new PlanDtos.AlternativeView(alt.getId(), alt.getCode(), alt.getName(), alt.getDurationMinutes(),
                        alt.getIntensityLow(), alt.getIntensityHigh(), alt.getVenue(), alt.getEquipment()));
            }
        }
        return list;
    }

    private LocalDate currentWeekStart() {
        LocalDate today = LocalDate.now(clock);
        return today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
    }

    /** 计划周已结束或计划内课次已全部处理完毕且日期已过时，自动把生效中的计划标记为已过期。 */
    private void expirePastPlans(Long studentId) {
        planMapper.expirePastByStudent(studentId, LocalDate.now(clock));
    }

    // ------------------------------------------------------------------ 确认

    @Transactional
    public PlanDtos.PlanView confirm(SecurityUser student, PlanDtos.PlanConfirmRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        if (request == null || request.previewId() == null || request.previewId().isBlank()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少预览编号",
                    List.of(new FieldErrorItem("previewId", "预览编号不能为空")));
        }
        String key = request.idempotencyKey() == null ? "" : request.idempotencyKey().trim();
        if (key.isBlank() || key.length() > 80) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少有效的幂等键（1~80 个字符）",
                    List.of(new FieldErrorItem("idempotencyKey", "幂等键不能为空且不超过 80 个字符")));
        }
        PlanPreview byKey = previewMapper.findByIdempotencyKey(student.getId(), key);
        if (byKey != null) {
            if (byKey.getPreviewNo().equals(request.previewId())) {
                GrowthPlan plan = planMapper.findById(byKey.getPlanId());
                if (plan != null) {
                    return toPlanView(plan, List.of("重复的确认请求已按幂等键返回原结果，未重复创建计划。"));
                }
            }
            throw ApiException.conflict("IDEMPOTENCY_CONFLICT", "幂等键已用于其他确认请求，不能复用");
        }
        PlanPreview preview = previewMapper.findByPreviewNoForUpdate(request.previewId());
        if (preview == null) {
            throw ApiException.notFound("PREVIEW_NOT_FOUND", "预览不存在或已失效");
        }
        if (!preview.getStudentId().equals(student.getId())) {
            throw ApiException.forbidden("PREVIEW_FORBIDDEN", "不能确认他人的计划预览");
        }
        if ("CONFIRMED".equals(preview.getStatus())) {
            throw ApiException.conflict("PREVIEW_ALREADY_CONFIRMED", "该预览已被确认，如需变更请重新预览并使用新的幂等键");
        }
        if (!Boolean.TRUE.equals(preview.getFeasible())) {
            throw ApiException.conflict("PREVIEW_INFEASIBLE", "当前预览没有可执行安排，不能确认；请调整条件后重新预览");
        }
        if (LocalDateTime.now(clock).isAfter(preview.getExpiresAt())) {
            throw ApiException.conflict("PREVIEW_EXPIRED", "预览已过期，请重新预览后再确认");
        }
        GrowthAccessService.Eligibility el = accessService.eligibility(student.getId());
        if (!el.ok()) {
            throw ApiException.conflict(el.code(), el.message());
        }
        TestRecord test = accessService.requireOwnPublished(student.getId(), preview.getTestId());
        if (!Objects.equals(test.getRevision(), preview.getTestRevision())) {
            throw ApiException.conflict("SOURCE_CHANGED", "成绩版本已变化，请重新预览");
        }
        PlanDtos.PrescriptionSourceView freshPrescriptionSource = null;
        if (preview.getPrescriptionId() != null) {
            freshPrescriptionSource = resolvePrescriptionSource(student, preview.getPrescriptionId(), test);
            PlanDtos.PrescriptionSourceView snapshotSource = readPrescriptionSource(preview.getPrescriptionSnapshot());
            Integer snapshotLock = snapshotSource == null ? null : snapshotSource.sourceLockVersion();
            if (!Objects.equals(snapshotLock, freshPrescriptionSource.sourceLockVersion())) {
                throw ApiException.conflict("PRESCRIPTION_CHANGED", "训练指南在预览后已更新或重新复核，请重新生成预览");
            }
        }
        PreviewResult stored;
        try {
            stored = objectMapper.readValue(preview.getResultJson(), PreviewResult.class);
        } catch (JsonProcessingException ex) {
            throw ApiException.conflict("PREVIEW_CORRUPTED", "预览数据无法还原，请重新预览");
        }
        if (stored.sessions() == null || stored.sessions().isEmpty()) {
            throw ApiException.conflict("PREVIEW_INFEASIBLE", "当前预览没有可执行安排，不能确认");
        }
        for (PlanDtos.PlannedSessionView s : stored.sessions()) {
            ExerciseTemplate t = templateMapper.findById(s.templateId());
            if (t == null || !"ENABLED".equals(t.getStatus()) || !Objects.equals(t.getVersion(), s.templateVersion())
                    || !Objects.equals(t.getCode(), s.templateCode())) {
                throw ApiException.conflict("TEMPLATE_CHANGED", "模板 " + s.templateCode() + " 已下架或版本变化，请重新预览");
            }
        }
        GrowthPlan existing = planMapper.findLatestByStudentAndWeek(student.getId(), preview.getWeekStart());
        if (existing != null && ("ACTIVE".equals(existing.getStatus()) || "PAUSED".equals(existing.getStatus()))) {
            throw ApiException.conflict("PLAN_ALREADY_EXISTS", "本周已存在生效中的训练计划，不能重复创建；可在计划页调整或申请恢复");
        }
        int version = planMapper.maxVersion(student.getId(), preview.getWeekStart()) + 1;
        LocalDateTime now = LocalDateTime.now(clock);
        GrowthPlan plan = new GrowthPlan();
        plan.setStudentId(student.getId());
        plan.setTestId(preview.getTestId());
        plan.setTestRevision(preview.getTestRevision());
        plan.setBatchId(test.getBatchId());
        plan.setWeekStart(preview.getWeekStart());
        plan.setGoalItemCode(stored.sessions().get(0) == null ? null : goalItemCodeFromRequest(preview.getRequestJson()));
        plan.setGoalItemName(goalItemNameFromRequest(preview.getRequestJson()));
        plan.setStatus("ACTIVE");
        plan.setStrategyVersion(appProperties.getGrowth().getStrategyVersion());
        plan.setSourceRevision("test:" + preview.getTestId() + ":r" + preview.getTestRevision());
        plan.setPrescriptionId(freshPrescriptionSource == null ? null : freshPrescriptionSource.prescriptionId());
        plan.setPrescriptionSnapshot(freshPrescriptionSource == null ? null : writeJson(freshPrescriptionSource));
        plan.setVersion(version);
        plan.setConfirmedAt(now);
        try {
            planMapper.insert(plan);
        } catch (DataIntegrityViolationException ex) {
            throw ApiException.conflict("PLAN_ALREADY_EXISTS", "本周已存在生效中的训练计划（并发确认仅一次生效）");
        }
        for (PlanDtos.PlannedSessionView s : stored.sessions()) {
            ExerciseTemplate t = templateMapper.findById(s.templateId());
            PlanSession session = new PlanSession();
            session.setPlanId(plan.getId());
            session.setSessionDate(s.date());
            session.setWeekDay(s.day());
            session.setSlot(s.slot());
            session.setStartTime(LocalTime.parse(s.startTime()));
            session.setTemplateId(s.templateId());
            session.setTemplateCode(s.templateCode());
            session.setTemplateVersion(s.templateVersion());
            session.setTemplateSnapshot(writeJson(snapshotOf(t, s, freshPrescriptionSource)));
            session.setDurationMinutes(s.durationMinutes());
            session.setIntensityLow(s.intensityLow());
            session.setIntensityHigh(s.intensityHigh());
            session.setReason(s.reason());
            session.setStatus("SCHEDULED");
            sessionMapper.insert(session);
        }
        int marked = previewMapper.markConfirmed(preview.getId(), key, plan.getId());
        if (marked == 0) {
            throw ApiException.conflict("PREVIEW_ALREADY_CONFIRMED", "该预览已被确认，请勿重复提交");
        }
        auditService.log(student.getId(), "GROWTH_PLAN_CONFIRM", "growth_plan", plan.getId(), plan.getStrategyVersion());
        String sourceNote = freshPrescriptionSource == null ? ""
                : "；已保存训练指南 #" + freshPrescriptionSource.prescriptionId() + " 来源与指南要点快照";
        return toPlanView(plan, List.of("计划已确认并保存模板快照；预览与确认均记录了来源成绩修订 "
                + plan.getSourceRevision() + sourceNote + "。"));
    }

    private String goalItemCodeFromRequest(String requestJson) {
        try {
            return objectMapper.readTree(requestJson).path("focusItemCode").asText(null);
        } catch (Exception ex) {
            return null;
        }
    }

    private String goalItemNameFromRequest(String requestJson) {
        try {
            String name = objectMapper.readTree(requestJson).path("focusItemName").asText(null);
            String code = goalItemCodeFromRequest(requestJson);
            return name == null || name.isBlank() ? code : name;
        } catch (Exception ex) {
            return null;
        }
    }

    private Snapshot snapshotOf(ExerciseTemplate t, PlanDtos.PlannedSessionView s,
                                PlanDtos.PrescriptionSourceView prescriptionSource) {
        String description = prescriptionSource == null
                ? t.getDescription() : enrichDescription(t.getDescription(), prescriptionSource);
        String stopTips = prescriptionSource == null
                ? t.getStopTips() : enrichStopTips(t.getStopTips(), prescriptionSource);
        return new Snapshot(t.getId(), t.getCode(), t.getVersion(), t.getName(), t.getCategory(), description,
                t.getInstructions(), t.getWarmup(), t.getCooldown(), t.getDurationMinutes(), t.getIntensityLow(),
                t.getIntensityHigh(), t.getVenue(), splitCodes(t.getEquipment()), s.alternatives(), stopTips,
                t.getSource(), prescriptionSource == null ? null : prescriptionSource.prescriptionId(),
                prescriptionSource == null ? null : prescriptionSource.guideSummary(),
                prescriptionSource == null ? List.of() : prescriptionSource.safety());
    }

    public record Snapshot(Long templateId, String templateCode, Integer templateVersion, String name, String category,
                           String description, String instructions, String warmup, String cooldown,
                           Integer durationMinutes, Integer intensityLow, Integer intensityHigh, String venue,
                           Set<String> equipment, List<PlanDtos.AlternativeView> alternatives, String stopTips,
                           String source, Long prescriptionId, String prescriptionGuide,
                           List<String> prescriptionSafety) {
    }

    public record PreviewResult(List<PlanDtos.PlannedSessionView> sessions, List<PlanDtos.UnfilledView> unfilledReasons,
                                List<String> notes, String conflictMessage) {
    }

    // ------------------------------------------------------------------ 查询 / 日历

    @Transactional
    public PlanDtos.PlanView current(SecurityUser student) {
        return current(student, null);
    }

    @Transactional
    public PlanDtos.PlanView current(SecurityUser student, Long planId) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        if (planId != null) {
            GrowthPlan selected = planMapper.findById(planId);
            if (selected == null) {
                throw ApiException.notFound("PLAN_NOT_FOUND", "训练计划不存在");
            }
            if (!Objects.equals(selected.getStudentId(), student.getId())) {
                throw ApiException.forbidden("PLAN_FORBIDDEN", "不能查看他人的训练计划");
            }
            return toPlanView(selected, List.of());
        }
        GrowthPlan plan = selectDefaultPlan(student.getId());
        return plan == null ? null : toPlanView(plan, List.of());
    }

    /**
     * 默认展示顺序：本周生效计划 → 最近未来周生效计划 → 最近历史周生效计划 → 最新一条历史计划。
     * 避免新生成较远未来周计划时把本周/近期计划从主卡片“覆盖”掉。
     */
    private GrowthPlan selectDefaultPlan(Long studentId) {
        expirePastPlans(studentId);
        List<GrowthPlan> effective = planMapper.findEffectiveByStudentAll(studentId);
        if (!effective.isEmpty()) {
            LocalDate monday = currentWeekStart();
            List<GrowthPlan> thisWeek = effective.stream()
                    .filter(p -> monday.equals(p.getWeekStart()))
                    .sorted(Comparator.comparing(GrowthPlan::getVersion, Comparator.nullsLast(Comparator.<Integer>reverseOrder())))
                    .toList();
            if (!thisWeek.isEmpty()) {
                return thisWeek.get(0);
            }
            return effective.stream()
                    .filter(p -> p.getWeekStart() != null && !p.getWeekStart().isBefore(monday))
                    .min(Comparator.comparing(GrowthPlan::getWeekStart)
                            .thenComparing(GrowthPlan::getVersion, Comparator.nullsLast(Comparator.<Integer>reverseOrder())))
                    .orElseGet(() -> effective.stream()
                            .max(Comparator.comparing(GrowthPlan::getWeekStart)
                                    .thenComparing(GrowthPlan::getVersion, Comparator.nullsLast(Comparator.<Integer>naturalOrder())))
                            .orElseThrow());
        }
        List<GrowthPlan> all = planMapper.findByStudent(studentId);
        return all.isEmpty() ? null : all.get(0);
    }

    @Transactional
    public List<PlanDtos.PlanHistoryItem> history(SecurityUser student) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        expirePastPlans(student.getId());
        return planMapper.findByStudent(student.getId()).stream()
                .map(p -> new PlanDtos.PlanHistoryItem(p.getId(), p.getWeekStart(), p.getGoalItemCode(), p.getGoalItemName(),
                        p.getStatus(), p.getVersion(), p.getConfirmedAt(), p.getPrescriptionId()))
                .toList();
    }

    @Transactional
    public List<PlanDtos.SessionView> calendar(SecurityUser student, LocalDate from, LocalDate to) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        LocalDate today = LocalDate.now(clock);
        LocalDate start = from == null ? today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : from;
        LocalDate end = to == null ? start.plusDays(20) : to;
        if (end.isBefore(start) || end.isAfter(start.plusDays(60))) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "日期范围不合法（最多查询 60 天）",
                    List.of(new FieldErrorItem("to", "日期范围不合法")));
        }
        // 先自动过期已结束的计划周，再刷新范围内生效计划的状态（可能触发冻结）
        expirePastPlans(student.getId());
        Set<Long> refreshed = new HashSet<>();
        for (PlanSession s : sessionMapper.findByStudentBetween(student.getId(), start, end)) {
            if (refreshed.add(s.getPlanId())) {
                GrowthPlan plan = planMapper.findById(s.getPlanId());
                if (plan != null) {
                    refreshPlanState(plan);
                }
            }
        }
        List<PlanDtos.SessionView> views = new ArrayList<>();
        for (PlanSession s : sessionMapper.findByStudentBetween(student.getId(), start, end)) {
            views.add(toSessionView(s, logMapper.findBySessionId(s.getId())));
        }
        return views;
    }

    @Transactional
    public PlanDtos.PlanView toPlanView(GrowthPlan plan, List<String> extraNotices) {
        plan = refreshPlanState(plan);
        List<PlanSession> sessions = sessionMapper.findByPlanId(plan.getId());
        List<PlanDtos.SessionView> views = new ArrayList<>();
        for (PlanSession s : sessions) {
            views.add(toSessionView(s, logMapper.findBySessionId(s.getId())));
        }
        List<String> notices = new ArrayList<>(extraNotices);
        boolean editable = false;
        String editableNote;
        if ("ACTIVE".equals(plan.getStatus())) {
            editable = true;
            editableNote = "计划执行中：可打卡、改期或申请调整；系统不会自动增加训练强度。";
        } else if ("PAUSED".equals(plan.getStatus())) {
            editableNote = "计划已暂停：停止入口保持可用；需由学生主动申请恢复并经教师确认后才会恢复执行。";
            notices.add(GrowthLabels.label(GrowthLabels.PAUSE_REASON_LABELS, plan.getPauseReason()));
        } else if ("FROZEN".equals(plan.getStatus())) {
            editableNote = "计划已冻结，旧日志仍可追溯，但不能继续打卡或执行。";
            notices.add(GrowthLabels.label(GrowthLabels.FREEZE_REASON_TEXT, plan.getFreezeReason()));
        } else if ("EXPIRED".equals(plan.getStatus())) {
            editableNote = "计划已过期：计划周已结束或计划内课次已全部处理完毕，不能继续打卡、改期、调整、暂停或恢复；可查看历史记录或重新生成计划。";
            notices.add("计划已自动过期，仅保留历史记录与课次快照供查看。");
        } else {
            editableNote = "计划已结束。";
        }
        return new PlanDtos.PlanView(plan.getId(), plan.getStudentId(), plan.getTestId(), plan.getTestRevision(),
                plan.getBatchId(), plan.getWeekStart(), plan.getGoalItemCode(), plan.getGoalItemName(), plan.getStatus(),
                GrowthLabels.label(GrowthLabels.PLAN_STATUS_LABELS, plan.getStatus()), plan.getPauseReason(),
                plan.getPauseNote(), plan.getFreezeReason(),
                GrowthLabels.label(GrowthLabels.FREEZE_REASON_TEXT, plan.getFreezeReason()),
                plan.getStrategyVersion(), plan.getSourceRevision(), plan.getVersion(), plan.getConfirmedAt(),
                views, editable, editableNote, notices, plan.getPrescriptionId(), prescriptionSourceOf(plan));
    }

    public PlanDtos.SessionView toSessionView(PlanSession s, SessionLog log) {
        Snapshot snap = readSnapshot(s.getTemplateSnapshot());
        List<String> equipment = snap == null || snap.equipment() == null ? List.of() : new ArrayList<>(snap.equipment());
        List<PlanDtos.AlternativeView> alternatives = snap == null || snap.alternatives() == null ? List.of() : snap.alternatives();
        List<String> prescriptionSafety = snap == null || snap.prescriptionSafety() == null ? List.of() : snap.prescriptionSafety();
        PlanDtos.SessionLogView logView = log == null ? null : new PlanDtos.SessionLogView(log.getId(), log.getOutcome(),
                log.getActualMinutes(), log.getRpe(), Boolean.TRUE.equals(log.getDiscomfort()), log.getReasonCode(),
                log.getVersion(), log.getUpdatedAt());
        return new PlanDtos.SessionView(s.getId(), s.getSessionDate(), s.getWeekDay(), s.getSlot(),
                formatTime(s.getStartTime()),
                s.getTemplateCode(), s.getTemplateVersion(),
                snap == null ? s.getTemplateCode() : snap.name(), snap == null ? null : snap.category(),
                s.getDurationMinutes(), s.getIntensityLow(), s.getIntensityHigh(),
                snap == null ? null : snap.venue(), equipment,
                s.getReason(), s.getStatus(), s.getVersion(), alternatives,
                snap == null ? null : snap.description(), snap == null ? null : snap.instructions(),
                snap == null ? null : snap.warmup(), snap == null ? null : snap.cooldown(),
                snap == null ? null : snap.stopTips(), snap == null ? null : snap.source(), logView,
                snap == null ? null : snap.prescriptionId(),
                snap == null ? null : snap.prescriptionGuide(), prescriptionSafety);
    }

    private Snapshot readSnapshot(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, Snapshot.class);
        } catch (Exception ex) {
            return null;
        }
    }

    // ------------------------------------------------------------------ 状态守卫（冻结）

    @Transactional
    public GrowthPlan refreshPlanState(GrowthPlan plan) {
        if (plan == null || !("ACTIVE".equals(plan.getStatus()) || "PAUSED".equals(plan.getStatus()))) {
            return plan;
        }
        LocalDateTime now = LocalDateTime.now(clock);
        List<PlanSession> sessions = sessionMapper.findByPlanId(plan.getId());
        LocalDate today = LocalDate.now(clock);
        boolean weekEnded = plan.getWeekStart() != null && plan.getWeekStart().plusDays(6).isBefore(today);
        boolean hasPendingSession = sessions.stream().anyMatch(s -> "SCHEDULED".equals(s.getStatus())
                && s.getSessionDate() != null && !s.getSessionDate().isBefore(today));
        boolean hasFutureSession = sessions.stream().anyMatch(s -> s.getSessionDate() != null && !s.getSessionDate().isBefore(today));
        boolean allHandled = !sessions.isEmpty() && sessions.stream().allMatch(s -> "CANCELLED".equals(s.getStatus())
                || logMapper.findBySessionId(s.getId()) != null);
        if ((weekEnded && !hasPendingSession) || (!hasFutureSession && allHandled)) {
            return expire(plan);
        }
        if (!accessService.hasConsent(plan.getStudentId(), GrowthLabels.P_TRAINING)) {
            return freeze(plan, "CONSENT_WITHDRAWN", now);
        }
        GrowthAccessService.Eligibility el = accessService.eligibility(plan.getStudentId());
        if (!el.ok()) {
            return freeze(plan, "NO_LONGER_ELIGIBLE", now);
        }
        TestRecord current = testMapper.findCurrentPublished(plan.getBatchId(), plan.getStudentId());
        if (current == null || !current.getId().equals(plan.getTestId())
                || !Objects.equals(current.getRevision(), plan.getTestRevision())) {
            return freeze(plan, "SCORE_REVISED", now);
        }
        for (PlanSession s : sessions) {
            if (!"SCHEDULED".equals(s.getStatus())) {
                continue;
            }
            ExerciseTemplate t = templateMapper.findById(s.getTemplateId());
            if (t == null || !"ENABLED".equals(t.getStatus()) || !Objects.equals(t.getVersion(), s.getTemplateVersion())) {
                return freeze(plan, "TEMPLATE_DISABLED", now);
            }
        }
        return plan;
    }

    private GrowthPlan expire(GrowthPlan plan) {
        int updated = planMapper.expire(plan.getId());
        if (updated > 0) {
            auditService.log(plan.getStudentId(), "GROWTH_PLAN_EXPIRE", "growth_plan", plan.getId(), "PLAN_WEEK_ENDED");
        }
        GrowthPlan fresh = planMapper.findById(plan.getId());
        return fresh == null ? plan : fresh;
    }

    private GrowthPlan freeze(GrowthPlan plan, String reason, LocalDateTime now) {
        int updated = planMapper.freeze(plan.getId(), reason, now);
        if (updated > 0) {
            auditService.log(plan.getStudentId(), "GROWTH_PLAN_FREEZE", "growth_plan", plan.getId(), reason);
        }
        GrowthPlan fresh = planMapper.findById(plan.getId());
        return fresh == null ? plan : fresh;
    }

    // ------------------------------------------------------------------ 改期 / 暂停 / 恢复申请

    @Transactional
    public PlanDtos.SessionView reschedule(SecurityUser student, Long sessionId, PlanDtos.RescheduleRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        PlanSession session = sessionMapper.findByIdForUpdate(sessionId);
        if (session == null) {
            throw ApiException.notFound("SESSION_NOT_FOUND", "训练课次不存在");
        }
        GrowthPlan plan = planMapper.findByIdForUpdate(session.getPlanId());
        requireOwnPlan(student, plan);
        plan = refreshPlanState(plan);
        if ("EXPIRED".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_EXPIRED", "该训练计划已过期，不能继续改期；请查看历史记录或重新生成新计划");
        }
        if (!"ACTIVE".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_NOT_ACTIVE", "仅执行中的计划可以改期（当前状态：" + plan.getStatus() + "）");
        }
        if (!"SCHEDULED".equals(session.getStatus())) {
            throw ApiException.conflict("SESSION_NOT_SCHEDULED", "该课次已取消，不能改期");
        }
        if (logMapper.findBySessionId(sessionId) != null) {
            throw ApiException.conflict("SESSION_LOGGED", "该课次已有打卡记录，不能改期");
        }
        if (request == null || (request.newDate() == null && request.startAt() == null)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请选择新的训练日期或时间区间",
                    List.of(new FieldErrorItem("startAt", "新时间不能为空")));
        }
        LocalDateTime now = LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        LocalDate targetDate;
        String slot;
        LocalTime targetStartTime;
        LocalDateTime exactStart = null;
        LocalDateTime exactEnd = null;
        if (request.startAt() != null) {
            if (request.endAt() == null) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "请选择新的结束时间",
                        List.of(new FieldErrorItem("endAt", "结束时间不能为空")));
            }
            exactStart = request.startAt().truncatedTo(ChronoUnit.SECONDS);
            exactEnd = request.endAt().truncatedTo(ChronoUnit.SECONDS);
            if (!exactStart.isBefore(exactEnd)) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "改期时间区间的结束时间必须晚于开始时间",
                        List.of(new FieldErrorItem("endAt", "结束时间必须晚于开始时间")));
            }
            long minutes = Duration.between(exactStart, exactEnd).toMinutes();
            if (minutes < Math.max(1, session.getDurationMinutes())) {
                throw ApiException.unprocessable("VALIDATION_ERROR",
                        "改期时间区间至少需覆盖本次训练时长（" + session.getDurationMinutes() + " 分钟）",
                        List.of(new FieldErrorItem("endAt", "时间区间短于本次训练时长")));
            }
            if (minutes > 12 * 60L) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "每个时间区间最长 12 小时",
                        List.of(new FieldErrorItem("endAt", "时间区间最长 12 小时")));
            }
            if (!exactStart.isAfter(now)) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "改期时间不能早于或等于当前时间",
                        List.of(new FieldErrorItem("startAt", "不能改到已经过去的时间")));
            }
            targetDate = exactStart.toLocalDate();
            slot = PlanPlanner.slotForStart(exactStart).slot();
            targetStartTime = exactStart.toLocalTime();
        } else {
            targetDate = request.newDate();
            slot = request.slot() == null ? session.getSlot() : request.slot().trim().toUpperCase();
            if (!GrowthLabels.SLOT_TIMES.containsKey(slot)) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "未知的时段类型",
                        List.of(new FieldErrorItem("slot", "未知的时段类型")));
            }
            targetStartTime = LocalTime.parse(GrowthLabels.SLOT_TIMES.get(slot));
        }
        LocalDate today = LocalDate.now(clock);
        if (targetDate.isBefore(today)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "改期日期不能早于今天",
                    List.of(new FieldErrorItem(exactStart == null ? "newDate" : "startAt", "不能改到已过去的日期")));
        }
        if (targetDate.isAfter(plan.getWeekStart().plusDays(13))) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "改期日期最多顺延到下周结束（" + plan.getWeekStart().plusDays(13) + "）",
                    List.of(new FieldErrorItem(exactStart == null ? "newDate" : "startAt", "超出允许的改期范围")));
        }
        int expected = request.expectedVersion() == null ? session.getVersion() : request.expectedVersion();
        boolean sameSlot = targetDate.equals(session.getSessionDate()) && slot.equals(session.getSlot())
                && (exactStart == null || targetStartTime.equals(session.getStartTime()));
        if (sameSlot) {
            return toSessionView(session, null);
        }
        try {
            int updated = sessionMapper.updateSchedule(sessionId, targetDate, targetDate.getDayOfWeek().getValue(),
                    slot, targetStartTime, expected);
            if (updated == 0) {
                throw ApiException.conflict("VERSION_CONFLICT", "课次已被其他操作更新，请刷新后重试");
            }
        } catch (DataIntegrityViolationException ex) {
            throw ApiException.conflict("SLOT_CONFLICT", "目标日期与时段已有其他训练安排，请选择其他时段");
        }
        SessionReschedule history = new SessionReschedule();
        history.setSessionId(sessionId);
        history.setPlanId(plan.getId());
        history.setStudentId(student.getId());
        history.setFromDate(session.getSessionDate());
        history.setFromSlot(session.getSlot());
        history.setToDate(targetDate);
        history.setToSlot(slot);
        history.setChangedBy(student.getId());
        rescheduleMapper.insert(history);
        auditService.log(student.getId(), "GROWTH_SESSION_RESCHEDULE", "plan_session", sessionId, "RESCHEDULE");
        return toSessionView(sessionMapper.findById(sessionId), null);
    }

    @Transactional
    public PlanDtos.PlanView pause(SecurityUser student, Long planId, LogDtos.PauseRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        GrowthPlan plan = planMapper.findByIdForUpdate(planId);
        if (plan == null) {
            throw ApiException.notFound("PLAN_NOT_FOUND", "训练计划不存在");
        }
        requireOwnPlan(student, plan);
        plan = refreshPlanState(plan);
        if ("EXPIRED".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_EXPIRED", "该训练计划已过期，不能继续暂停或执行；请查看历史记录或重新生成新计划");
        }
        if ("PAUSED".equals(plan.getStatus())) {
            return toPlanView(plan, List.of("计划已处于暂停状态，本次请求未重复变更。"));
        }
        if (!"ACTIVE".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_NOT_ACTIVE", "仅执行中的计划可以暂停（当前状态：" + plan.getStatus() + "）");
        }
        String reason = request == null || request.reasonCode() == null ? "MANUAL" : request.reasonCode().trim().toUpperCase();
        if (!"DISCOMFORT".equals(reason) && !"MANUAL".equals(reason)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "暂停原因仅支持 DISCOMFORT 或 MANUAL",
                    List.of(new FieldErrorItem("reasonCode", "不支持的原因编码")));
        }
        String note = request == null || request.note() == null ? null : truncate(request.note().trim(), 300);
        int expected = request == null || request.expectedLockVersion() == null ? plan.getLockVersion() : request.expectedLockVersion();
        int updated = planMapper.pause(planId, reason, note, LocalDateTime.now(clock), expected);
        if (updated == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "计划状态已变化，请刷新后重试");
        }
        auditService.log(student.getId(), "GROWTH_PLAN_PAUSE", "growth_plan", planId, reason);
        return toPlanView(planMapper.findById(planId), List.of("已暂停后续任务。系统不会自动恢复，需由你主动申请并经教师确认。"));
    }

    @Transactional
    public LogDtos.AdjustmentView requestResume(SecurityUser student, Long planId, LogDtos.ResumeRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_TRAINING);
        GrowthPlan plan = planMapper.findByIdForUpdate(planId);
        if (plan == null) {
            throw ApiException.notFound("PLAN_NOT_FOUND", "训练计划不存在");
        }
        requireOwnPlan(student, plan);
        plan = refreshPlanState(plan);
        if ("EXPIRED".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_EXPIRED", "该训练计划已过期，不能申请恢复；请查看历史记录或重新生成新计划");
        }
        if (!"PAUSED".equals(plan.getStatus())) {
            throw ApiException.conflict("PLAN_NOT_PAUSED", "仅已暂停的计划可以申请恢复（当前状态：" + plan.getStatus() + "）");
        }
        for (PlanAdjustment pending : adjustmentMapper.findPendingByPlan(planId)) {
            if ("RESUME".equals(pending.getType())) {
                throw ApiException.conflict("RESUME_ALREADY_PENDING", "已有待处理的恢复申请，请等待教师确认");
            }
        }
        String note = request == null || request.note() == null ? null : truncate(request.note().trim(), 300);
        LocalDateTime now = LocalDateTime.now(clock);
        if (!appProperties.getGrowth().isResumeRequiresConfirm()) {
            int updated = planMapper.resume(planId, plan.getLockVersion());
            if (updated == 0) {
                throw ApiException.conflict("VERSION_CONFLICT", "计划状态已变化，请刷新后重试");
            }
            auditService.log(student.getId(), "GROWTH_PLAN_RESUME", "growth_plan", planId, "AUTO_RESUME_CONFIG");
            PlanAdjustment adj = insertAdjustment(plan, null, "RESUME", "STUDENT_REQUEST", "STUDENT_REQUEST",
                    "APPROVED", null, null, note, student.getId(), now);
            return toAdjustmentView(adj, null);
        }
        PlanAdjustment adj = insertAdjustment(plan, null, "RESUME", plan.getPauseReason() == null ? "STUDENT_REQUEST" : plan.getPauseReason(),
                "STUDENT_REQUEST", "PENDING", null, null, note, student.getId(), now);
        auditService.log(student.getId(), "GROWTH_PLAN_RESUME_REQUEST", "growth_plan", planId, "STUDENT_REQUEST");
        notificationService.notifyClassTeachers(classMapper.findStudentClassId(student.getId()),
                NotificationService.TYPE_GROWTH_RESUME_REQUESTED,
                "训练计划恢复申请待确认",
                "学生" + student.getDisplayName() + "（" + student.getLogin()
                        + "）提交了训练计划恢复申请，请及时确认。",
                "/teacher/growth/adjustments");
        return toAdjustmentView(adj, null);
    }

    private PlanAdjustment insertAdjustment(GrowthPlan plan, Long sessionId, String type, String reasonCode,
                                            String triggerType, String status, String fromTemplate, String toTemplate,
                                            String note, Long requestedBy, LocalDateTime now) {
        PlanAdjustment adj = new PlanAdjustment();
        adj.setPlanId(plan.getId());
        adj.setStudentId(plan.getStudentId());
        adj.setSessionId(sessionId);
        adj.setType(type);
        adj.setReasonCode(reasonCode);
        adj.setTriggerType(triggerType);
        adj.setStatus(status);
        adj.setFromTemplateCode(fromTemplate);
        adj.setToTemplateCode(toTemplate);
        adj.setNote(note);
        adj.setRequestedBy(requestedBy);
        adj.setReviewedBy("APPROVED".equals(status) ? requestedBy : null);
        adj.setReviewedAt("APPROVED".equals(status) ? now : null);
        adjustmentMapper.insert(adj);
        return adjustmentMapper.findById(adj.getId());
    }

    private void requireOwnPlan(SecurityUser student, GrowthPlan plan) {
        if (plan == null) {
            throw ApiException.notFound("PLAN_NOT_FOUND", "训练计划不存在");
        }
        if (!plan.getStudentId().equals(student.getId())) {
            throw ApiException.forbidden("FORBIDDEN", "无权操作他人的训练计划");
        }
    }

    public LogDtos.AdjustmentView toAdjustmentView(PlanAdjustment a, String studentName) {
        return new LogDtos.AdjustmentView(a.getId(), a.getPlanId(), a.getStudentId(), studentName, null, a.getSessionId(),
                a.getType(), GrowthLabels.label(GrowthLabels.ADJUSTMENT_TYPE_LABELS, a.getType()), a.getReasonCode(),
                a.getTriggerType(), a.getStatus(), GrowthLabels.label(GrowthLabels.ADJUSTMENT_STATUS_LABELS, a.getStatus()),
                a.getFromTemplateCode(), a.getToTemplateCode(), a.getNote(), a.getReviewComment(),
                a.getCreatedAt(), a.getReviewedAt(), a.getVersion() == null ? 0 : a.getVersion());
    }

    private String canonicalRequest(String focus, PlanPlanner.PlannerRequest r) {
        return focus + "|" + r.weekStart() + "|" + r.availability() + "|" + r.windows() + "|"
                + r.maxMinutes() + "|" + r.equipment() + "|" + r.venue() + "|" + r.targetSessions();
    }

    /** 秒为 0 时保持旧的 HH:mm 输出兼容；包含秒时输出 HH:mm:ss，避免丢失秒级精度。 */
    private String formatTime(LocalTime time) {
        if (time == null) {
            return null;
        }
        return time.getSecond() == 0 && time.getNano() == 0
                ? time.format(DateTimeFormatter.ofPattern("HH:mm"))
                : time.format(DateTimeFormatter.ofPattern("HH:mm:ss"));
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

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("无法序列化计划数据", ex);
        }
    }

    private String truncate(String value, int max) {
        if (value == null) return null;
        return value.length() > max ? value.substring(0, max) : value;
    }
}