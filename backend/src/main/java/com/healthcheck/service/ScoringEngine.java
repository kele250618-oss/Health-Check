package com.healthcheck.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.Item;
import com.healthcheck.domain.Rule;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.service.scoring.FormalConfig;
import com.healthcheck.service.scoring.Measurement;
import com.healthcheck.service.scoring.ScoringException;
import com.healthcheck.service.scoring.ScoringOutcome;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * 可配置评分引擎。区间语义为左闭右开 [lower, upper)，upper 为空表示无上界。
 * 计算过程中保留完整精度，仅在汇总后按 HALF_UP 四舍五入到一位小数。
 * 国标支持：区间下限可为负数（坐位体前屈）；BMI 派生指标（体重 kg ÷ 身高 m 的平方，保留 1 位小数）；
 * 按分组限定的原始值分档加分。
 */
@Component
public class ScoringEngine {

    private static final BigDecimal HUNDRED = new BigDecimal("100");
    private final ObjectMapper strictMapper;

    public ScoringEngine(ObjectMapper objectMapper) {
        this.strictMapper = objectMapper.copy()
                .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    }

    /** 兼容原有调用：所有项目原始值必须大于零。 */
    public ScoringOutcome score(RuleSet ruleSet, String groupCode, List<Rule> allRules, List<Measurement> measurements) {
        return score(ruleSet, groupCode, allRules, measurements, Set.of());
    }

    /**
     * @param allowNonPositiveItems 允许录入 0 或负数原始值的项目编码（如国标坐位体前屈、引体向上 0 次）
     */
    public ScoringOutcome score(RuleSet ruleSet, String groupCode, List<Rule> allRules, List<Measurement> measurements,
                                Set<String> allowNonPositiveItems) {
        return score(ruleSet, groupCode, allRules, measurements, allowNonPositiveItems, List.of());
    }

