package com.healthcheck.growth.domain;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class MealOffer {
    private Long id;
    private Long dishId;
    private LocalDate offerDate;
    private String mealType;
    private String stall;
    private Integer priceCents;
    private String status;
    private LocalDateTime verifiedAt;
    private Long verifiedBy;
    private Integer lockVersion;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    /** 联表字段：菜品属性 */
    private String dishCode;
    private String dishName;
    private String foodGroup;
    private String groupMapping;
    private String ingredients;
    private String allergens;
    private Boolean allergenInfoComplete;
    private String crossContact;
    private Boolean dishEnabled;
    /** 联表字段：菜品每份营养成分（未维护为 null） */
    private Integer servingSizeG;
    private BigDecimal energyKcal;
    private BigDecimal proteinG;
    private BigDecimal fatG;
    private BigDecimal carbG;
    private BigDecimal sodiumMg;
}