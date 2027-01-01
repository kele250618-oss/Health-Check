package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class GrowthPlan {
    private Long id;
    private Long studentId;
    private Long testId;
    private Integer testRevision;
    private Long batchId;
    private LocalDate weekStart;
    private String goalItemCode;
    private String goalItemName;
    private String status;
    private String strategyVersion;
    private String sourceRevision;
    private Long prescriptionId;
    private String prescriptionSnapshot;
    private Integer version;
    private Integer lockVersion;
    private String pauseReason;
    private String pauseNote;
    private String freezeReason;
    private LocalDateTime confirmedAt;
    private LocalDateTime pausedAt;
    private LocalDateTime frozenAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}