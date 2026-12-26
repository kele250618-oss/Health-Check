package com.healthcheck.dto;

import java.math.BigDecimal;

public record RuleDto(Long id, String groupCode, String itemCode, String itemName, String unit,
                      BigDecimal lower, BigDecimal upper, BigDecimal points, BigDecimal weight) {
}
