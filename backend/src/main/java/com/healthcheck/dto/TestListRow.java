package com.healthcheck.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
public class TestListRow {
    private Long id;
    private Long batchId;
    private Long studentId;
    private String studentLogin;
    private String studentName;
    private Integer revision;
    private String status;
    private String attemptType;
    private BigDecimal total;
    private String grade;
    private Boolean isCurrent;
    private Integer lockVersion;
    private Long baseTestId;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private LocalDateTime scoredAt;
    private LocalDateTime reviewedAt;
    private LocalDateTime publishedAt;
    private LocalDateTime archivedAt;
    private String latestReportStatus;
    private Integer resultCount;
    private BigDecimal bonusPoints;
}
