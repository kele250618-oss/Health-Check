package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;

public record CsvCommitRequest(
        @NotBlank(message = "缺少预检编号 previewId") String previewId,
        @NotBlank(message = "缺少文件摘要 digest") String digest) {
}
