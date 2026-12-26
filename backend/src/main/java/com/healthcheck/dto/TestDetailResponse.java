package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record TestDetailResponse(Long id, Long batchId, String batchName, String batchStatus, String batchMode,
                                 Long classId, String className, Long studentId, String studentLogin,
                                 String studentName, Integer revision, String groupCode,
                                 Long ruleSetId, String ruleSetCode, String ruleSetName, Integer ruleSetVersion,
                                 boolean isDemo, String roundingMode, String status, String attemptType,
                                 BigDecimal total, BigDecimal bonusPoints, String grade, Boolean isCurrent,
                                 Long baseTestId, Integer lockVersion, String createdByName,
                                 LocalDateTime createdAt, LocalDateTime updatedAt, LocalDateTime scoredAt,
                                 Long reviewedBy, String reviewedByName, LocalDateTime reviewedAt,
                                 String reviewComment, String publishedByName, LocalDateTime publishedAt,
                                 LocalDateTime archivedAt, List<ScoreItemView> results, List<String> missingItems,
                                 BreakdownView breakdown, List<TestRevisionSummary> revisions,
                                 ReportResponse report, String exemptionStatus, boolean canEdit) {
}
