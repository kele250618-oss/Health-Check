package com.healthcheck.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ItemRequest(
        @NotBlank(message = "请输入项目编码")
        @Pattern(regexp = "^[a-z][a-z0-9_]{1,29}$", message = "项目编码须为小写字母开头的 2~30 位小写字母、数字或下划线")
        String code,
        @NotBlank(message = "请输入项目名称") @Size(max = 60, message = "项目名称不能超过 60 个字符") String name,
        @NotBlank(message = "请输入计量单位") @Size(max = 16, message = "单位不能超过 16 个字符") String unit,
        @Size(max = 30, message = "分类不能超过 30 个字符") String category,
        @Size(max = 255, message = "说明不能超过 255 个字符") String description,
        @Pattern(regexp = "^(DECIMAL|INTEGER|DERIVED)$", message = "值类型须为 DECIMAL、INTEGER 或 DERIVED")
        String valueType,
        @Min(value = 0, message = "小数位数不能小于 0")
        @Max(value = 2, message = "小数位数不能超过 2")
        Integer decimalPlaces,
        @Pattern(regexp = "^(HIGHER_BETTER|LOWER_BETTER|TARGET_RANGE|NEUTRAL)$",
                message = "成绩方向须为 HIGHER_BETTER、LOWER_BETTER、TARGET_RANGE 或 NEUTRAL")
        String direction,
        @Pattern(regexp = "^(ALL|MALE|FEMALE)$", message = "适用性别须为 ALL、MALE 或 FEMALE")
        String sexScope,
        @Size(max = 60, message = "适用学段不能超过 60 个字符")
        String stageScope,
        @Size(max = 200, message = "标准来源不能超过 200 个字符")
        String standardSource,
        @Min(value = 0, message = "展示顺序不能小于 0")
        @Max(value = 9999, message = "展示顺序不能超过 9999")
        Integer displayOrder,
        Boolean enabled) {
}
