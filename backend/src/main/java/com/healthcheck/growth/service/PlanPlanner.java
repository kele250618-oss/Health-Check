package com.healthcheck.growth.service;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.*;

/**
 * P2 纯 Java 训练计划规划器：候选过滤、时段组合、恢复间隔校验与稳定排序。
 * 不访问数据库、不读取系统时间，所有输入显式传入，便于单元测试与实验复现。
 */
public final class PlanPlanner {

    public static final String STRATEGY_VERSION = "PLAN-STRATEGY-v1";
    private static final List<String> SLOT_ORDER = List.of("MORNING", "AFTERNOON", "EVENING");

    private PlanPlanner() {
    }

    public record Slot(int day, String slot) {
        public LocalTime startTime() {
            String t = GrowthLabels.SLOT_TIMES.get(slot);
            return LocalTime.parse(t == null ? "19:00" : t);
        }
    }

    public record PlannerTemplate(Long id, String code, int version, String name, String category,
                                  String targetItemCode, String venue, Set<String> equipment, String difficulty,
                                  int durationMinutes, int intensityLow, int intensityHigh, int recoveryHours,
                                  List<String> alternativeCodes, String description, String warmup, String cooldown,
                                  String stopTips, String source) {
    }

    public record PlannerRequest(String focusItemCode, String focusItemName, LocalDate weekStart, List<Slot> availability,
                                 int maxMinutes, Set<String> equipment, String venue, int targetSessions,
                                 List<TimeWindow> windows) {
        /** 兼容旧版按星期 + 半天时段提交的调用方。 */
        public PlannerRequest(String focusItemCode, String focusItemName, LocalDate weekStart, List<Slot> availability,
                              int maxMinutes, Set<String> equipment, String venue, int targetSessions) {
            this(focusItemCode, focusItemName, weekStart, availability, maxMinutes, equipment, venue, targetSessions, List.of());
        }
    }

    /** 精确到秒的日期时间可用区间。 */
    public record TimeWindow(LocalDateTime start, LocalDateTime end) {
    }

    private record ScheduleSlot(Slot slot, LocalDateTime start, LocalDateTime end, boolean exactWindow) {
    }

    public record PlannedSession(Slot slot, LocalDate date, LocalDateTime start, PlannerTemplate template, String reason) {
    }

    public record Unfilled(Integer day, String slot, String reasonCode, String reasonText) {
    }

    public record PlanResult(boolean feasible, List<PlannedSession> sessions, List<Unfilled> unfilled,
                             List<String> notes, String conflictMessage) {
    }

