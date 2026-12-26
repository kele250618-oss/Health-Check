package com.healthcheck.domain;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class TestRecord {
    private Long id;
    private Long batchId;
    private Long studentId;
    private Integer revision;
    private String groupCode;
    private Long ruleSetId;
    private String status;
    private String attemptType;
    private BigDecimal total;
    private BigDecimal bonusPoints;
    private String grade;
    private Boolean isCurrent;
    private Long baseTestId;
    private Integer lockVersion;
    private Long createdBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private LocalDateTime scoredAt;
    private Long reviewedBy;
    private LocalDateTime reviewedAt;
    private String reviewComment;
    private Long publishedBy;
    private LocalDateTime publishedAt;
    private LocalDateTime archivedAt;
}