    public ScoringOutcome score(RuleSet ruleSet, String groupCode, List<Rule> allRules, List<Measurement> measurements,
                                Set<String> allowNonPositiveItems, List<Item> items) {
        Map<String, Item> metadata = new HashMap<>();
        items.forEach(item -> metadata.put(item.getCode(), item));
        if (groupCode == null || groupCode.isBlank()) {
            throw configError(groupCode == null ? "group" : groupCode, "缺少学生分组编码");
        }
        Set<String> nonPositiveAllowed = allowNonPositiveItems == null ? Set.of() : allowNonPositiveItems;
        List<Rule> groupRules = allRules.stream()
                .filter(r -> groupCode.equals(r.getGroupCode()))
                .toList();
        if (groupRules.isEmpty()) {
            throw configError(groupCode, "分组 " + groupCode + " 未配置评分区间");
        }

        boolean demo = Boolean.TRUE.equals(ruleSet.getIsDemo());
        FormalConfig formal = null;
        if (!demo) {
            formal = parseFormalConfig(ruleSet.getFormalConfig());
            validateFormalShape(formal);
        }
        Map<String, FormalConfig.DerivedMetric> derivedMap = new LinkedHashMap<>();
        if (formal != null) {
            for (FormalConfig.DerivedMetric dm : formal.derived()) {
                derivedMap.put(dm.itemCode(), dm);
            }
        }

        // 1. 校验区间连续性、权重与项目集合
        Map<String, List<Rule>> rulesByItem = new TreeMap<>();
        for (Rule rule : groupRules) {
            rulesByItem.computeIfAbsent(rule.getItemCode(), k -> new ArrayList<>()).add(rule);
        }
        BigDecimal weightSum = BigDecimal.ZERO;
        for (Map.Entry<String, List<Rule>> entry : rulesByItem.entrySet()) {
            String itemCode = entry.getKey();
            List<Rule> itemRules = entry.getValue();
            validateIntervalCoverage(itemCode, itemRules);
            BigDecimal itemWeight = validateWeightConsistency(itemCode, itemRules);
            weightSum = weightSum.add(itemWeight);
        }
        if (weightSum.compareTo(BigDecimal.ONE) != 0) {
            throw new ScoringException("RULE_CONFIG_ERROR",
                    "评分权重之和必须为 1.0000，当前为 " + weightSum.stripTrailingZeros().toPlainString(),
                    groupCode, "权重合计不等于 1");
        }

        Set<String> allRuleItems = rulesByItem.keySet();
        Set<String> baseItems = new TreeSet<>();
        for (String code : allRuleItems) {
            if (!derivedMap.containsKey(code)) {
                baseItems.add(code);
            }
        }
        if (baseItems.isEmpty()) {
            throw configError(groupCode, "分组未配置可录入的基础必测项目");
        }
        if (formal != null) {
            for (FormalConfig.BonusRule bonus : formal.bonus()) {
                if (!bonus.appliesToGroup(groupCode)) {
                    continue;
                }
                if (!allRuleItems.contains(bonus.itemCode())) {
                    throw configError("formalConfig.bonus", "加分规则引用了本分组未配置的项目：" + bonus.itemCode());
                }
            }
        }
        // 派生指标的组成项：可以是本分组的基础必测项目，也可以是仅作为计算原料的辅助录入项（如 BMI 的 weight、height）
        Set<String> auxItems = new TreeSet<>();
        for (FormalConfig.DerivedMetric dm : derivedMap.values()) {
            if (!rulesByItem.containsKey(dm.itemCode())) {
                throw configError(dm.itemCode(), "派生指标 " + dm.itemCode() + " 缺少评分区间");
            }
            for (FormalConfig.Component component : dm.components()) {
                if (derivedMap.containsKey(component.itemCode())) {
                    throw configError(dm.itemCode(), "派生指标只能由基础项目计算，不能嵌套引用其他派生指标");
                }
                if (!baseItems.contains(component.itemCode())) {
                    auxItems.add(component.itemCode());
                }
            }
        }
        Set<String> requiredInputs = new TreeSet<>(baseItems);
        requiredInputs.addAll(auxItems);

        // 2. 校验录入完整性、项目与单位
        Map<String, Measurement> inputMap = new LinkedHashMap<>();
        for (Measurement m : measurements) {
            if (m.itemCode() == null) {
                continue;
            }
            if (inputMap.put(m.itemCode(), m) != null) {
                throw new ScoringException("VALIDATION_ERROR", "同一项目不能重复录入",
                        m.itemCode(), "项目重复");
            }
        }
        List<String> missing = requiredInputs.stream().filter(code -> !inputMap.containsKey(code)).toList();
        if (!missing.isEmpty()) {
            List<FieldErrorItem> errors = missing.stream()
                    .map(code -> new FieldErrorItem(code, "缺少必测项目"))
                    .toList();
            throw new ScoringException("MISSING_ITEMS", "缺少必测项目，无法计算总分", errors);
        }
        for (String code : inputMap.keySet()) {
            if (derivedMap.containsKey(code)) {
                throw new ScoringException("VALIDATION_ERROR", "派生指标由系统计算，不能直接录入",
                        code, "不能录入派生指标");
            }
            if (!requiredInputs.contains(code)) {
                throw new ScoringException("VALIDATION_ERROR", "项目 " + code + " 不在本批次评分规则中",
                        code, "项目不在评分规则中");
            }
        }
        List<FieldErrorItem> fieldErrors = new ArrayList<>();
        for (String code : requiredInputs) {
            Measurement m = inputMap.get(code);
            List<Rule> itemRules = rulesByItem.get(code);
            try {
                BigDecimal value = MeasurementPrecision.normalize(ruleSet, metadata.get(code), m.value(), nonPositiveAllowed.contains(code));
                inputMap.put(code, new Measurement(code, value, m.unit()));
            } catch (IllegalArgumentException ex) {
                fieldErrors.add(new FieldErrorItem(code, ex.getMessage()));
            }
            if (itemRules != null) {
                String expectedUnit = itemRules.get(0).getUnit();
                if (m.unit() == null || !expectedUnit.equals(m.unit().trim())) {
                    fieldErrors.add(new FieldErrorItem(code + ".unit",
                            "单位应为 " + expectedUnit + "，收到 " + (m.unit() == null ? "空" : m.unit()) + "；禁止自动换算"));
                }
            }
        }
        if (!fieldErrors.isEmpty()) {
            throw new ScoringException("VALIDATION_ERROR", "录入值或单位不符合要求", fieldErrors);
        }

        // 3. 基础项目匹配与贡献分
        List<ScoringOutcome.ScoredItem> scoredItems = new ArrayList<>();
        Map<String, BigDecimal> rawValues = new HashMap<>();
        for (String code : baseItems) {
            Measurement m = inputMap.get(code);
            BigDecimal value = m.value().setScale(2, RoundingMode.UNNECESSARY);
            rawValues.put(code, value);
            List<Rule> itemRules = rulesByItem.get(code);
            Rule rule = matchUnique(code, value, itemRules);
            BigDecimal contributionExact = rule.getPoints().multiply(rule.getWeight());
            scoredItems.add(new ScoringOutcome.ScoredItem(
                    code, value, rule.getUnit(), rule.getId(), rule.getPoints(), rule.getWeight(),
                    contributionExact.setScale(4, RoundingMode.HALF_UP), false, List.of()));
        }
        for (String code : auxItems) {
            rawValues.put(code, inputMap.get(code).value().setScale(2, RoundingMode.UNNECESSARY));
        }

        // 4. 正式规则派生指标
        if (formal != null) {
            for (FormalConfig.DerivedMetric dm : formal.derived()) {
                String formula = dm.formula() == null || dm.formula().isBlank()
                        ? "LINEAR" : dm.formula().trim().toUpperCase(Locale.ROOT);
                BigDecimal derivedValue;
                List<ScoringOutcome.DerivedComponent> components = new ArrayList<>();
                if ("BMI".equals(formula)) {
                    derivedValue = computeBmi(dm, rawValues);
                    for (FormalConfig.Component component : dm.components()) {
                        components.add(new ScoringOutcome.DerivedComponent(component.itemCode(),
                                component.factor() == null ? BigDecimal.ONE : component.factor()));
                    }
                } else {
                    derivedValue = dm.offset() == null ? BigDecimal.ZERO : dm.offset();
                    for (FormalConfig.Component component : dm.components()) {
                        BigDecimal baseValue = rawValues.get(component.itemCode());
                        if (baseValue == null) {
                            throw configError(dm.itemCode(), "派生指标 " + dm.itemCode()
                                    + " 引用的基础项目 " + component.itemCode() + " 缺少原始值");
                        }
                        derivedValue = derivedValue.add(baseValue.multiply(component.factor()));
                        components.add(new ScoringOutcome.DerivedComponent(component.itemCode(), component.factor()));
                    }
                    derivedValue = derivedValue.setScale(2, RoundingMode.HALF_UP);
                }
                if (derivedValue.compareTo(BigDecimal.ZERO) <= 0) {
                    throw new ScoringException("RULE_CONFIG_ERROR",
                            "派生指标 " + dm.itemCode() + " 的计算结果必须大于零",
                            dm.itemCode(), "派生指标计算值无效");
                }
                List<Rule> itemRules = rulesByItem.get(dm.itemCode());
                Rule rule = matchUnique(dm.itemCode(), derivedValue, itemRules);
                BigDecimal contributionExact = rule.getPoints().multiply(rule.getWeight());
                scoredItems.add(new ScoringOutcome.ScoredItem(
                        dm.itemCode(), derivedValue, rule.getUnit(), rule.getId(), rule.getPoints(), rule.getWeight(),
                        contributionExact.setScale(4, RoundingMode.HALF_UP), true, components));
            }
        }

        // 5. 汇总（使用未舍入贡献值求和，最终四舍五入到一位小数）
        BigDecimal rawTotal = BigDecimal.ZERO;
        Map<String, BigDecimal> pointsByItem = new HashMap<>();
        for (ScoringOutcome.ScoredItem item : scoredItems) {
            BigDecimal ruleWeight = rulesByItem.get(item.itemCode()).get(0).getWeight();
            rawTotal = rawTotal.add(item.points().multiply(ruleWeight));
            pointsByItem.put(item.itemCode(), item.points());
        }

        BigDecimal bonusPoints = BigDecimal.ZERO;
        BigDecimal capApplied = BigDecimal.ZERO;
        BigDecimal totalExact = rawTotal;
        if (formal != null) {
            for (FormalConfig.BonusRule bonus : formal.bonus()) {
                if (!bonus.appliesToGroup(groupCode)) {
                    continue;
                }
                bonusPoints = bonusPoints.add(computeBonus(bonus, pointsByItem, rawValues));
            }
            if (bonusPoints.compareTo(formal.maxBonus()) > 0) {
                bonusPoints = formal.maxBonus();
            }
            bonusPoints = bonusPoints.setScale(2, RoundingMode.HALF_UP);
            totalExact = rawTotal.add(bonusPoints);
            if (totalExact.compareTo(formal.cap()) > 0) {
                capApplied = totalExact.subtract(formal.cap()).setScale(2, RoundingMode.HALF_UP);
                totalExact = formal.cap();
            }
        }
        BigDecimal total = totalExact.setScale(1, RoundingMode.HALF_UP);

        String grade = null;
        if (formal != null) {
            List<FormalConfig.GradeBand> bands = new ArrayList<>(formal.grades());
            bands.sort(Comparator.comparing(FormalConfig.GradeBand::minTotal).reversed());
            for (FormalConfig.GradeBand band : bands) {
                if (total.compareTo(band.minTotal()) >= 0) {
                    grade = band.grade();
                    break;
                }
            }
        }
        return new ScoringOutcome(total, rawTotal.setScale(4, RoundingMode.HALF_UP),
                bonusPoints.setScale(2, RoundingMode.HALF_UP), capApplied, grade, List.copyOf(scoredItems));
    }