    public static PlanResult plan(PlannerRequest request, List<PlannerTemplate> templates) {
        int target = clampTarget(request.targetSessions());
        boolean hasWindowInput = request.windows() != null && !request.windows().isEmpty();
        List<TimeWindow> windows = normalizeWindows(request.windows(), request.weekStart());
        List<ScheduleSlot> slots = new ArrayList<>();
        if (hasWindowInput) {
            if (windows.isEmpty()) {
                return new PlanResult(false, List.of(), List.of(), List.of(),
                        "没有可用的训练时段：所选日期时间区间无效或不在计划周内，请重新选择。");
            }
            for (TimeWindow w : windows) {
                slots.add(new ScheduleSlot(slotForStart(w.start()), w.start(), w.end(), true));
            }
        } else {
            List<Slot> legacySlots = normalizeAvailability(request.availability());
            if (legacySlots.isEmpty()) {
                return new PlanResult(false, List.of(), List.of(), List.of(),
                        "没有可用的训练时段：请至少选择一个星期与时段。");
            }
            for (Slot slot : legacySlots) {
                LocalDate date = request.weekStart().plusDays(slot.day() - 1L);
                LocalDateTime start = LocalDateTime.of(date, slot.startTime());
                slots.add(new ScheduleSlot(slot, start, start.plusMinutes(Math.max(1, request.maxMinutes())), false));
            }
        }
        List<PlannerTemplate> candidates = new ArrayList<>();
        for (PlannerTemplate t : templates == null ? List.<PlannerTemplate>of() : templates) {
            if (t.targetItemCode() == null || !t.targetItemCode().equals(request.focusItemCode())) {
                continue;
            }
            if (t.durationMinutes() > request.maxMinutes()) {
                continue;
            }
            if (!venueCompatible(t.venue(), request.venue())) {
                continue;
            }
            if (!equipmentSatisfied(t.equipment(), request.equipment())) {
                continue;
            }
            candidates.add(t);
        }
        candidates.sort(Comparator.comparing(PlannerTemplate::id));
        List<Unfilled> unfilled = new ArrayList<>();
        if (candidates.isEmpty()) {
            for (ScheduleSlot slot : slots) {
                unfilled.add(new Unfilled(slot.slot().day(), slot.slot().slot(), "NO_MATCHING_TEMPLATE",
                        "在当前时长上限（" + request.maxMinutes() + " 分钟）、场地与器材条件下，没有已审核启用的可用模板。"));
            }
            return new PlanResult(false, List.of(), unfilled, List.of(),
                    "当前条件下没有可用训练模板：可放宽单次时长上限、更换场地或补充器材，或改选其他训练目标。");
        }
        List<PlannedSession> chosen = new ArrayList<>();
        Set<String> usedCodes = new HashSet<>();
        for (ScheduleSlot slot : slots) {
            if (chosen.size() >= target) {
                break;
            }
            LocalDate date = slot.start().toLocalDate();
            LocalDateTime start = slot.start();
            long windowMinutes = Duration.between(slot.start(), slot.end()).toMinutes();
            if (slot.exactWindow() && candidates.stream().noneMatch(t -> t.durationMinutes() <= windowMinutes)) {
                int shortest = candidates.stream().mapToInt(PlannerTemplate::durationMinutes).min().orElse(0);
                unfilled.add(new Unfilled(slot.slot().day(), slot.slot().slot(), "WINDOW_TOO_SHORT",
                        "所选时间区间 " + slot.start() + " 至 " + slot.end() + " 长度不足，无法容纳最短 "
                                + shortest + " 分钟的训练模板，该区间未排课。"));
                continue;
            }
            PlannerTemplate pick = null;
            boolean reuse = false;
            for (int pass = 0; pass < 2 && pick == null; pass++) {
                for (PlannerTemplate t : candidates) {
                    if (slot.exactWindow() && t.durationMinutes() > windowMinutes) {
                        continue;
                    }
                    if (pass == 0 && usedCodes.contains(t.code())) {
                        continue;
                    }
                    if (recoverySatisfied(chosen, start, t.recoveryHours())) {
                        pick = t;
                        reuse = pass == 1;
                        break;
                    }
                }
            }
            if (pick == null) {
                int required = candidates.stream().mapToInt(PlannerTemplate::recoveryHours).max().orElse(24);
                unfilled.add(new Unfilled(slot.slot().day(), slot.slot().slot(), "RECOVERY_INTERVAL",
                        "与已安排的同目标训练间隔不足（模板要求至少 " + required + " 小时恢复），该时段未排课。"));
                continue;
            }
            String reason = buildReason(request, pick, chosen, start, reuse);
            chosen.add(new PlannedSession(slot.slot(), date, start, pick, reason));
            usedCodes.add(pick.code());
        }
        if (chosen.isEmpty()) {
            String msg = "可用时段之间无法满足恢复间隔要求：建议增加可用时段、拉大两次训练的间隔，或减少每周目标课次。";
            return new PlanResult(false, List.of(), unfilled, List.of(), msg);
        }
        List<String> notes = new ArrayList<>();
        notes.add("首版规划器采用确定性枚举与稳定排序（按模板编号），相同输入得到相同结果；不会自动提高训练强度。");
        notes.add("预览仅展示安排依据，确认时服务端会再次校验资格、模板状态、成绩版本与预览有效期。");
        if (chosen.size() < target) {
            notes.add("目标课次 " + target + " 次，本时段条件下仅能安排 " + chosen.size() + " 次；未排原因见列表，可调整时段或目标课次后重新预览。");
        }
        String conflict = chosen.size() < target
                ? "可用时段不足：目标每周 " + target + " 次，仅能安排 " + chosen.size() + " 次。可增加时段、放宽时长/器材条件或减少目标课次后重试。"
                : null;
        return new PlanResult(true, chosen, unfilled, notes, conflict);
    }

    private static int clampTarget(int target) {
        if (target <= 0) {
            return 2;
        }
        return Math.min(target, 7);
    }

    public static List<Slot> normalizeAvailability(List<Slot> raw) {
        if (raw == null) {
            return List.of();
        }
        Map<String, Slot> dedupe = new LinkedHashMap<>();
        for (Slot s : raw) {
            if (s == null || s.day() < 1 || s.day() > 7 || !SLOT_ORDER.contains(s.slot())) {
                continue;
            }
            dedupe.putIfAbsent(s.day() + "|" + s.slot(), s);
        }
        List<Slot> list = new ArrayList<>(dedupe.values());
        list.sort(Comparator.comparingInt(Slot::day).thenComparingInt(s -> SLOT_ORDER.indexOf(s.slot())));
        return list;
    }

