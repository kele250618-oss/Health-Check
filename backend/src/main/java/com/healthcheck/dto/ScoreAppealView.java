package com.healthcheck.dto;

import lombok.Data;

import java.time.LocalDateTime;

/** 学生端/处理结果返回的成绩申诉视图。 */
@Data
public class ScoreAppealView {
    private Long id;
    private Long testId;
    private Long batchId;
    private Long studentId;
    private String studentName;
    private String studentLogin;
    private String reason;
    private String status;
    private String resolutionNote;
    private Long resolvedBy;
    private String resolvedByName;
    private LocalDateTime resolvedAt;
    private Long revisionTestId;
    private Integer revisionTestRevision;
    private String revisionTestStatus;
    private LocalDateTime createdAt;
}
