package com.healthcheck.dto;

public record RuleValidationIssue(String code, String groupCode, String itemCode, String message) {
}
