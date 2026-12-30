package com.healthcheck.service.scoring;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

import java.math.BigDecimal;
import java.util.List;

/**
 * 正式规则集的已审核配置：封顶、加分、等级与派生指标。
 * 派生指标支持线性组合（默认 LINEAR）与国标 BMI（formula = "BMI"：体重 kg ÷ 身高 m 的平方，保留 1 位小数）。
 * 加分规则支持两种写法：
 *   1) 旧写法 {itemCode, minPoints, bonusPoints}：单项得分达到 minPoints 即加 bonusPoints；
 *   2) 国标写法 {itemCode, groupCodes?, tiers:[{minValue?|maxValue?, bonusPoints}]}：按原始值档次加分，
 *      可选用 groupCodes 限定适用分组（空或省略表示所有分组）。
 * 演示规则集不使用该配置。
 */
@JsonIgnoreProperties(ignoreUnknown = false)
public record FormalConfig(
        @JsonProperty("maxBonus") BigDecimal maxBonus,
        @JsonProperty("cap") BigDecimal cap,
        @JsonProperty("grades") List<GradeBand> grades,
        @JsonProperty("bonus") List<BonusRule> bonus,
        @JsonProperty("derived") List<DerivedMetric> derived,
        @JsonProperty("policyNotes") List<String> policyNotes) {

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record GradeBand(
            @JsonProperty("minTotal") BigDecimal minTotal,
            @JsonProperty("grade") String grade) {
    }

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record BonusRule(
            @JsonProperty("itemCode") String itemCode,
            @JsonProperty("minPoints") BigDecimal minPoints,
            @JsonProperty("bonusPoints") BigDecimal bonusPoints,
            @JsonProperty("groupCodes") List<String> groupCodes,
            @JsonProperty("tiers") List<BonusTier> tiers) {

        /** 该加分规则是否适用于指定分组：groupCodes 为空或省略时对所有分组生效。 */
        public boolean appliesToGroup(String groupCode) {
            return groupCodes == null || groupCodes.isEmpty() || groupCodes.contains(groupCode);
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record BonusTier(
            @JsonProperty("minValue") BigDecimal minValue,
            @JsonProperty("maxValue") BigDecimal maxValue,
            @JsonProperty("bonusPoints") BigDecimal bonusPoints) {

        public boolean matches(BigDecimal rawValue) {
            if (rawValue == null) {
                return false;
            }
            boolean minOk = minValue == null || rawValue.compareTo(minValue) >= 0;
            boolean maxOk = maxValue == null || rawValue.compareTo(maxValue) <= 0;
            return minOk && maxOk;
        }
    }

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record DerivedMetric(
            @JsonProperty("itemCode") String itemCode,
            @JsonProperty("formula") String formula,
            @JsonProperty("offset") BigDecimal offset,
            @JsonProperty("components") List<Component> components) {
    }

    @JsonIgnoreProperties(ignoreUnknown = false)
    public record Component(
            @JsonProperty("itemCode") String itemCode,
            @JsonProperty("factor") BigDecimal factor) {
    }
}