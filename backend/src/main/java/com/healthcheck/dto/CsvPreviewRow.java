package com.healthcheck.dto;

import java.math.BigDecimal;

public record CsvPreviewRow(int rowNumber, String studentLogin, String studentName, String itemCode,
                            String itemName, BigDecimal value, String unit) {
}
