package com.healthcheck.ext.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ExtHealthScreening {
    private Long id;
    private Long studentId;
    private String questionnaireVersion;
    private Boolean isRegularlyActive;
    private Boolean hasCmrDisease;
    private Boolean hasWarningSymptoms;
    private String desiredIntensity;
    private String answersJson;
    private String screeningLevel;
    private Boolean clearanceRequired;
    private String status;
    private LocalDateTime validUntil;
    private LocalDateTime createdAt;
}