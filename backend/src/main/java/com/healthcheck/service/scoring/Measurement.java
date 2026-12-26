package com.healthcheck.service.scoring;

import java.math.BigDecimal;

public record Measurement(String itemCode, BigDecimal value, String unit) {
}
