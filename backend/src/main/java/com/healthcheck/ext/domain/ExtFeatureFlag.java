package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtFeatureFlag {
    private Long id;
    private String flagKey;
    private String scopeType;
    private String scopeKey;
    private Boolean enabled;
    private String description;
    private Long updatedBy;
    private Integer lockVersion;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}