package com.healthcheck.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public record RuleSetRequest(
        @NotBlank(message = "规则编码不能为空")
        @Pattern(regexp = "^[A-Za-z][A-Za-z0-9_]{1,29}$", message = "规则编码须为字母开头的 2~30 位字母、数字或下划线")
        String code,
        @NotBlank(message = "规则名称不能为空") @Size(max = 100, message = "规则名称不能超过 100 个字符") String name,
        @NotBlank(message = "规则来源不能为空") @Size(max = 200, message = "来源不能超过 200 个字符") String source,
        @NotBlank(message = "适用范围不能为空") @Size(max = 200, message = "适用范围不能超过 200 个字符") String scope,
        String roundingMode,
        @NotNull(message = "isDemo 不能为空") Boolean isDemo,
        String formalConfig,
        @Size(max = 500, message = "备注不能超过 500 个字符") String notes,
        @Valid List<RuleInput> rules) {
}
