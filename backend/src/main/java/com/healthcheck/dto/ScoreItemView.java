package com.healthcheck.dto;

import java.math.BigDecimal;
import java.util.List;

public record ScoreItemView(String itemCode, String itemName, BigDecimal value, String unit,
                            Long ruleId, BigDecimal lower, BigDecimal upper,
                            BigDecimal points, BigDecimal weight, BigDecimal contribution,
                            boolean derived, List<DerivedComponentView> components,
                            String category, String valueType, Integer decimalPlaces, String direction,
                            Boolean allowNonPositive, String sexScope, String stageScope,
                            String standardSource, String description) {

    public record DerivedComponentView(String itemCode, BigDecimal factor) {
    }
}
