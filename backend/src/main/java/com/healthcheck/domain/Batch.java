package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class Batch {
    private Long id;
    private Long classId;
    private String name;
    private String term;
    private Long ruleSetId;
    private String mode;
    private String status;
    private Long createdBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private LocalDateTime closedAt;
}
