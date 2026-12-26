package com.healthcheck.dto;

import java.util.List;

public record CsvCommitResponse(String previewId, Long batchId, int createdTests, int updatedTests,
                                int importedRows, List<Long> testIds, boolean replayed) {
}
