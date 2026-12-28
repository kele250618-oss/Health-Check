package com.healthcheck.dto;

public record CurrentUserResponse(Long id, String login, String displayName, String role,
                                  boolean mustChangePassword) {
}
