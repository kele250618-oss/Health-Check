package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtLlmAnalysisOutput {
    private Long id;
    private Long testRecordId;
    private String bizType;
    private String providerCode;
    private String actualModelVersion;
    private String promptVersion;
    private Boolean isFallbackSwitch;
    private String desensitizedInput;
    private String outputJson;
    private String status;
    private String disclaimerText;
    private LocalDateTime createdAt;
}