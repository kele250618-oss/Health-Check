package com.healthcheck.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 规则版本的等级契约。等级阈值只在规则版本配置了 grades 时可用；
 * DEMO_2024 没有等级配置，因此 levelsEnabled=false，统计与图表不得输出“优秀率”等指标。
 * maxTotal 来自 formal_config.cap（未配置时按 100 处理），用于等级带与分数段的轴范围。
 */
public record RuleLevelInfo(boolean levelsEnabled, BigDecimal maxTotal, List<GradeBand> gradeBands) {

    public record GradeBand(String name, BigDecimal minTotal) {
    }
}
