package com.healthcheck.dto;

import java.math.BigDecimal;

public record RuleSample(String groupCode, String itemCode, BigDecimal value, BigDecimal expectedPoints,
                         boolean passed, String note) {
}
