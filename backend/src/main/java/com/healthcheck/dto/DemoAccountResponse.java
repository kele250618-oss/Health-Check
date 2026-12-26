package com.healthcheck.dto;

public record DemoAccountResponse(String login, String password, String displayName, String role, String note) {
}
