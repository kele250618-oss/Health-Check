package com.healthcheck.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** EXAM-03 成绩公示期配置：默认 7 天，允许 1~30 天；非法值在启动时校验失败。 */
@Data
@Validated
@ConfigurationProperties(prefix = "healthcheck.score-publicity")
public class ScorePublicityProperties {

    @Min(value = 1, message = "成绩公示期 window-days 必须为 1~30 天")
    @Max(value = 30, message = "成绩公示期 window-days 必须为 1~30 天")
    private int windowDays = 7;
}
