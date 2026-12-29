package com.healthcheck.app.dto;

public final class AppAuthDtos {

    private AppAuthDtos() {
    }

    public record AppLoginRequest(String login, String password, String clientType, String deviceId) {
    }

    public record AppRefreshRequest(String refreshToken) {
    }

    public record AppLogoutRequest(String refreshToken) {
    }

    public record AppPasswordRequest(String currentPassword, String newPassword, String confirmPassword) {
    }

    public record AppUserView(Long id, String login, String displayName, String role, String principalType,
                              boolean mustChangePassword) {
    }

    public record AppTokenResponse(String accessToken, String refreshToken, int expiresIn, AppUserView user) {
    }

    public record AppMeResponse(Long id, String login, String displayName, String role, String principalType,
                                boolean mustChangePassword, boolean growthEnabled) {
    }
}
