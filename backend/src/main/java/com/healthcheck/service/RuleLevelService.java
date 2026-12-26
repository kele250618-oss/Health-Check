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
 * 把规则版本 formal_config 中的 cap / grades 解析为统一等级契约。
 * 只读规则配置，不在代码中硬编码 60/80/90；当规则没有等级配置时明确返回 levelsEnabled=false。
 */
@Service
@RequiredArgsConstructor
public class RuleLevelService {

    private static final BigDecimal DEFAULT_MAX_TOTAL = new BigDecimal("100");

    private final ObjectMapper objectMapper;

    public RuleLevelInfo describe(RuleSet ruleSet) {
        if (ruleSet == null || Boolean.TRUE.equals(ruleSet.getIsDemo())
                || ruleSet.getFormalConfig() == null || ruleSet.getFormalConfig().isBlank()) {
            return new RuleLevelInfo(false, DEFAULT_MAX_TOTAL, List.of());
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
            return new RuleLevelInfo(!bands.isEmpty(), maxTotal, List.copyOf(bands));
        } catch (Exception ex) {
            return new RuleLevelInfo(false, DEFAULT_MAX_TOTAL, List.of());
        }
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
