package com.healthcheck.growth.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class ProfileDtos {

    private ProfileDtos() {
    }

    public record TestOption(Long testId, Long batchId, String batchName, String term, BigDecimal total,
                             String grade, LocalDateTime publishedAt, Integer revision, String ruleSetCode,
                             Integer ruleSetVersion, boolean demo, String attemptType) {
    }

    public record EvidenceView(String itemCode, String itemName, String unit, String direction, BigDecimal value,
                               BigDecimal points, BigDecimal weight, BigDecimal contribution, Long ruleId,
                               BigDecimal rangeLower, BigDecimal rangeUpper, boolean simulated) {
    }

    public record DimensionView(String code, String label, String definitionNote, String directionNote,
                                Integer configuredItems, int measuredItems, String status, String statusLabel,
                                String note, List<EvidenceView> evidences) {
    }

    public record ChangeView(String itemCode, String itemName, String unit, String direction, BigDecimal baseValue,
                             BigDecimal otherValue, BigDecimal rawDelta, String rawChangeText,
                             BigDecimal basePoints, BigDecimal otherPoints, BigDecimal pointsDelta,
                             String pointsChangeText, String baseBatchName, String otherBatchName) {
    }

    public record ProfileResponse(Long testId, String batchName, String term, Integer revision, String groupCode,
                                  String ruleSetCode, Integer ruleSetVersion, boolean demo, BigDecimal total,
                                  String definitionVersion, String dimensionVersionNote,
                                  List<DimensionView> dimensions, List<DimensionView> bodyDimensions,
                                  List<EvidenceView> strengthItems, List<EvidenceView> focusCandidates,
                                  boolean focusTie, String focusNote, boolean baselineComparable,
                                  String baselineNote, List<ChangeView> changes, List<String> notices) {
    }

    public record SimulationRequest(Long testId, String itemCode, BigDecimal value) {
    }

    public record SimulationResponse(Long testId, String itemCode, String itemName, String unit, String direction,
                                     BigDecimal fromValue, BigDecimal toValue, boolean reachable, String inputRule,
                                     BigDecimal beforePoints, BigDecimal afterPoints, BigDecimal beforeTotal,
                                     BigDecimal afterTotal, BigDecimal totalDelta, String beforeRuleText,
                                     String afterRuleText, String beforeRangeText, String afterRangeText,
                                     BigDecimal weight, BigDecimal beforeContribution, BigDecimal afterContribution,
                                     boolean persisted, String scenarioNote, List<String> notes) {
    }
}