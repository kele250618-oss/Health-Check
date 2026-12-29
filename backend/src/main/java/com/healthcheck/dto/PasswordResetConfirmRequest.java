package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record PasswordResetConfirmRequest(
        @NotBlank(message = "请输入账号、邮箱或手机号")
        @Size(max = 120, message = "账号信息过长")
        String identifier,
        @NotBlank(message = "请选择找回方式")
        @Pattern(regexp = "EMAIL|SMS", message = "找回方式仅支持 EMAIL 或 SMS")
        String channel,
        @NotBlank(message = "请输入验证码")
        @Pattern(regexp = "^\\d{6}$", message = "验证码须为 6 位数字")
        String code,
        @NotBlank(message = "请输入新密码")
        @Size(min = 8, max = 72, message = "密码长度须为 8~72 位")
        String newPassword,
        @NotBlank(message = "请再次输入新密码")
        String confirmPassword) {
}