package com.healthcheck.dto;

import java.math.BigDecimal;
import java.util.List;

public record RuleValidationResponse(boolean valid,
                                     List<RuleValidationIssue> issues,
                                     List<RuleSample> samples,
                                     List<WeightSummary> weights,
                                     List<String> groups,
                                     List<WeightSum> weightSums) {

    public record WeightSum(String groupCode, BigDecimal totalWeight, boolean valid) {
    }
}