    /** 按原始值分档或按单项得分阈值计算加分（命中多个档位取最大加分）。 */
    private BigDecimal computeBonus(FormalConfig.BonusRule bonus, Map<String, BigDecimal> pointsByItem,
                                    Map<String, BigDecimal> rawValues) {
        if (bonus.tiers() != null && !bonus.tiers().isEmpty()) {
            BigDecimal raw = rawValues.get(bonus.itemCode());
            BigDecimal best = BigDecimal.ZERO;
            for (FormalConfig.BonusTier tier : bonus.tiers()) {
                if (tier.matches(raw) && tier.bonusPoints().compareTo(best) > 0) {
                    best = tier.bonusPoints();
                }
            }
            return best;
        }
        BigDecimal itemPoints = pointsByItem.get(bonus.itemCode());
        if (itemPoints != null && bonus.minPoints() != null && bonus.bonusPoints() != null
                && itemPoints.compareTo(bonus.minPoints()) >= 0) {
            return bonus.bonusPoints();
        }
        return BigDecimal.ZERO;
    }

    /** 国标 BMI：体重(kg) ÷ 身高(m)²，四舍五入保留 1 位小数后按 2 位小数参与区间匹配。 */
    private BigDecimal computeBmi(FormalConfig.DerivedMetric dm, Map<String, BigDecimal> rawValues) {
        BigDecimal weight = null;
        BigDecimal heightCm = null;
        for (FormalConfig.Component component : dm.components()) {
            if ("weight".equals(component.itemCode())) {
                weight = rawValues.get("weight");
            } else if ("height".equals(component.itemCode())) {
                heightCm = rawValues.get("height");
            }
        }
        if (weight == null || heightCm == null) {
            throw configError(dm.itemCode(), "BMI 派生指标必须同时提供体重(weight, kg)与身高(height, cm)");
        }
        if (heightCm.compareTo(BigDecimal.ZERO) <= 0) {
            throw new ScoringException("VALIDATION_ERROR", "身高必须大于零，无法计算 BMI", "height", "身高必须大于零");
        }
        BigDecimal meters = heightCm.divide(HUNDRED, 6, RoundingMode.HALF_UP);
        BigDecimal bmi = weight.divide(meters.multiply(meters), 6, RoundingMode.HALF_UP)
                .setScale(1, RoundingMode.HALF_UP);
        return bmi.setScale(2, RoundingMode.UNNECESSARY);
    }

