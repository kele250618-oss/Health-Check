package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record BatchCreateRequest(
        @NotBlank(message = "请输入批次名称") @Size(max = 100, message = "批次名称不能超过 100 个字符") String name,
        @NotBlank(message = "请输入学期") @Size(max = 40, message = "学期不能超过 40 个字符") String term,
        @NotNull(message = "请选择评分规则版本") Long ruleSetId) {
}
