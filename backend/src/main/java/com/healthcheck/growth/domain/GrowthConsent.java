package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class GrowthConsent {
    private Long id;
    private Long studentId;
    private String purpose;
    private String version;
    private String status;
    private LocalDateTime grantedAt;
    private LocalDateTime withdrawnAt;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}