    private FormalConfig parseFormalConfig(String json) {
        if (json == null || json.isBlank()) {
            throw new ScoringException("RULE_CONFIG_ERROR",
                    "正式规则缺少已审核的封顶、加分、等级与派生指标配置，禁止评分与正式发布",
                    "formalConfig", "缺少正式规则配置");
        }
        try {
            FormalConfig config = strictMapper.readValue(json, FormalConfig.class);
            if (config == null) {
                throw configError("formalConfig", "正式规则配置不能为空");
            }
            return config;
        } catch (JsonProcessingException ex) {
            throw new ScoringException("RULE_CONFIG_ERROR",
                    "正式规则配置格式不正确：" + ex.getOriginalMessage(),
                    "formalConfig", "配置 JSON 无效");
        }
    }

    private void validateFormalShape(FormalConfig config) {
        if (config.cap() == null || config.cap().compareTo(BigDecimal.ZERO) <= 0) {
            throw configError("formalConfig.cap", "正式规则必须配置大于零的封顶分 cap");
        }
        if (config.maxBonus() == null || config.maxBonus().compareTo(BigDecimal.ZERO) < 0) {
            throw configError("formalConfig.maxBonus", "正式规则必须配置不小于零的加分上限 maxBonus");
        }
        if (config.grades() == null || config.grades().isEmpty()) {
            throw configError("formalConfig.grades", "正式规则必须配置等级区间 grades");
        }
        if (config.bonus() == null) {
            throw configError("formalConfig.bonus", "正式规则必须显式配置 bonus（可为空数组）");
        }
        if (config.derived() == null) {
            throw configError("formalConfig.derived", "正式规则必须显式配置 derived（可为空数组）");
        }
        boolean hasZero = false;
        List<FormalConfig.GradeBand> gradeBands = new ArrayList<>();
        for (FormalConfig.GradeBand band : config.grades()) {
            if (band == null || band.minTotal() == null || band.minTotal().compareTo(BigDecimal.ZERO) < 0
                    || band.grade() == null || band.grade().isBlank()) {
                throw configError("formalConfig.grades", "等级区间必须包含非负 minTotal 与非空 grade");
            }
            if (band.minTotal().compareTo(config.cap()) > 0) {
                throw configError("formalConfig.grades", "等级下限不能高于封顶分");
            }
            for (FormalConfig.GradeBand existing : gradeBands) {
                if (existing.minTotal().compareTo(band.minTotal()) == 0) {
                    throw configError("formalConfig.grades", "等级区间 minTotal 不能重复");
                }
            }
            if (band.minTotal().compareTo(BigDecimal.ZERO) == 0) {
                hasZero = true;
            }
            gradeBands.add(band);
        }
        if (!hasZero) {
            throw configError("formalConfig.grades", "等级区间必须从 0 分开始，避免出现无等级空档");
        }
        List<FormalConfig.BonusRule> validatedBonus = new ArrayList<>();
        for (FormalConfig.BonusRule b : config.bonus()) {
            if (b == null || b.itemCode() == null || b.itemCode().isBlank()
                    || b.bonusPoints() == null && (b.tiers() == null || b.tiers().isEmpty())) {
                throw configError("formalConfig.bonus", "加分规则字段不完整");
            }
            boolean tiered = b.tiers() != null && !b.tiers().isEmpty();
            validateBonusScope(b, validatedBonus);
            if (tiered) {
                for (FormalConfig.BonusTier tier : b.tiers()) {
                    if (tier == null || tier.bonusPoints() == null || tier.bonusPoints().compareTo(BigDecimal.ZERO) <= 0) {
                        throw configError("formalConfig.bonus", "加分档位必须包含大于零的 bonusPoints");
                    }
                    if (tier.minValue() == null && tier.maxValue() == null) {
                        throw configError("formalConfig.bonus", "加分档位至少需要配置 minValue 或 maxValue");
                    }
                    if (tier.minValue() != null && tier.minValue().stripTrailingZeros().scale() > 2
                            || tier.maxValue() != null && tier.maxValue().stripTrailingZeros().scale() > 2) {
                        throw configError("formalConfig.bonus", "加分档位数值最多保留两位小数");
                    }
                    if (tier.minValue() != null && tier.maxValue() != null
                            && tier.minValue().compareTo(tier.maxValue()) > 0) {
                        throw configError("formalConfig.bonus", "加分档位的 minValue 不能大于 maxValue");
                    }
                }
            } else {
                if (b.minPoints() == null || b.bonusPoints().compareTo(BigDecimal.ZERO) <= 0
                        || b.minPoints().compareTo(BigDecimal.ZERO) < 0 || b.minPoints().compareTo(HUNDRED) > 0) {
                    throw configError("formalConfig.bonus", "加分规则字段不完整或超出范围");
                }
            }
            validatedBonus.add(b);
        }
        Set<String> derivedCodes = new HashSet<>();
        for (FormalConfig.DerivedMetric dm : config.derived()) {
            if (dm == null || dm.itemCode() == null || dm.itemCode().isBlank()
                    || dm.components() == null || dm.components().isEmpty()) {
                throw configError("formalConfig.derived", "派生指标必须包含 itemCode 与非空 components");
            }
            if (!derivedCodes.add(dm.itemCode())) {
                throw configError("formalConfig.derived", "派生指标编码不能重复");
            }
            String formula = dm.formula() == null || dm.formula().isBlank()
                    ? "LINEAR" : dm.formula().trim().toUpperCase(Locale.ROOT);
            if (!"LINEAR".equals(formula) && !"BMI".equals(formula)) {
                throw configError("formalConfig.derived", "不支持的派生指标公式：" + dm.formula() + "（仅支持 LINEAR 与 BMI）");
            }
            if ("BMI".equals(formula)) {
                if (dm.offset() != null && dm.offset().compareTo(BigDecimal.ZERO) != 0) {
                    throw configError("formalConfig.derived", "BMI 派生指标不支持 offset");
                }
                Set<String> bmiInputs = new HashSet<>();
                for (FormalConfig.Component c : dm.components()) {
                    if (c == null || c.itemCode() == null || c.itemCode().isBlank()) {
                        throw configError("formalConfig.derived", "BMI 派生指标的组成项必须包含 itemCode");
                    }
                    bmiInputs.add(c.itemCode());
                }
                if (!bmiInputs.equals(Set.of("weight", "height"))) {
                    throw configError("formalConfig.derived", "BMI 派生指标的组成项必须且只能为 weight 与 height");
                }
            } else {
                if (dm.offset() != null && dm.offset().scale() > 2) {
                    throw configError("formalConfig.derived", "派生指标 offset 最多保留两位小数");
                }
                Set<String> components = new HashSet<>();
                for (FormalConfig.Component c : dm.components()) {
                    if (c == null || c.itemCode() == null || c.itemCode().isBlank() || c.factor() == null
                            || c.factor().compareTo(BigDecimal.ZERO) == 0) {
                        throw configError("formalConfig.derived", "派生指标组成项必须包含 itemCode 与非零 factor");
                    }
                    if (!components.add(c.itemCode())) {
                        throw configError("formalConfig.derived", "派生指标的组成项不能重复");
                    }
                    if (c.factor().stripTrailingZeros().scale() > 4) {
                        throw configError("formalConfig.derived", "派生指标系数最多保留四位小数");
                    }
                }
            }
        }
    }

