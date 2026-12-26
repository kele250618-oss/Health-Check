package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

@Data
public class PlanSession {
    private Long id;
    private Long planId;
    private LocalDate sessionDate;
    private Integer weekDay;
    private String slot;
    private LocalTime startTime;
    private Long templateId;
    private String templateCode;
    private Integer templateVersion;
    private String templateSnapshot;
    private Integer durationMinutes;
    private Integer intensityLow;
    private Integer intensityHigh;
    private String reason;
    private String status;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}