package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record ResultInput(@NotBlank(message = "项目编码不能为空") String itemCode,
                          @NotNull(message = "原始值不能为空") BigDecimal value,
                          @NotBlank(message = "单位不能为空") String unit) {
}
