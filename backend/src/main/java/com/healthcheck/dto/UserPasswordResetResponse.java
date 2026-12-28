package com.healthcheck.dto;

/**
 * 管理员重置密码的一次性响应：临时密码仅在本响应中返回，不落库明文、不写审计、不可再次查询。
 */
public record UserPasswordResetResponse(Long userId, String login, String displayName,
                                        String temporaryPassword, boolean mustChangePassword) {
}
