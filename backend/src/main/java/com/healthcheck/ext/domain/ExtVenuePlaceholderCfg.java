package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtVenuePlaceholderCfg {
    private Long id;
    private String poiTypeCode;
    private String poiTypeName;
    private String localImagePath;
    private String labelText;
    private Boolean isEnabled;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}