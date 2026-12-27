package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 当前登录用户修改自己的登录密码；确认密码不一致、当前密码错误等由服务层统一返回 422。
 */
public record ChangePasswordRequest(
        @NotBlank(message = "请输入当前密码")
        String currentPassword,
        @NotBlank(message = "请输入新密码")
        @Size(min = 8, max = 72, message = "密码长度须为 8~72 位")
        String newPassword,
        @NotBlank(message = "请再次输入新密码")
        String confirmPassword) {
}
