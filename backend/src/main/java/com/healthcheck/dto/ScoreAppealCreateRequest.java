package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;

/** 学生提交成绩复核申诉：去首尾空白后 10~500 字由服务层校验。 */
public record ScoreAppealCreateRequest(
        @NotBlank(message = "请填写申诉理由") String reason) {
}
