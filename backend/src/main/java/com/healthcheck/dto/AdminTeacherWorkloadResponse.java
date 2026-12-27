package com.healthcheck.dto;

import java.util.List;

/**
 * FR-08 管理员体测组织进度与教师工作量（只读聚合）。
 * 仅返回教师账号聚合计数与授权班级名，不包含任何学生个人明细。
 */
public record AdminTeacherWorkloadResponse(
        String selectedTerm,
        List<String> availableTerms,
        Summary summary,
        List<TeacherWorkload> teachers,
        List<String> notes) {

    public record Summary(
            int teacherCount,
            int batchCount,
            int classCount,
            int expectedCount,
            int testedCount,
            int exemptCount,
            int pendingExemptionCount,
            int pendingMakeupCount,
            AnalyticsResponse.Rate completionRate) {
    }

    public record TeacherWorkload(
            Long teacherId,
            String displayName,
            String login,
            boolean enabled,
            int authorizedClassCount,
            List<String> authorizedClassNames,
            int batchCount,
            int batchClassCount,
            int expectedCount,
            int testedCount,
            int exemptCount,
            int pendingExemptionCount,
            int pendingMakeupCount,
            AnalyticsResponse.Rate completionRate) {
    }
}
