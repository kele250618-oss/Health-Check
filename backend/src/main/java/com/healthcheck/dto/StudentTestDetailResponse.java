package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record StudentTestDetailResponse(Long id, Long batchId, String batchName, String term, String batchMode,
                                        Long classId, String className, Integer revision, String attemptType,
                                        Long ruleSetId, String ruleSetCode, String ruleSetName,
                                        Integer ruleSetVersion, boolean isDemo, String roundingMode,
                                        BigDecimal total, BigDecimal bonusPoints, String grade,
                                        LocalDateTime publishedAt, List<ScoreItemView> results,
                                        BreakdownView breakdown, ReportResponse report, RuleLevelInfo levelInfo) {
}
