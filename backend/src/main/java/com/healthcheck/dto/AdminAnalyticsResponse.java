package com.healthcheck.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 管理员治理视角统计。聚合只按班级/专业/学年/年级分组，不返回学生个人明细。
 * 规则版本覆盖与模型质量只返回聚合计数，不包含模型输入输出或提示词。
 */
public record AdminAnalyticsResponse(
        LocalDateTime generatedAt,
        Long selectedRuleSetId,
        String selectedTerm,
        Long selectedClassId,
        String dimension,
        AnalyticsResponse.RuleSetInfo ruleSet,
        AnalyticsResponse.Sample sample,
        AnalyticsResponse.Metrics metrics,
        AnalyticsResponse.Distributions distributions,
        List<AnalyticsResponse.ItemStat> items,
        List<GroupStat> groups,
        List<RuleSetCoverage> ruleSetCoverage,
        AnalyticsResponse.DataQuality dataQuality,
        ModelQuality modelQuality,
        List<FilterOption> classes,
        List<FilterOption> ruleSets,
        List<String> terms,
        boolean suppressed,
        String suppressionReason,
        List<String> notes
) {

    public record GroupStat(Long groupId, String key, String label, String subLabel,
                            AnalyticsResponse.Sample sample,
                            AnalyticsResponse.Rate passRate, AnalyticsResponse.Rate goodRate,
                            AnalyticsResponse.Rate excellentRate,
                            BigDecimal averageTotal, boolean suppressed) {
    }

    public record RuleSetCoverage(Long id, String code, String name, Integer version, boolean enabled, boolean demo,
                                  boolean levelsEnabled, int batchCount, int classCount, int validPublished) {
    }

    public record ModelQuality(int reportsCompleted, int reportsFallback, int reportsPending, int reportsSuperseded,
                               int aiCalls, int aiFallbacks, int aiConflicts) {
    }

    public record FilterOption(Long id, String label) {
    }
}
