package com.healthcheck.growth.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class PlanDtos {

    private PlanDtos() {
    }

    public record Availability(int day, String slot) {
    }

    public record PlanPreviewRequest(Long testId, String focus, List<Integer> days, String slot,
                                     List<Availability> availability, Integer maxMinutes,
                                     List<String> equipment, String venue, Integer targetSessions) {
    }

    public record AlternativeView(Long templateId, String code, String name, int durationMinutes,
                                  int intensityLow, int intensityHigh, String venue, String equipment) {
    }

    public record PlannedSessionView(int day, LocalDate date, String slot, String startTime, Long templateId,
                                     String templateCode, int templateVersion, String name, String category,
                                     int durationMinutes, int intensityLow, int intensityHigh, String venue,
                                     List<String> equipment, String reason, String description,
                                     List<AlternativeView> alternatives, String warmup, String cooldown,
                                     String stopTips) {
    }

    public record UnfilledView(Integer day, String slot, String reasonCode, String reasonText) {
    }

    public record PlanPreviewResponse(String previewId, String previewNo, LocalDateTime expiresAt, Long testId,
                                      int testRevision, String sourceRevision, LocalDate weekStart,
                                      String strategyVersion, String focusItemCode, String focusItemName,
                                      int targetSessions, boolean feasible, String conflictMessage,
                                      List<PlannedSessionView> sessions, List<UnfilledView> unfilledReasons,
                                      List<String> notes) {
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
                              String stopTips, String source, SessionLogView log) {
    }

    public record PlanView(Long id, Long studentId, Long testId, int testRevision, Long batchId, LocalDate weekStart,
                           String goalItemCode, String goalItemName, String status, String statusLabel,
                           String pauseReason, String pauseNote, String freezeReason, String freezeReasonText,
                           String strategyVersion, String sourceRevision, int version, LocalDateTime confirmedAt,
                           List<SessionView> sessions, boolean editable, String editableNote,
                           List<String> notices) {
    }

    public record PlanHistoryItem(Long id, LocalDate weekStart, String goalItemCode, String goalItemName,
                                  String status, int version, LocalDateTime confirmedAt) {
    }

    public record RescheduleRequest(LocalDate newDate, String slot, Integer expectedVersion) {
    }
}