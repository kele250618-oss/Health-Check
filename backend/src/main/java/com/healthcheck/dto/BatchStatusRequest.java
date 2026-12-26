package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

public record BatchStatusRequest(
        @NotBlank(message = "状态不能为空")
        @Pattern(regexp = "OPEN|CLOSED", message = "批次状态仅支持 OPEN 或 CLOSED") String status) {
}
