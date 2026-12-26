package com.healthcheck.dto;

import lombok.Data;

import java.math.BigDecimal;

@Data
public class ResultView {
    private Long id;
    private Long testId;
    private String itemCode;
    private String itemName;
    private BigDecimal value;
    private String unit;
    private Long ruleId;
    private BigDecimal points;
    private BigDecimal contribution;
    private BigDecimal rangeLower;
    private BigDecimal rangeUpper;
    private BigDecimal weight;
    private String ruleUnit;
}
