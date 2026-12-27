package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** 成绩公示期内的学生申诉；同一成绩版本仅一条，受理后可关联更正修订。 */
@Data
public class ScoreAppeal {
    private Long id;
    private Long testId;
    private Long batchId;
    private Long studentId;
    private String reason;
    private String status;
    private String resolutionNote;
    private Long resolvedBy;
    private LocalDateTime resolvedAt;
    private Long revisionTestId;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
