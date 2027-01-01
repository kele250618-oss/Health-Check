package com.healthcheck.growth.dto;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class ReviewDtos {

    private ReviewDtos() {
    }

    public record CardView(String code, String title, String body, String tone) {
    }

    public record WeekStatsView(LocalDate weekStart, LocalDate weekEnd, int sessionCount, int loggedCount,
                                int dueSessions, int scheduledSessions, int doneSessions, int partialSessions,
                                int skippedSessions, int abortedSessions, Double completionRate,
                                String completionRateText, Integer plannedMinutes, Integer actualMinutes,
                                Integer selfReportedLoad, boolean loadComplete, boolean hasDueTasks) {
    }

    public record ExplanationView(String templateId, String templateText, String tipId, String tipText,
                                  String source, String modelName, String fallbackReason, String fallbackText,
                                  String conclusionText, int durationMs, LocalDateTime generatedAt) {
    }

    public record RetestRow(String itemCode, String itemName, String unit, String direction,
                            java.math.BigDecimal baseValue, java.math.BigDecimal otherValue,
                            java.math.BigDecimal rawDelta, String rawText, java.math.BigDecimal basePoints,
                            java.math.BigDecimal otherPoints, java.math.BigDecimal pointsDelta, String pointsText) {
    }

    public record WeeklyResponse(LocalDate weekStart, LocalDate weekEnd, Long planId, String planStatus,
                                 String planStatusLabel, String goalItemCode, String goalItemName,
                                 WeekStatsView stats, List<CardView> cards, List<PlanDtos.SessionView> sessions,
                                 Long reviewId, String reviewStatus, String reviewStatusLabel,
                                 boolean explanationVisible, ExplanationView explanation,
                                 List<ProfileDtos.TestOption> retestOptions, List<String> notices,
                                 Long prescriptionId, PlanDtos.PrescriptionSourceView prescriptionSource) {
    }

    public record ReviewGenerateRequest(LocalDate weekStart, Long baseTestId, Long otherTestId) {
    }

    public record ReviewView(Long id, Long studentId, String studentName, String studentLogin, LocalDate weekStart,
                             String sourceVersion, String status, String statusLabel, String modelSource,
                             String modelName, String fallbackReason, String promptVersion, int durationMs,
                             boolean explanationVisible, ExplanationView explanation, List<CardView> cards,
                             LocalDateTime createdAt, LocalDateTime reviewedAt, String reviewComment,
                             Long prescriptionId, PlanDtos.PrescriptionSourceView prescriptionSource) {
    }

    public record FocusItemCount(String itemCode, String itemName, int studentCount) {
    }

    public record TeacherClassGrowthResponse(Long classId, String className, LocalDate weekStart, LocalDate weekEnd,
                                             boolean suppressed, String suppressReason, String suppressMessage,
                                             int participantCount, int planCount, int dueSessions, int doneSessions,
                                             int partialSessions, Double completionRate, String completionRateText,
                                             List<FocusItemCount> commonFocusItems, int pendingAdjustments,
                                             int pendingReviews, List<String> notices) {
    }
}