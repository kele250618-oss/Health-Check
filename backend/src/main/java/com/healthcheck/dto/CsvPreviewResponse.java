package com.healthcheck.dto;

import java.time.LocalDateTime;
import java.util.List;

public record CsvPreviewResponse(String previewId, Long batchId, String filename, String digest, String status,
                                 int totalRows, int validRows, int errorCount, List<CsvRowError> errors,
                                 List<CsvPreviewRow> rows, LocalDateTime expiresAt) {
}
