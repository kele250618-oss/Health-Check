package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ExemptionApplyRequest(
        @NotBlank(message = "请填写免测原因") @Size(max = 500, message = "免测原因不能超过 500 个字符") String reason,
        Long studentId) {
}
