package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtAiAuditLog {
    private Long id;
    private Long analysisOutputId;
    private String eventType;
    private String providerCode;
    private String actualModelVersion;
    private String promptVersion;
    private String desensitizedInput;
    private String conflictDetail;
    private Long reviewerId;
    private String reviewerName;
    private String reviewAction;
    private String reviewComment;
    private LocalDateTime createdAt;
}