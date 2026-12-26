package com.healthcheck.dto;

import java.math.BigDecimal;
import java.util.List;

public record ComparisonResponse(boolean comparable, String reason, Long baseTestId, Long otherTestId,
                                 BigDecimal baseTotal, BigDecimal otherTotal, BigDecimal totalDelta,
                                 List<ComparisonItem> items, List<String> notes) {

    public record ComparisonItem(String itemCode, String itemName, String unit,
                                 BigDecimal baseValue, BigDecimal otherValue,
                                 BigDecimal basePoints, BigDecimal otherPoints,
                                 BigDecimal baseContribution, BigDecimal otherContribution,
                                 BigDecimal pointsDelta) {
    }
}
