package com.healthcheck.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.dto.RuleLevelInfo;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * 把规则版本 formal_config 中的 cap / grades / policyNotes 解析为统一等级契约。
 * 只读规则配置，不在代码中硬编码 60/80/90；当规则没有等级配置时明确返回 levelsEnabled=false。
 * 学生端允许 DEMO 规则配置的“演示等级带”；统计分析侧使用 describeForAnalytics 保持 DEMO 无等级口径。
 */
@Service
@RequiredArgsConstructor
public class RuleLevelService {

    private static final BigDecimal DEFAULT_MAX_TOTAL = new BigDecimal("100");

    private final ObjectMapper objectMapper;

    /** 学生端/通用口径：只要规则配置了有效 grades 即返回等级带（含 DEMO 演示等级带）。 */
    public RuleLevelInfo describe(RuleSet ruleSet) {
        if (ruleSet == null
                || ruleSet.getFormalConfig() == null || ruleSet.getFormalConfig().isBlank()) {
            return new RuleLevelInfo(false, DEFAULT_MAX_TOTAL, List.of(), List.of());
        }
        try {
            JsonNode node = objectMapper.readTree(ruleSet.getFormalConfig());
            BigDecimal maxTotal = node.hasNonNull("cap") ? node.get("cap").decimalValue() : DEFAULT_MAX_TOTAL;
            if (maxTotal.compareTo(BigDecimal.ZERO) <= 0) {
                maxTotal = DEFAULT_MAX_TOTAL;
            }
            List<RuleLevelInfo.GradeBand> bands = new ArrayList<>();
            JsonNode grades = node.path("grades");
            if (grades.isArray()) {
                for (JsonNode item : grades) {
                    if (item.hasNonNull("minTotal") && item.hasNonNull("grade")) {
                        String name = item.get("grade").asText("").trim();
                        if (!name.isEmpty()) {
                            bands.add(new RuleLevelInfo.GradeBand(name, item.get("minTotal").decimalValue()));
                        }
                    }
                }
            }
            bands.sort(Comparator.comparing(RuleLevelInfo.GradeBand::minTotal).reversed());
            List<String> policyNotes = new ArrayList<>();
            JsonNode notes = node.path("policyNotes");
            if (notes.isArray()) {
                for (JsonNode item : notes) {
                    String note = item.asText("").trim();
                    if (!note.isEmpty()) {
                        policyNotes.add(note);
                    }
                }
            }
            return new RuleLevelInfo(!bands.isEmpty(), maxTotal, List.copyOf(bands), List.copyOf(policyNotes));
        } catch (Exception ex) {
            return new RuleLevelInfo(false, DEFAULT_MAX_TOTAL, List.of(), List.of());
        }
    }

    /**
     * 统计分析口径：DEMO 模拟规则不参与正式等级统计（不输出优秀率/等级构成），
     * 即使其配置了供学生端演示的等级带。
     */
    public RuleLevelInfo describeForAnalytics(RuleSet ruleSet) {
        if (ruleSet == null || Boolean.TRUE.equals(ruleSet.getIsDemo())) {
            return new RuleLevelInfo(false, DEFAULT_MAX_TOTAL, List.of(), List.of());
        }
        return describe(ruleSet);
    }

    /** 按等级名称读取阈值；规则未配置对应等级时返回 null，而不是回退到 60/80/90。 */
    public BigDecimal threshold(RuleLevelInfo info, String... names) {
        if (info == null || !info.levelsEnabled()) {
            return null;
        }
        for (String name : names) {
            for (RuleLevelInfo.GradeBand band : info.gradeBands()) {
                if (band.name().equals(name)) {
                    return band.minTotal();
                }
            }
        }
        return null;
    }
}