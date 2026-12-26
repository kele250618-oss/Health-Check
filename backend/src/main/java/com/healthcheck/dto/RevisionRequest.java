package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RevisionRequest(@NotBlank(message = "更正成绩必须填写原因")
                              @Size(max = 500, message = "更正原因不能超过 500 个字符") String reason) {
}
