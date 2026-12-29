package com.healthcheck.dto;

public record RegisterResponse(Long id, String login, String displayName, String role, String message) {
}