package com.healthcheck.report;

public record ReportGenerationOutcome(String status, String modelName, String fallbackReason,
                                      String errorDetail, String contentJson) {
}
