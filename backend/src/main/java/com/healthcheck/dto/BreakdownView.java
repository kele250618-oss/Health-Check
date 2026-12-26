package com.healthcheck.dto;

import java.math.BigDecimal;

public record BreakdownView(BigDecimal rawTotal, BigDecimal bonusPoints, BigDecimal capApplied,
                            BigDecimal total, String grade, String roundingMode,
                            BigDecimal cap, BigDecimal maxBonus) {
}
