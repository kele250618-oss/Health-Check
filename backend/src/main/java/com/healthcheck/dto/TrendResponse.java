package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record TrendResponse(Long baseTestId, String ruleSetCode, Integer ruleSetVersion,
                            int comparableCount, int excludedCount,
                            List<TrendPoint> points, List<ExcludedTest> excluded,
                            RuleLevelInfo levelInfo) {

    public record TrendPoint(Long testId, Long batchId, String batchName, LocalDateTime publishedAt,
                             BigDecimal total, String grade, String attemptType) {
    }

    public record ExcludedTest(Long testId, String batchName, String reason) {
    }
}
