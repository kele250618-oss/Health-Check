package com.healthcheck.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ExemptionReviewRequest(
        @NotNull(message = "请选择是否批准") Boolean approved,
        @Size(max = 500, message = "审核意见不能超过 500 个字符") String comment) {
}