    /** 同一项目的加分规则适用范围不能重叠（全局与任意分组、或两个分组集合有交集）。 */
    private void validateBonusScope(FormalConfig.BonusRule candidate, List<FormalConfig.BonusRule> existing) {
        Set<String> candidateScope = scopeOf(candidate);
        for (FormalConfig.BonusRule other : existing) {
            if (!other.itemCode().equals(candidate.itemCode())) {
                continue;
            }
            Set<String> otherScope = scopeOf(other);
            boolean overlaps = candidateScope.isEmpty() || otherScope.isEmpty() || !Collections.disjoint(candidateScope, otherScope);
            if (overlaps) {
                throw configError("formalConfig.bonus", "同一项目不能配置多条适用范围重叠的加分规则：" + candidate.itemCode());
            }
        }
    }

    private Set<String> scopeOf(FormalConfig.BonusRule rule) {
        return rule.groupCodes() == null || rule.groupCodes().isEmpty()
                ? new TreeSet<>() : new TreeSet<>(rule.groupCodes());
    }

    private void validateIntervalCoverage(String itemCode, List<Rule> itemRules) {
        List<Rule> sorted = new ArrayList<>(itemRules);
        sorted.sort(Comparator.comparing(Rule::getRangeLower));
        Rule first = sorted.get(0);
        if (first.getRangeLower().compareTo(BigDecimal.ZERO) > 0) {
            throw configError(itemCode, "项目 " + itemCode + " 的评分区间必须从 0 或以下开始，当前存在空档");
        }
        for (int i = 0; i < sorted.size(); i++) {
            Rule rule = sorted.get(i);
            if (rule.getRangeUpper() != null && rule.getRangeLower().compareTo(rule.getRangeUpper()) >= 0) {
                throw configError(itemCode, "项目 " + itemCode + " 存在下限不小于上限的区间");
            }
            if (i < sorted.size() - 1) {
                Rule next = sorted.get(i + 1);
                if (rule.getRangeUpper() == null) {
                    throw configError(itemCode, "项目 " + itemCode + " 的评分区间存在重叠（无上界区间后仍有区间）");
                }
                int cmp = next.getRangeLower().compareTo(rule.getRangeUpper());
                if (cmp < 0) {
                    throw configError(itemCode, "项目 " + itemCode + " 的评分区间存在重叠");
                }
                if (cmp > 0) {
                    throw configError(itemCode, "项目 " + itemCode + " 的评分区间存在空档");
                }
            } else if (rule.getRangeUpper() != null) {
                throw configError(itemCode, "项目 " + itemCode + " 的最后一个评分区间必须无上界，当前存在空档");
            }
        }
    }

