package com.healthcheck.dto;

import jakarta.validation.constraints.NotNull;

public record EnabledRequest(@NotNull(message = "enabled 不能为空") Boolean enabled) {
}
