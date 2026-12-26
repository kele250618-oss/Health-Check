package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class PlanAdjustment {
    private Long id;
    private Long planId;
    private Long studentId;
    private Long sessionId;
    private String type;
    private String reasonCode;
    private String triggerType;
    private String status;
    private String fromTemplateCode;
    private String toTemplateCode;
    private String oldSnapshot;
    private String newSnapshot;
    private String note;
    private Long requestedBy;
    private Long reviewedBy;
    private String reviewComment;
    private LocalDateTime createdAt;
    private LocalDateTime reviewedAt;
    private Integer version;
}