    private BigDecimal validateWeightConsistency(String itemCode, List<Rule> itemRules) {
        BigDecimal weight = itemRules.get(0).getWeight();
        for (Rule rule : itemRules) {
            if (rule.getWeight() == null || rule.getWeight().compareTo(weight) != 0) {
                throw configError(itemCode, "项目 " + itemCode + " 的权重在各区间不一致");
            }
        }
        return weight;
    }

    private Rule matchUnique(String itemCode, BigDecimal value, List<Rule> itemRules) {
        List<Rule> matched = new ArrayList<>();
        for (Rule rule : itemRules) {
            boolean lowerOk = value.compareTo(rule.getRangeLower()) >= 0;
            boolean upperOk = rule.getRangeUpper() == null || value.compareTo(rule.getRangeUpper()) < 0;
            if (lowerOk && upperOk) {
                matched.add(rule);
            }
        }
        if (matched.size() != 1) {
            String reason = matched.isEmpty() ? "未命中任何评分区间（空档）" : "命中多个评分区间（重叠）";
            throw configError(itemCode, "项目 " + itemCode + " 在值 " + value.toPlainString() + " 时" + reason);
        }
        return matched.get(0);
    }

    private ScoringException configError(String field, String message) {
        return new ScoringException("RULE_CONFIG_ERROR", message, field, message);
    }
}