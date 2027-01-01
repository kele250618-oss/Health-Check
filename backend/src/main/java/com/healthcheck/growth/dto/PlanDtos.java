package com.healthcheck.growth.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class PlanDtos {

    private PlanDtos() {
    }

    public record Availability(int day, String slot) {
    }

    public record AvailabilityWindow(LocalDateTime startAt, LocalDateTime endAt) {
    }

    public record PlanPreviewRequest(Long testId, String focus, List<Integer> days, String slot,
                                     List<Availability> availability, Integer maxMinutes,
                                     List<String> equipment, String venue, Integer targetSessions,
                                     Long prescriptionId, LocalDate weekStart,
                                     List<AvailabilityWindow> availabilityWindows) {
        /** 兼容旧版仅按星期与半天时段提交的调用方。 */
        public PlanPreviewRequest(Long testId, String focus, List<Integer> days, String slot,
                                  List<Availability> availability, Integer maxMinutes,
                                  List<String> equipment, String venue, Integer targetSessions,
                                  Long prescriptionId) {
            this(testId, focus, days, slot, availability, maxMinutes, equipment, venue, targetSessions,
                    prescriptionId, null, null);
        }
    }

    public record PrescriptionTypeView(List<String> aerobic, List<String> strength, List<String> flexibility) {
    }

    /**
     * 已审核训练指南（FITT-VP 处方）在计划链路中的来源快照：只包含运动类型、强度区间、安全提示与复核信息，
     * 不携带姓名、学号等身份信息。用于计划确认、打卡、周报与教师复查的只读追溯。
     */
    public record PrescriptionSourceView(Long prescriptionId, Long testId, Integer sourceLockVersion,
                                         String screeningLevel, String reviewerName, LocalDateTime reviewedAt,
                                         Integer sessionsPerWeek, Integer rpeLow, Integer rpeHigh,
                                         Integer minutesLow, Integer minutesHigh,
                                         List<String> focusItems, PrescriptionTypeView type,
                                         List<String> safety, String contentSummary, String intensitySummary,
                                         String safetySummary, String guideSummary) {
    }

    public record AlternativeView(Long templateId, String code, String name, int durationMinutes,
                                  int intensityLow, int intensityHigh, String venue, String equipment) {
    }

    public record PlannedSessionView(int day, LocalDate date, String slot, String startTime, Long templateId,
                                     String templateCode, int templateVersion, String name, String category,
                                     int durationMinutes, int intensityLow, int intensityHigh, String venue,
                                     List<String> equipment, String reason, String description,
                                     List<AlternativeView> alternatives, String warmup, String cooldown,
                                     String stopTips, Long prescriptionId, String prescriptionGuide,
                                     List<String> prescriptionSafety) {
    }

    public record UnfilledView(Integer day, String slot, String reasonCode, String reasonText) {
    }

    public record PlanPreviewResponse(String previewId, String previewNo, LocalDateTime expiresAt, Long testId,
                                      int testRevision, String sourceRevision, LocalDate weekStart,
                                      String strategyVersion, String focusItemCode, String focusItemName,
                                      int targetSessions, boolean feasible, String conflictMessage,
                                      List<PlannedSessionView> sessions, List<UnfilledView> unfilledReasons,
                                      List<String> notes, Long prescriptionId,
                                      PrescriptionSourceView prescriptionSource) {
    }

    public record PlanConfirmRequest(String previewId, String idempotencyKey) {
    }

    public record SessionLogView(Long id, String outcome, Integer actualMinutes, Integer rpe, boolean discomfort,
                                 String reasonCode, int version, LocalDateTime updatedAt) {
    }

    public record SessionView(Long id, LocalDate date, int day, String slot, String startTime, String templateCode,
                              int templateVersion, String name, String category, int durationMinutes,
                              int intensityLow, int intensityHigh, String venue, List<String> equipment,
                              String reason, String status, int version, List<AlternativeView> alternatives,
                              String description, String instructions, String warmup, String cooldown,
                              String stopTips, String source, SessionLogView log, Long prescriptionId,
                              String prescriptionGuide, List<String> prescriptionSafety) {
    }

    public record PlanView(Long id, Long studentId, Long testId, int testRevision, Long batchId, LocalDate weekStart,
                           String goalItemCode, String goalItemName, String status, String statusLabel,
                           String pauseReason, String pauseNote, String freezeReason, String freezeReasonText,
                           String strategyVersion, String sourceRevision, int version, LocalDateTime confirmedAt,
                           List<SessionView> sessions, boolean editable, String editableNote,
                           List<String> notices, Long prescriptionId, PrescriptionSourceView prescriptionSource) {
    }

    public record PlanHistoryItem(Long id, LocalDate weekStart, String goalItemCode, String goalItemName,
                                  String status, int version, LocalDateTime confirmedAt, Long prescriptionId) {
    }

    public record RescheduleRequest(LocalDate newDate, String slot, Integer expectedVersion,
                                    LocalDateTime startAt, LocalDateTime endAt) {
        /** 兼容旧版按日期 + 半天时段改期的调用方。 */
        public RescheduleRequest(LocalDate newDate, String slot, Integer expectedVersion) {
            this(newDate, slot, expectedVersion, null, null);
        }
    }
}