    /** 规范化精确日期时间区间：剔除空值、反向区间及超出计划周（周一至周日）的区间，按开始时间排序去重。 */
    public static List<TimeWindow> normalizeWindows(List<TimeWindow> raw, LocalDate weekStart) {
        if (raw == null || raw.isEmpty() || weekStart == null) {
            return List.of();
        }
        LocalDate weekEnd = weekStart.plusDays(6);
        Map<String, TimeWindow> dedupe = new LinkedHashMap<>();
        for (TimeWindow w : raw) {
            if (w == null || w.start() == null || w.end() == null || !w.start().isBefore(w.end())) {
                continue;
            }
            if (w.start().toLocalDate().isBefore(weekStart) || w.end().toLocalDate().isAfter(weekEnd)) {
                continue;
            }
            dedupe.putIfAbsent(w.start().toString(), w);
        }
        List<TimeWindow> list = new ArrayList<>(dedupe.values());
        list.sort(Comparator.comparing(TimeWindow::start));
        return list;
    }

    /** 按开始时间派生所属半天时段，仅用于兼容旧表 slot 字段与展示。 */
    public static Slot slotForStart(LocalDateTime start) {
        LocalTime time = start.toLocalTime();
        String slot = time.isBefore(LocalTime.NOON) ? "MORNING"
                : (time.isBefore(LocalTime.of(18, 0)) ? "AFTERNOON" : "EVENING");
        return new Slot(start.getDayOfWeek().getValue(), slot);
    }

    public static boolean venueCompatible(String templateVenue, String studentVenue) {
        if (templateVenue == null || "ANY".equals(templateVenue)) {
            return true;
        }
        if (studentVenue == null || "ANY".equals(studentVenue)) {
            // 学生选择“任意场地/由系统匹配”时，允许任何模板；前端默认选择具体场地
            return true;
        }
        return templateVenue.equals(studentVenue);
    }

    public static boolean equipmentSatisfied(Set<String> templateEquipment, Set<String> studentEquipment) {
        if (templateEquipment == null || templateEquipment.isEmpty()) {
            return true;
        }
        Set<String> owned = studentEquipment == null ? Set.of() : studentEquipment;
        for (String e : templateEquipment) {
            if (e == null || "NONE".equals(e)) {
                continue;
            }
            if (!owned.contains(e)) {
                return false;
            }
        }
        return true;
    }

    private static boolean recoverySatisfied(List<PlannedSession> chosen, LocalDateTime start, int recoveryHours) {
        for (PlannedSession s : chosen) {
            long gap = Math.abs(Duration.between(s.start(), start).toHours());
            int required = Math.max(recoveryHours, s.template().recoveryHours());
            if (gap < required) {
                return false;
            }
        }
        return true;
    }

    private static String buildReason(PlannerRequest request, PlannerTemplate pick, List<PlannedSession> chosen,
                                      LocalDateTime start, boolean reuse) {
        StringBuilder sb = new StringBuilder();
        sb.append("目标项目为").append(request.focusItemName() == null ? request.focusItemCode() : request.focusItemName())
                .append("；单次 ").append(pick.durationMinutes()).append(" 分钟 ≤ 上限 ").append(request.maxMinutes()).append(" 分钟");
        sb.append("；").append(pick.equipment().isEmpty() || pick.equipment().equals(Set.of("NONE"))
                ? "无需器材" : "所需器材（" + String.join("、", labelsOf(pick.equipment())) + "）已具备");
        sb.append("；场地要求为").append(GrowthLabels.label(GrowthLabels.VENUE_LABELS, pick.venue()));
        if (!chosen.isEmpty()) {
            long minGap = chosen.stream().mapToLong(s -> Math.abs(Duration.between(s.start(), start).toHours())).min().orElse(0);
            sb.append("；与本周已排同目标训练最小间隔 ").append(minGap).append(" 小时，满足恢复要求（")
                    .append(Math.max(pick.recoveryHours(), chosen.get(chosen.size() - 1).template().recoveryHours())).append(" 小时）");
        }
        sb.append(reuse ? "；本周已使用过该模板，因可用模板有限而再次安排" : "；本周首次安排该模板");
        sb.append("；目标用力范围 RPE ").append(pick.intensityLow()).append("–").append(pick.intensityHigh()).append("。");
        return sb.toString();
    }

    private static List<String> labelsOf(Set<String> equipment) {
        List<String> labels = new ArrayList<>();
        for (String e : equipment) {
            labels.add(GrowthLabels.label(GrowthLabels.EQUIPMENT_LABELS, e));
        }
        Collections.sort(labels);
        return labels;
    }
}