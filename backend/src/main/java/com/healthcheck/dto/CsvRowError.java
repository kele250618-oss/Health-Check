package com.healthcheck.dto;

import java.util.List;

public record CsvRowError(int rowNumber, String field, String message, List<Integer> relatedRowNumbers,
                          String studentLogin, String itemCode) {
    public CsvRowError(int rowNumber, String field, String message) {
        this(rowNumber, field, message, List.of(), null, null);
    }
}
