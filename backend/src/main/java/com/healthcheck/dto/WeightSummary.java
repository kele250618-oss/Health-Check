package com.healthcheck.dto;

import java.math.BigDecimal;

public record WeightSummary(String groupCode, String itemCode, BigDecimal weight, boolean derived) {
}
