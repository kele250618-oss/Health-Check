package com.healthcheck.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.Item;
import com.healthcheck.domain.Rule;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.dto.RuleSample;
import com.healthcheck.dto.RuleValidationIssue;
import com.healthcheck.dto.RuleValidationResponse;
import com.healthcheck.dto.WeightSummary;
import com.healthcheck.service.scoring.FormalConfig;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

@Service
public class RuleValidationService {

    private final ObjectMapper strictMapper;

    public RuleValidationService(ObjectMapper objectMapper) {
        this.strictMapper = objectMapper.copy().enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    }

    public RuleValidationResponse validate(RuleSet ruleSet, List<Rule> rules, List<Item> items) {
        List<RuleValidationIssue> issues = new ArrayList<>();
        List<RuleSample> samples = new ArrayList<>();
        List<WeightSummary> weights = new ArrayList<>();
        List<String> groups = new ArrayList<>();
        List<RuleValidationResponse.WeightSum> weightSums = new ArrayList<>();

        if (rules == null || rules.isEmpty()) {
            issues.add(new RuleValidationIssue("EMPTY_RULES", null, null, "规则集至少需要配置一条评分区间"));
            return new RuleValidationResponse(false, issues, samples, weights, groups, weightSums);
        }

        Map<String, Item> itemMap = new HashMap<>();
        for (Item item : items) {
            itemMap.put(item.getCode(), item);
        }

        FormalConfig formalConfig = null;
        Set<String> derivedCodes = new HashSet<>();
        boolean demo = Boolean.TRUE.equals(ruleSet.getIsDemo());
        if (!demo) {
            if (ruleSet.getFormalConfig() == null || ruleSet.getFormalConfig().isBlank()) {
                issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null,
                        "正式规则缺少已审核配置（封顶、加分上限、等级、加分与派生指标数组），禁止发布"));
            } else {
                try {
                    formalConfig = strictMapper.readValue(ruleSet.getFormalConfig(), FormalConfig.class);
                    if (formalConfig == null) {
                        issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null, "正式规则配置不能为空"));
                    } else {
                        validateFormalConfig(formalConfig, issues);
                        if (formalConfig.derived() != null) {
                            formalConfig.derived().stream().filter(Objects::nonNull).forEach(d -> {
                                if (d.itemCode() != null) {
                                    derivedCodes.add(d.itemCode());
                                }
                            });
                        }
                    }
                } catch (JsonProcessingException ex) {
                    issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null,
                            "正式规则配置 JSON 无效：" + ex.getOriginalMessage()));
                }
            }
        }

        // 按 分组 -> 项目 聚合
        Map<String, Map<String, List<Rule>>> grouped = new TreeMap<>();
        for (Rule rule : rules) {
            String group = rule.getGroupCode() == null ? "" : rule.getGroupCode().trim();
            if (group.isEmpty()) {
                issues.add(new RuleValidationIssue("GROUP_CODE", null, rule.getItemCode(), "分组编码不能为空"));
                continue;
            }
            grouped.computeIfAbsent(group, k -> new TreeMap<>())
                    .computeIfAbsent(rule.getItemCode(), k -> new ArrayList<>()).add(rule);
        }
        groups.addAll(grouped.keySet());

        for (Map.Entry<String, Map<String, List<Rule>>> groupEntry : grouped.entrySet()) {
            String groupCode = groupEntry.getKey();
            Map<String, List<Rule>> itemRulesMap = groupEntry.getValue();
            BigDecimal weightSum = BigDecimal.ZERO;
            for (Map.Entry<String, List<Rule>> itemEntry : itemRulesMap.entrySet()) {
                String itemCode = itemEntry.getKey();
                List<Rule> itemRules = itemEntry.getValue();
                Item item = itemMap.get(itemCode);
                boolean derived = derivedCodes.contains(itemCode);
                if (item == null) {
                    issues.add(new RuleValidationIssue("UNKNOWN_ITEM", groupCode, itemCode,
                            "项目字典中不存在编码 " + itemCode));
                }

                // 单位与权重一致性
                String unit = itemRules.get(0).getUnit();
                BigDecimal weight = itemRules.get(0).getWeight();
                boolean unitMismatchReported = false;
                boolean weightMismatchReported = false;
                for (Rule rule : itemRules) {
                    if (!Objects.equals(unit, rule.getUnit())) {
                        if (!unitMismatchReported) {
                            issues.add(new RuleValidationIssue("UNIT_INCONSISTENT", groupCode, itemCode,
                                    "同一项目各区间的单位不一致"));
                            unitMismatchReported = true;
                        }
                    }
                    if (rule.getWeight() == null || weight == null || rule.getWeight().compareTo(weight) != 0) {
                        if (!weightMismatchReported) {
                            issues.add(new RuleValidationIssue("WEIGHT_INCONSISTENT", groupCode, itemCode,
                                    "同一项目各区间的权重必须一致（权重按项目去重后求和）"));
                            weightMismatchReported = true;
                        }
                    }
                    if (rule.getWeight() != null && (rule.getWeight().compareTo(BigDecimal.ZERO) <= 0
                            || rule.getWeight().compareTo(BigDecimal.ONE) > 0)) {
                        issues.add(new RuleValidationIssue("WEIGHT_RANGE", groupCode, itemCode, "权重必须大于 0 且不超过 1"));
                    }
                }
                if (item != null && !Objects.equals(item.getUnit(), unit)) {
                    issues.add(new RuleValidationIssue("UNIT_MISMATCH", groupCode, itemCode,
                            "规则单位 " + unit + " 与项目字典单位 " + item.getUnit() + " 不一致"));
                }
                BigDecimal effectiveWeight = weight == null ? BigDecimal.ZERO : weight;
                weightSum = weightSum.add(effectiveWeight);
                weights.add(new WeightSummary(groupCode, itemCode, effectiveWeight, derived));

                // 区间与样例
                validateItemIntervals(groupCode, itemCode, itemRules, issues, samples);
            }
            boolean sumOk = weightSum.compareTo(BigDecimal.ONE) == 0;
            weightSums.add(new RuleValidationResponse.WeightSum(groupCode, weightSum, sumOk));
            if (!sumOk) {
                issues.add(new RuleValidationIssue("WEIGHT_SUM", groupCode, null,
                        "分组 " + groupCode + " 的权重合计为 " + weightSum.stripTrailingZeros().toPlainString()
                                + "，必须等于 1.0000"));
            }

            // 正式配置中的项目引用：加分、派生
            if (formalConfig != null) {
                if (formalConfig.bonus() != null) {
                    for (FormalConfig.BonusRule bonus : formalConfig.bonus()) {
                        if (bonus != null && bonus.itemCode() != null && bonus.appliesToGroup(groupCode)
                                && !itemRulesMap.containsKey(bonus.itemCode())) {
                            issues.add(new RuleValidationIssue("FORMAL_BONUS", groupCode, bonus.itemCode(),
                                    "加分规则引用的项目 " + bonus.itemCode() + " 在该分组未配置评分区间"));
                        }
                    }
                }
                if (formalConfig.derived() != null) {
                    for (FormalConfig.DerivedMetric dm : formalConfig.derived()) {
                        if (dm == null || dm.itemCode() == null) {
                            continue;
                        }
                        if (!itemRulesMap.containsKey(dm.itemCode())) {
                            issues.add(new RuleValidationIssue("FORMAL_DERIVED", groupCode, dm.itemCode(),
                                    "派生指标 " + dm.itemCode() + " 在该分组缺少评分区间"));
                        }
                        if (dm.components() != null) {
                            for (FormalConfig.Component c : dm.components()) {
                                if (c == null || c.itemCode() == null) {
                                    continue;
                                }
                                if (derivedCodes.contains(c.itemCode())) {
                                    issues.add(new RuleValidationIssue("FORMAL_DERIVED", groupCode, dm.itemCode(),
                                            "派生指标只能引用基础必测项目，不能嵌套引用派生指标 " + c.itemCode()));
                                } else if (!itemRulesMap.containsKey(c.itemCode()) && !itemMap.containsKey(c.itemCode())) {
                                    issues.add(new RuleValidationIssue("FORMAL_DERIVED", groupCode, dm.itemCode(),
                                            "派生指标引用的项目 " + c.itemCode() + " 既未在该分组配置评分区间，也不在项目字典中"));
                                }
                            }
                        }
                    }
                }
            }
        }

        boolean valid = issues.isEmpty() && samples.stream().allMatch(RuleSample::passed);
        return new RuleValidationResponse(valid, issues, samples, weights, groups, weightSums);
    }

    private void validateItemIntervals(String groupCode, String itemCode, List<Rule> itemRules,
                                       List<RuleValidationIssue> issues, List<RuleSample> samples) {
        List<Rule> sorted = new ArrayList<>(itemRules);
        sorted.sort(Comparator.comparing(Rule::getRangeLower));
        Rule first = sorted.get(0);
        boolean broken = false;
        if (first.getRangeLower() == null || first.getRangeLower().compareTo(BigDecimal.ZERO) > 0) {
            issues.add(new RuleValidationIssue("INTERVAL_GAP", groupCode, itemCode,
                    "评分区间必须从 0 或以下开始（左闭右开），当前首段下限大于 0，存在空档"));
            broken = true;
        }
        for (int i = 0; i < sorted.size(); i++) {
            Rule rule = sorted.get(i);
            if (rule.getRangeLower() == null) {
                issues.add(new RuleValidationIssue("INTERVAL_BOUNDS", groupCode, itemCode, "区间下限不能为空"));
                broken = true;
                continue;
            }
            if (rule.getRangeUpper() != null && rule.getRangeLower().compareTo(rule.getRangeUpper()) >= 0) {
                issues.add(new RuleValidationIssue("INTERVAL_BOUNDS", groupCode, itemCode, "区间下限必须小于上限"));
                broken = true;
            }
            if (rule.getPoints() == null || rule.getPoints().compareTo(BigDecimal.ZERO) < 0
                    || rule.getPoints().compareTo(new BigDecimal("100")) > 0) {
                issues.add(new RuleValidationIssue("POINTS_RANGE", groupCode, itemCode, "分值必须在 0 到 100 之间"));
                broken = true;
            }
            if (i < sorted.size() - 1) {
                Rule next = sorted.get(i + 1);
                if (rule.getRangeUpper() == null) {
                    issues.add(new RuleValidationIssue("INTERVAL_OVERLAP", groupCode, itemCode,
                            "无上界区间之后不能再有其他区间（区间重叠）"));
                    broken = true;
                } else {
                    int cmp = next.getRangeLower().compareTo(rule.getRangeUpper());
                    if (cmp < 0) {
                        issues.add(new RuleValidationIssue("INTERVAL_OVERLAP", groupCode, itemCode,
                                "评分区间存在重叠：[" + plain(rule.getRangeLower()) + "," + plain(rule.getRangeUpper())
                                        + ") 与 [" + plain(next.getRangeLower()) + ","
                                        + (next.getRangeUpper() == null ? "+∞" : plain(next.getRangeUpper())) + ")"));
                        broken = true;
                    } else if (cmp > 0) {
                        issues.add(new RuleValidationIssue("INTERVAL_GAP", groupCode, itemCode,
                                "评分区间存在空档：" + plain(rule.getRangeUpper()) + " 到 "
                                        + plain(next.getRangeLower()) + " 之间未被覆盖"));
                        broken = true;
                    }
                }
            } else if (rule.getRangeUpper() != null) {
                issues.add(new RuleValidationIssue("INTERVAL_GAP", groupCode, itemCode,
                        "最后一个评分区间必须无上界（upper 为空），当前在 " + plain(rule.getRangeUpper()) + " 以上存在空档"));
                broken = true;
            }
        }

        // 样例：每段取一个两位小数可录入值（首段取 0.01，其余取 lower）
        for (Rule rule : sorted) {
            if (rule.getRangeLower() == null) {
                continue;
            }
            BigDecimal sampleValue = rule.getRangeLower().compareTo(BigDecimal.ZERO) == 0
                    ? new BigDecimal("0.01") : rule.getRangeLower();
            if (rule.getRangeUpper() != null && sampleValue.compareTo(rule.getRangeUpper()) >= 0) {
                issues.add(new RuleValidationIssue("INTERVAL_EMPTY", groupCode, itemCode,
                        "区间 [" + plain(rule.getRangeLower()) + "," + plain(rule.getRangeUpper())
                                + ") 在两位小数精度下没有可录入的值"));
                continue;
            }
            List<Rule> matched = new ArrayList<>();
            for (Rule candidate : sorted) {
                boolean lowerOk = candidate.getRangeLower() != null && sampleValue.compareTo(candidate.getRangeLower()) >= 0;
                boolean upperOk = candidate.getRangeUpper() == null || sampleValue.compareTo(candidate.getRangeUpper()) < 0;
                if (lowerOk && upperOk) {
                    matched.add(candidate);
                }
            }
            boolean passed = !broken && matched.size() == 1;
            String note;
            if (passed) {
                note = "区间 [" + plain(rule.getRangeLower()) + ", "
                        + (rule.getRangeUpper() == null ? "+∞" : plain(rule.getRangeUpper())) + ") 样例命中唯一区间";
            } else if (matched.isEmpty()) {
                note = "样例未命中任何区间";
            } else if (matched.size() > 1) {
                note = "样例同时命中 " + matched.size() + " 个区间";
            } else {
                note = "区间存在结构问题，样例未通过";
            }
            samples.add(new RuleSample(groupCode, itemCode, sampleValue.setScale(2, RoundingMode.HALF_UP),
                    rule.getPoints(), passed, note));
        }
    }

    private void validateFormalConfig(FormalConfig config, List<RuleValidationIssue> issues) {
        if (config.cap() == null || config.cap().compareTo(BigDecimal.ZERO) <= 0) {
            issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null, "正式规则必须配置大于零的封顶分 cap"));
        }
        if (config.maxBonus() == null || config.maxBonus().compareTo(BigDecimal.ZERO) < 0) {
            issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null, "正式规则必须配置不小于零的加分上限 maxBonus"));
        }
        if (config.grades() == null || config.grades().isEmpty()) {
            issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null, "正式规则必须配置等级区间 grades"));
        } else {
            boolean hasZero = false;
            List<BigDecimal> mins = new ArrayList<>();
            for (FormalConfig.GradeBand band : config.grades()) {
                if (band == null || band.minTotal() == null || band.grade() == null || band.grade().isBlank()
                        || band.minTotal().compareTo(BigDecimal.ZERO) < 0) {
                    issues.add(new RuleValidationIssue("FORMAL_GRADE", null, null, "等级区间字段不完整或下限为负"));
                    continue;
                }
                if (config.cap() != null && band.minTotal().compareTo(config.cap()) > 0) {
                    issues.add(new RuleValidationIssue("FORMAL_GRADE", null, null, "等级下限不能高于封顶分"));
                }
                if (mins.stream().anyMatch(v -> v.compareTo(band.minTotal()) == 0)) {
                    issues.add(new RuleValidationIssue("FORMAL_GRADE", null, null, "等级下限 minTotal 不能重复"));
                }
                mins.add(band.minTotal());
                if (band.minTotal().compareTo(BigDecimal.ZERO) == 0) {
                    hasZero = true;
                }
            }
            if (!hasZero) {
                issues.add(new RuleValidationIssue("FORMAL_GRADE", null, null, "等级区间必须从 0 分开始覆盖"));
            }
        }
        if (config.bonus() == null) {
            issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null, "正式规则必须显式配置 bonus 数组（可为空）"));
        } else {
            List<FormalConfig.BonusRule> validated = new ArrayList<>();
            for (FormalConfig.BonusRule b : config.bonus()) {
                if (b == null || b.itemCode() == null || b.itemCode().isBlank()) {
                    issues.add(new RuleValidationIssue("FORMAL_BONUS", null, null, "加分规则缺少 itemCode"));
                    continue;
                }
                boolean tiered = b.tiers() != null && !b.tiers().isEmpty();
                boolean scopeOk = true;
                if (tiered) {
                    for (FormalConfig.BonusTier tier : b.tiers()) {
                        if (tier == null || tier.bonusPoints() == null || tier.bonusPoints().compareTo(BigDecimal.ZERO) <= 0) {
                            issues.add(new RuleValidationIssue("FORMAL_BONUS", null, b.itemCode(),
                                    "加分档位缺少大于零的 bonusPoints"));
                            scopeOk = false;
                        } else if (tier.minValue() == null && tier.maxValue() == null) {
                            issues.add(new RuleValidationIssue("FORMAL_BONUS", null, b.itemCode(),
                                    "加分档位至少需要配置 minValue 或 maxValue"));
                            scopeOk = false;
                        } else if ((tier.minValue() != null && tier.minValue().stripTrailingZeros().scale() > 2)
                                || (tier.maxValue() != null && tier.maxValue().stripTrailingZeros().scale() > 2)) {
                            issues.add(new RuleValidationIssue("FORMAL_BONUS", null, b.itemCode(),
                                    "加分档位数值最多保留两位小数"));
                            scopeOk = false;
                        } else if (tier.minValue() != null && tier.maxValue() != null
                                && tier.minValue().compareTo(tier.maxValue()) > 0) {
                            issues.add(new RuleValidationIssue("FORMAL_BONUS", null, b.itemCode(),
                                    "加分档位的 minValue 不能大于 maxValue"));
                            scopeOk = false;
                        }
                    }
                } else if (b.minPoints() == null || b.bonusPoints() == null
                        || b.bonusPoints().compareTo(BigDecimal.ZERO) <= 0
                        || b.minPoints().compareTo(BigDecimal.ZERO) < 0
                        || b.minPoints().compareTo(new BigDecimal("100")) > 0) {
                    issues.add(new RuleValidationIssue("FORMAL_BONUS", null, b.itemCode(),
                            "加分规则不完整：需要 itemCode、0~100 的 minPoints 与大于零的 bonusPoints"));
                    scopeOk = false;
                }
                if (!scopeOk) {
                    continue;
                }
                Set<String> candidateScope = b.groupCodes() == null ? Set.of() : new HashSet<>(b.groupCodes());
                for (FormalConfig.BonusRule other : validated) {
                    if (!other.itemCode().equals(b.itemCode())) {
                        continue;
                    }
                    Set<String> otherScope = other.groupCodes() == null ? Set.of() : new HashSet<>(other.groupCodes());
                    if (candidateScope.isEmpty() || otherScope.isEmpty() || !Collections.disjoint(candidateScope, otherScope)) {
                        issues.add(new RuleValidationIssue("FORMAL_BONUS", null, b.itemCode(),
                                "同一项目不能配置多条适用范围重叠的加分规则"));
                        scopeOk = false;
                        break;
                    }
                }
                if (scopeOk) {
                    validated.add(b);
                }
            }
        }
        if (config.derived() == null) {
            issues.add(new RuleValidationIssue("FORMAL_CONFIG", null, null, "正式规则必须显式配置 derived 数组（可为空）"));
        } else {
            Set<String> seen = new HashSet<>();
            for (FormalConfig.DerivedMetric dm : config.derived()) {
                if (dm == null || dm.itemCode() == null || dm.itemCode().isBlank()
                        || dm.components() == null || dm.components().isEmpty()) {
                    issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm == null ? null : dm.itemCode(),
                            "派生指标必须包含 itemCode 与非空 components"));
                    continue;
                }
                if (!seen.add(dm.itemCode())) {
                    issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm.itemCode(), "派生指标编码不能重复"));
                }
                String formula = dm.formula() == null || dm.formula().isBlank()
                        ? "LINEAR" : dm.formula().trim().toUpperCase(Locale.ROOT);
                if ("BMI".equals(formula)) {
                    if (dm.offset() != null && dm.offset().compareTo(BigDecimal.ZERO) != 0) {
                        issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm.itemCode(),
                                "BMI 派生指标不支持 offset"));
                    }
                    Set<String> inputs = new HashSet<>();
                    for (FormalConfig.Component c : dm.components()) {
                        if (c == null || c.itemCode() == null || c.itemCode().isBlank()) {
                            issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm.itemCode(),
                                    "BMI 派生指标的组成项必须包含 itemCode"));
                        } else {
                            inputs.add(c.itemCode());
                        }
                    }
                    if (!inputs.equals(Set.of("weight", "height"))) {
                        issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm.itemCode(),
                                "BMI 派生指标的组成项必须且只能为 weight 与 height"));
                    }
                } else if (!"LINEAR".equals(formula)) {
                    issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm.itemCode(),
                            "不支持的派生指标公式：" + dm.formula() + "（仅支持 LINEAR 与 BMI）"));
                } else {
                    Set<String> componentSeen = new HashSet<>();
                    for (FormalConfig.Component c : dm.components()) {
                        if (c == null || c.itemCode() == null || c.itemCode().isBlank() || c.factor() == null
                                || c.factor().compareTo(BigDecimal.ZERO) == 0) {
                            issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm.itemCode(),
                                    "派生指标组成项必须包含 itemCode 与非零 factor"));
                        } else if (!componentSeen.add(c.itemCode())) {
                            issues.add(new RuleValidationIssue("FORMAL_DERIVED", null, dm.itemCode(),
                                    "派生指标的组成项不能重复"));
                        }
                    }
                }
            }
        }
    }

    private String plain(BigDecimal value) {
        return value == null ? "空" : value.stripTrailingZeros().toPlainString();
    }
}
