package com.healthcheck.dto;

import jakarta.validation.constraints.Size;

public record ReviewRequest(Integer expectedVersion, @Size(max = 500, message = "复核意见不能超过 500 个字符") String comment) {
}
