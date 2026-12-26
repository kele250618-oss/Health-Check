package com.healthcheck.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class MyTestSummary {
    private Long id;
    private Long batchId;
    private String batchName;
    private String term;
    private String batchMode;
    private Long ruleSetId;
    private String ruleSetCode;
    private String ruleSetName;
    private Integer ruleSetVersion;
    private Boolean ruleSetDemo;
    private String className;
    private Integer revision;
    private String attemptType;
    private BigDecimal total;
    private String grade;
    private LocalDateTime publishedAt;
    private LocalDateTime createdAt;
    private String reportStatus;
}
