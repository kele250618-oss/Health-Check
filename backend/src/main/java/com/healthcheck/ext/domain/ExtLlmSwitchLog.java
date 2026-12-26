package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtLlmSwitchLog {
    private Long id;
    private String switchType;
    private String scopeType;
    private String scopeValue;
    private String fromProvider;
    private String fromModel;
    private String toProvider;
    private String toModel;
    private String triggerReason;
    private Long operatorId;
    private String operatorName;
    private LocalDateTime createdAt;
}