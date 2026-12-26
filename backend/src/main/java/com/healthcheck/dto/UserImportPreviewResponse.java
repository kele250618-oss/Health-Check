package com.healthcheck.dto;

import java.util.List;

/** 预检响应：只校验不写库。 */
public record UserImportPreviewResponse(List<UserImportRowResult> rows, int total, int validCount, int invalidCount) {
}
