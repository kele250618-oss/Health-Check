package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class RuleSet {
    private Long id;
    private String code;
    private String name;
    private Integer version;
    private String source;
    private String scope;
    private String roundingMode;
    private String status;
    private Boolean isDemo;
    private String formalConfig;
    private String notes;
    private Long createdBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private Long publishedBy;
    private LocalDateTime publishedAt;
}
