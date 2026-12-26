package com.healthcheck.dto;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

public record BatchDetail(Long id, Long classId, String className, String groupCode, String name, String term,
                          Long ruleSetId, String ruleSetCode, String ruleSetName, Integer ruleSetVersion,
                          boolean isDemo, String roundingMode, String mode, String status, String createdByName,
                          LocalDateTime createdAt, LocalDateTime closedAt, Object formalConfig,
                          List<RequiredItem> requiredItems, Map<String, List<RequiredItem>> groupRequiredItems,
                          List<String> derivedCodes, BatchStats stats,
                          List<ExemptionView> exemptions) {

    public record RequiredItem(String code, String name, String unit, String category, String description,
                               boolean allowNonPositive, boolean derived, Integer decimalPlaces, String valueType) {
    }
}