package com.healthcheck.dto;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/** 学生端当前已发布成绩的公示、确认与申诉状态。 */
@Data
public class ScorePublicityView {
    private Long testId;
    private Long batchId;
    private String batchName;
    private String term;
    private Integer revision;
    private String attemptType;
    private BigDecimal total;
    private String grade;
    private LocalDateTime publishedAt;
    private LocalDateTime publicityEndsAt;
    private Boolean inPublicityWindow;
    private Boolean confirmed;
    private LocalDateTime confirmedAt;
    private ScoreAppealView appeal;
    private Boolean canConfirm;
    private Boolean canAppeal;
    private Boolean canWithdraw;
}
