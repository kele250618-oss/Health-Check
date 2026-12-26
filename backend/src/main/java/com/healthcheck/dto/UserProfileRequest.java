package com.healthcheck.dto;

import jakarta.validation.constraints.Pattern;

/**
 * 管理员维护学生性别与年级（用于按国标“年级 + 性别”分组评分）；字段留空表示清空。
 */
public record UserProfileRequest(
        @Pattern(regexp = "^(MALE|FEMALE)$", message = "性别仅支持 MALE（男）或 FEMALE（女）")
        String sex,
        @Pattern(regexp = "^(UG1|UG2|UG3|UG4)$", message = "年级仅支持 UG1~UG4（大学一至四年级）")
        String grade) {
}