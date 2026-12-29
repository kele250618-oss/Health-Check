package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class AuthVerificationCode {
    private Long id;
    private Long userId;
    private String purpose;
    private String channel;
    private String target;
    private String codeHash;
    private LocalDateTime expiresAt;
    private LocalDateTime usedAt;
    private Integer attempts;
    private LocalDateTime createdAt;
}