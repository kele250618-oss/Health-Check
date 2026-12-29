package com.healthcheck.dto;

import java.util.List;

public record PublicAuthConfigResponse(
        boolean registrationEnabled,
        List<String> registrationRoles,
        boolean emailAvailable,
        boolean smsAvailable,
        boolean devLogDelivery,
        int codeTtlMinutes,
        int resendCooldownSeconds) {
}