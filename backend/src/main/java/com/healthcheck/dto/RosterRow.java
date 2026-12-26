package com.healthcheck.dto;

import java.math.BigDecimal;

public record RosterRow(Long studentId, String login, String displayName, String groupCode,
                        Long testId, Integer revision, String status, String attemptType,
                        BigDecimal total, String grade, Boolean isCurrent, Integer lockVersion,
                        String latestReportStatus, String exemptionStatus, String exemptionReason) {
}
