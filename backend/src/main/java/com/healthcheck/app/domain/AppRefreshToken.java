package com.healthcheck.app.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** APP-01 一期小程序 Refresh Token 记录（仅保存哈希，不保存明文）。 */
@Data
public class AppRefreshToken {
    private Long id;
    private String principalType;
    private Long principalId;
    private String tokenHash;
    private String clientType;
    private String deviceId;
    private Integer credentialVersion;
    private LocalDateTime expiresAt;
    private LocalDateTime revokedAt;
    private LocalDateTime createdAt;
    private LocalDateTime lastUsedAt;
}
