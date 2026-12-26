package com.healthcheck.domain;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class Rule {
    private Long id;
    private Long ruleSetId;
    private String groupCode;
    private String itemCode;
    private String unit;
    private BigDecimal rangeLower;
    private BigDecimal rangeUpper;
    private BigDecimal points;
    private BigDecimal weight;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
