package com.healthcheck.service.scoring;

import com.healthcheck.common.FieldErrorItem;

import java.util.List;

public class ScoringException extends RuntimeException {

    private final String code;
    private final List<FieldErrorItem> fieldErrors;

    public ScoringException(String code, String message, List<FieldErrorItem> fieldErrors) {
        super(message);
        this.code = code;
        this.fieldErrors = fieldErrors == null ? List.of() : List.copyOf(fieldErrors);
    }

    public ScoringException(String code, String message, String field, String fieldMessage) {
        this(code, message, List.of(new FieldErrorItem(field, fieldMessage)));
    }

    public String getCode() {
        return code;
    }

    public List<FieldErrorItem> getFieldErrors() {
        return fieldErrors;
    }
}
