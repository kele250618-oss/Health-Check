package com.healthcheck.common;

import java.util.List;

public record ErrorResponse(String code, String message, List<FieldErrorItem> fieldErrors) {

    public static ErrorResponse of(String code, String message) {
        return new ErrorResponse(code, message, List.of());
    }

    public static ErrorResponse of(String code, String message, List<FieldErrorItem> fieldErrors) {
        return new ErrorResponse(code, message, fieldErrors == null ? List.of() : List.copyOf(fieldErrors));
    }
}
