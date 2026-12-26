package com.healthcheck.service.scoring;

import java.math.BigDecimal;
import java.util.List;

public record ScoringOutcome(
        BigDecimal total,
        BigDecimal rawTotal,
        BigDecimal bonusPoints,
        BigDecimal capApplied,
        String grade,
        List<ScoredItem> items) {

    public record ScoredItem(
            String itemCode,
            BigDecimal value,
            String unit,
            Long ruleId,
            BigDecimal points,
            BigDecimal weight,
            BigDecimal contribution,
            boolean derived,
            List<DerivedComponent> components) {
    }

    public record DerivedComponent(String itemCode, BigDecimal factor) {
    }
}
