package com.healthcheck.dto;

public record CsrfResponse(String token, String headerName, String parameterName) {
}
