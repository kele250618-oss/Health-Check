package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class MealSelection {
    private Long id;
    private Long studentId;
    private LocalDate offerDate;
    private String mealType;
    private String offerIds;
    private LocalDateTime createdAt;
}