package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;

/** 班级名单批量导入请求：整个 CSV 文本，每行为一个登录名（首行表头可识别）。 */
public record ClassMemberImportRequest(@NotBlank(message = "请提供要导入的 CSV 内容") String content) {
}
