package com.healthcheck.dto;

public record AnalyticsBatchRef(Long batchId, Long classId, String className, String batchName, String term,
                                String academicYear, String major, String groupCode) {
}
