package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 教学统计响应。口径固定为“当前已发布版本”：不混入草稿、归档、已替代修订与已批准免测学生。
 * 所有比例同时返回分子/分母，supresssed=true 时 metrics / distributions / items 不返回，
 * 避免小样本被反推。
 */
public record AnalyticsResponse(
        Scope scope,
        RuleSetInfo ruleSet,
        LocalDateTime generatedAt,
        Sample sample,
        Metrics metrics,
        Distributions distributions,
        List<ItemStat> items,
        boolean suppressed,
        String suppressionReason,
        DataQuality dataQuality,
        List<String> notes
) {

    public record Scope(String role, Long classId, String className, Long batchId, String batchName, String term) {
    }

    public record RuleSetInfo(Long id, String code, String name, Integer version, boolean demo,
                              RuleLevelInfo levelInfo) {
    }

    public record Sample(int totalStudents, int exempt, int pendingExemption, int expected, int tested,
                         int validPublished, int pendingMakeup) {
    }

    /** value 为 0~1 的比例；分子分母均为整数，无法计算时整个对象为 null。 */
    public record Rate(BigDecimal value, Integer numerator, Integer denominator) {
    }

    public record Metrics(Rate completionRate, Rate passRate, Rate goodRate, Rate excellentRate, Rate failRate,
                          BigDecimal averageTotal, String note) {
    }

    public record Count(String name, int count, BigDecimal ratio) {
    }

    public record Distributions(List<Count> grades, List<Count> scoreBands) {
    }

    public record ItemStat(String itemCode, String itemName, String unit, int applicable, int n, int missing,
                           BigDecimal averagePoints, Rate passRate) {
    }

    public record DataQuality(int students, int missingSex, int missingGrade) {
    }
}
