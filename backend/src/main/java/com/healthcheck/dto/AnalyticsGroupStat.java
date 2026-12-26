package com.healthcheck.dto;

import java.math.BigDecimal;

/**
 * 分组聚合行。只包含计数、合计与分子，不包含学生身份信息。
 * passCount / goodCount / excellentCount 在规则未配置等级或等级名缺失时为空。
 */
public record AnalyticsGroupStat(
        Long groupId,
        String groupKey,
        String groupLabel,
        String subLabel,
        int totalStudents,
        int exempt,
        int pendingExemption,
        int tested,
        int validPublished,
        int missingSex,
        int missingGrade,
        BigDecimal totalSum,
        Integer passCount,
        Integer goodCount,
        Integer excellentCount
) {
}
