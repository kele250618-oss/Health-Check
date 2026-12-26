package com.healthcheck.dto;

import java.math.BigDecimal;

public record AnalyticsItemStat(String itemCode, String itemName, String unit, int displayOrder,
                                int applicable, int n, BigDecimal averagePoints, int passCount) {
}
