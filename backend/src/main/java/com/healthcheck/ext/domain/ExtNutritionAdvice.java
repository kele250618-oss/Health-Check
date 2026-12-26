package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtNutritionAdvice {
    private Long id;
    private Long testRecordId;
    private Long analysisOutputId;
    private String calcAlgoVersion;
    private String calcTargetRange;
    private String foodCombosJson;
    private String disclaimerVersion;
    private String disclaimerText;
    private LocalDateTime createdAt;
}