package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtLlmProviderCfg {
    private Long id;
    private String providerCode;
    private String providerName;
    private String baseUrl;
    private String modelName;
    private String apiKeyCipher;
    private Integer priority;
    private Integer timeoutMs;
    private Integer maxRetries;
    private Integer cbErrorThreshold;
    private Integer cbWindowSeconds;
    private Integer cbCooldownSeconds;
    private Boolean isDefault;
    private Boolean isEnabled;
    private String healthStatus;
    private LocalDateTime lastCheckTime;
    private String lastCheckMessage;
    private Long createdBy;
    private Long updatedBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}