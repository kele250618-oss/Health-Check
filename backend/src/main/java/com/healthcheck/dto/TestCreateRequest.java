package com.healthcheck.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

public record TestCreateRequest(@NotNull(message = "请选择学生") Long studentId,
                                @Pattern(regexp = "REGULAR|MAKEUP", message = "类型仅支持 REGULAR 或 MAKEUP") String attemptType) {
}
