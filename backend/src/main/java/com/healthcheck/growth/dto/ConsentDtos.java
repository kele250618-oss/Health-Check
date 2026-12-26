package com.healthcheck.growth.dto;

import java.time.LocalDateTime;
import java.util.List;

public final class ConsentDtos {

    private ConsentDtos() {
    }

    public record ConsentView(String purpose, String label, String description, String status, String statusLabel,
                              String version, LocalDateTime grantedAt, LocalDateTime withdrawnAt) {
    }

    public record GrowthStatusResponse(boolean enabled, String featureSwitchNote, List<ConsentView> consents,
                                       boolean hasPublishedTest, Long latestTestId, String latestBatchName,
                                       String latestTotal, String eligibilityCode, String eligibilityMessage,
                                       boolean growthModuleVisible) {
    }

    public record ConsentRequest(String version) {
    }
}