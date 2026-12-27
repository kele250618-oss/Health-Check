package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;

/** 教师/管理员驳回或受理申诉时的处理意见：去首尾空白后 2~500 字由服务层校验。 */
public record ScoreAppealResolveRequest(
        @NotBlank(message = "请填写处理意见") String note) {
}
