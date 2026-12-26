package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ClassRequest(
        @NotBlank(message = "请输入班级名称") @Size(max = 100, message = "班级名称不能超过 100 个字符") String name,
        @NotBlank(message = "请输入学年") @Size(max = 20, message = "学年不能超过 20 个字符") String academicYear,
        @Size(max = 100, message = "专业名称不能超过 100 个字符") String major,
        @NotBlank(message = "请输入分组编码")
        @Pattern(regexp = "^[A-Za-z0-9_]{2,30}$", message = "分组编码须为 2~30 位字母、数字或下划线")
        String groupCode) {
}
