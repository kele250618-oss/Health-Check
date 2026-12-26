package com.healthcheck.dto;

/**
 * 班级汇总口径：
 * totalStudents 班级学生总数；exemptCount 免测审核通过人数；expectedCount = totalStudents - exemptCount（应测）；
 * testedCount 已有当前发布版成绩的学生数；pendingMakeupCount = expectedCount - testedCount（待补测/待录入）。
 */
public record BatchStats(int totalStudents, int exemptCount, int pendingExemptionCount, int expectedCount,
                         int testedCount, int pendingMakeupCount, int draftCount, int scoredCount,
                         int reviewedCount, int notStartedCount, int archivedCount) {
}
