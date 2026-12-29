package com.healthcheck.growth.dto;

import java.util.List;

public final class LogDtos {

    private LogDtos() {
    }

    public record LogRequest(String outcome, Integer actualMinutes, Integer rpe, Boolean discomfort,
                             String reasonCode, Integer expectedVersion) {
    }

    public record LogResponse(PlanDtos.SessionView session, PlanDtos.SessionLogView log, int sessionVersion,
                              String decisionCode, String decisionMessage, boolean planPaused, boolean pausedNow,
                              Integer loadUnits, Integer planLoadUnits, boolean planLoadComplete,
                              List<PlanDtos.AlternativeView> lighterCandidates, String recommendedAction,
                              String adjustmentHint) {
    }

    public record PauseRequest(String reasonCode, String note, Integer expectedLockVersion) {
    }

    /** 本人打卡记录条目（APP-01 一期打卡记录页只读适配，复用现有决策文案与课次快照）。 */
    public record LogHistoryItem(Long logId, Long sessionId, Long planId, java.time.LocalDate date, String slot,
                                 String startTime, String name, String category, String outcome, String outcomeLabel,
                                 Integer actualMinutes, Integer rpe, boolean discomfort, String reasonCode,
                                 Integer loadUnits, int version, java.time.LocalDateTime updatedAt,
                                 String decisionCode, String decisionMessage) {
    }

    public record ResumeRequest(String note) {
    }

    public record AdjustmentRequest(String type, Long sessionId, String templateCode, String note) {
    }

    public record AdjustmentView(Long id, Long planId, Long studentId, String studentName, String studentLogin,
                                 Long sessionId, String type, String typeLabel, String reasonCode,
                                 String triggerType, String status, String statusLabel, String fromTemplateCode,
                                 String toTemplateCode, String note, String reviewComment,
                                 java.time.LocalDateTime createdAt, java.time.LocalDateTime reviewedAt,
                                 int version) {
    }

    public record AdjustmentReviewRequest(String decision, String comment, Integer expectedVersion) {
    }

    public record AdjustmentListResponse(List<AdjustmentView> items) {
    }
}