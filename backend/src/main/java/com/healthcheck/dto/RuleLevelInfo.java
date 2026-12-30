package com.healthcheck.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * 规则版本的等级契约。等级阈值只在规则版本配置了 grades 时可用；
 * maxTotal 来自 formal_config.cap（未配置时按 100 处理），用于等级带与分数段的轴范围。
 * policyNotes 来自 formal_config.policyNotes，用于展示等级用途、补测与毕业等官方说明。
 * 注意：DEMO 可在 formal_config 中配置“演示等级带”供学生端定位展示，
 * 统计分析侧仍由 RuleLevelService.describeForAnalytics 按 DEMO 无等级返回。
 */
public record RuleLevelInfo(boolean levelsEnabled, BigDecimal maxTotal, List<GradeBand> gradeBands,
                             List<String> policyNotes) {

    public record GradeBand(String name, BigDecimal minTotal) {
    }
}