package com.healthcheck.dto;

import java.math.BigDecimal;

/** 导出明细行：results 原始值（含 BMI 等派生行）。 */
public record ExportResultRow(Long testId, String itemCode, BigDecimal value, String unit) {
}
