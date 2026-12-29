package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CreateUserRequest(
        @NotBlank(message = "请输入账号")
        @Pattern(regexp = "^[A-Za-z0-9_.-]{3,30}$", message = "账号须为 3~30 位字母、数字、点、下划线或连字符")
        String login,
        @NotBlank(message = "请输入初始密码")
        @Size(min = 8, max = 72, message = "密码长度须为 8~72 位")
        String password,
        @NotBlank(message = "请输入姓名")
        @Size(max = 50, message = "姓名不能超过 50 个字符")
        String displayName,
        @NotBlank(message = "请选择角色")
        @Pattern(regexp = "STUDENT|TEACHER|ADMIN|GENERAL_USER|ACADEMIC_AFFAIRS",
                message = "角色仅支持 STUDENT、TEACHER、ADMIN、GENERAL_USER、ACADEMIC_AFFAIRS")
        String role,
        @Pattern(regexp = "^(MALE|FEMALE)$", message = "性别仅支持 MALE（男）或 FEMALE（女）")
        String sex,
        @Pattern(regexp = "^(UG1|UG2|UG3|UG4)$", message = "年级仅支持 UG1~UG4（大学一至四年级）")
        String grade) {
}
