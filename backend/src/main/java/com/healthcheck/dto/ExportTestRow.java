package com.healthcheck.dto;

import java.math.BigDecimal;

/** 导出行：已发布且 is_current 的成绩记录 + 学生资料。 */
public record ExportTestRow(
        Long testId,
        Long studentId,
        String groupCode,
        Integer revision,
        String attemptType,
        BigDecimal total,
        String grade,
        String login,
        String studentName,
        String sex,
        String studentGrade) {
}
