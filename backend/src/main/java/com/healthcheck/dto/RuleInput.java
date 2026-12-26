package com.healthcheck.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record RuleInput(
        @NotBlank(message = "分组编码不能为空") String groupCode,
        @NotBlank(message = "项目编码不能为空") String itemCode,
        @NotBlank(message = "单位不能为空") String unit,
        @NotNull(message = "区间下限不能为空") @DecimalMin(value = "0", message = "区间下限不能小于 0") BigDecimal lower,
        BigDecimal upper,
        @NotNull(message = "分值不能为空") @DecimalMin(value = "0", message = "分值不能小于 0")
        @DecimalMax(value = "100", message = "分值不能大于 100") BigDecimal points,
        @NotNull(message = "权重不能为空") @DecimalMin(value = "0.0001", message = "权重必须大于 0")
        @DecimalMax(value = "1", message = "权重不能大于 1") BigDecimal weight) {
}
