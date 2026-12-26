package com.healthcheck.dto;

import java.time.LocalDateTime;

public record UserView(Long id, String login, String displayName, String role, String sex, String grade,
                       boolean enabled, LocalDateTime createdAt) {
}