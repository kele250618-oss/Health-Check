package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class SessionLog {
    private Long id;
    private Long sessionId;
    private Long planId;
    private Long studentId;
    private String outcome;
    private Integer actualMinutes;
    private Integer rpe;
    private Boolean discomfort;
    private String reasonCode;
    private Integer version;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}