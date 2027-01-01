package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class PlanPreview {
    private Long id;
    private String previewNo;
    private Long studentId;
    private Long testId;
    private Integer testRevision;
    private LocalDate weekStart;
    private String requestDigest;
    private String requestJson;
    private String resultJson;
    private Long prescriptionId;
    private String prescriptionSnapshot;
    private Boolean feasible;
    private String status;
    private String idempotencyKey;
    private Long planId;
    private LocalDateTime createdAt;
    private LocalDateTime expiresAt;
    private LocalDateTime confirmedAt;
}