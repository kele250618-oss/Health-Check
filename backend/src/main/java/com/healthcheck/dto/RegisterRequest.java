package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
        @NotBlank(message = "请输入账号")
        @Pattern(regexp = "^[A-Za-z0-9_.-]{3,30}$", message = "账号须为 3~30 位字母、数字、点、下划线或连字符")
        String login,
        @NotBlank(message = "请输入密码")
        @Size(min = 8, max = 72, message = "密码长度须为 8~72 位")
        String password,
        @NotBlank(message = "请再次输入密码")
        String confirmPassword,
        @NotBlank(message = "请输入姓名")
        @Size(max = 50, message = "姓名不能超过 50 个字符")
        String displayName,
        @NotBlank(message = "请选择角色")
        @Pattern(regexp = "STUDENT|TEACHER|ACADEMIC_AFFAIRS|GENERAL_USER",
                message = "角色仅支持学生、教师、院系教务或普通用户")
        String role,
        @Size(max = 120, message = "邮箱不能超过 120 个字符")
        @Pattern(regexp = "^$|^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$", message = "邮箱格式不正确")
        String email,
        @Pattern(regexp = "^$|^1[3-9]\\d{9}$", message = "手机号须为 11 位中国大陆手机号")
        String phone,
        @Pattern(regexp = "^(MALE|FEMALE)?$", message = "性别仅支持 MALE（男）或 FEMALE（女）")
        String sex,
        @Pattern(regexp = "^(UG1|UG2|UG3|UG4)?$", message = "年级仅支持 UG1~UG4（大学一至四年级）")
        String grade) {
}