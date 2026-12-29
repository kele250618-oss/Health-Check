package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record PasswordResetRequestDto(
        @NotBlank(message = "请输入账号、邮箱或手机号")
        @Size(max = 120, message = "账号信息过长")
        String identifier,
        @NotBlank(message = "请选择找回方式")
        @Pattern(regexp = "EMAIL|SMS", message = "找回方式仅支持 EMAIL 或 SMS")
        String channel) {
}