package com.healthcheck.domain;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class ResultRecord {
    private Long id;
    private Long testId;
    private String itemCode;
    private BigDecimal value;
    private String unit;
    private Long ruleId;
    private BigDecimal points;
    private BigDecimal contribution;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
