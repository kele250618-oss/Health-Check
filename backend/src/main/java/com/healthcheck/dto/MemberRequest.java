package com.healthcheck.dto;

import jakarta.validation.constraints.NotNull;

public record MemberRequest(@NotNull(message = "userId 不能为空") Long userId) {
}
