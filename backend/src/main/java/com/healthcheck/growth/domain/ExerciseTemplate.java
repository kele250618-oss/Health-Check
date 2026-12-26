package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExerciseTemplate {
    private Long id;
    private String code;
    private Integer version;
    private String name;
    private String category;
    private String targetItemCode;
    private String targetDimension;
    private String venue;
    private String equipment;
    private String difficulty;
    private String description;
    private String instructions;
    private String warmup;
    private String cooldown;
    private Integer durationMinutes;
    private Integer intensityLow;
    private Integer intensityHigh;
    private Integer recoveryHours;
    private String alternatives;
    private String stopTips;
    private String source;
    private String status;
    private Long createdBy;
    private Long reviewedBy;
    private LocalDateTime reviewedAt;
    private String reviewComment;
    private Integer lockVersion;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}