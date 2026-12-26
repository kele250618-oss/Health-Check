package com.healthcheck.growth.domain;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class Dish {
    private Long id;
    private String code;
    private String name;
    private String stall;
    private String foodGroup;
    private String groupMapping;
    private String ingredients;
    private String allergens;
    private Boolean allergenInfoComplete;
    private String crossContact;
    private Boolean enabled;
    /** 每份营养成分（未维护为 null，不猜测数值） */
    private Integer servingSizeG;
    private BigDecimal energyKcal;
    private BigDecimal proteinG;
    private BigDecimal fatG;
    private BigDecimal carbG;
    private BigDecimal sodiumMg;
    private Integer lockVersion;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}