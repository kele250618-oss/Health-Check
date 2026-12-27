package com.healthcheck.dto;

import lombok.Data;
import lombok.EqualsAndHashCode;

import java.math.BigDecimal;

/** 教师/管理员批次申诉列表视图：在申诉视图上附加成绩快照。 */
@Data
@EqualsAndHashCode(callSuper = true)
public class ScoreAppealStaffView extends ScoreAppealView {
    private String batchName;
    private BigDecimal total;
    private String grade;
    private String attemptType;
    private Integer testRevision;
}
