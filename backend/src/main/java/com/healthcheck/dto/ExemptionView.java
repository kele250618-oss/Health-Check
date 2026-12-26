package com.healthcheck.dto;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExemptionView {
    private Long id;
    private Long batchId;
    private String batchName;
    private Long studentId;
    private String studentLogin;
    private String studentName;
    private String reason;
    private String status;
    private Long appliedBy;
    private String appliedByName;
    private Long reviewedBy;
    private String reviewedByName;
    private String reviewComment;
    private LocalDateTime createdAt;
    private LocalDateTime reviewedAt;
    private LocalDateTime updatedAt;
}
