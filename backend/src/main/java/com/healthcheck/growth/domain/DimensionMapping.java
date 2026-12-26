package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class DimensionMapping {
    private Long id;
    private String itemCode;
    private String itemName;
    private String definitionVersion;
    private String dimensionCode;
    private String direction;
    private String applicableGroup;
    private Boolean enabled;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}