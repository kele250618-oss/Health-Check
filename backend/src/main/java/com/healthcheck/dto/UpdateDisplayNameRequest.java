package com.healthcheck.dto;

/**
 * 当前登录用户修改自己的显示名；身份来自当前会话，不接受 userId 参数。
 */
public record UpdateDisplayNameRequest(String displayName) {
}
