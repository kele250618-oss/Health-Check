package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtTrainingPrescription {
    private Long id;
    private Long testRecordId;
    private Long analysisOutputId;
    private String weaknessTags;
    private String screeningLevel;
    private String fittVpDraft;
    private String referralAdvice;
    private String state;
    private Long reviewerId;
    private String reviewerName;
    private String reviewComment;
    private LocalDateTime reviewedAt;
    private Integer lockVersion;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}