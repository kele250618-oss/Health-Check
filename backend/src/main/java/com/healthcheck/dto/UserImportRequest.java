package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;

/** 批量导入请求体：整个 CSV 文本（前端读取文件或粘贴内容）。 */
public record UserImportRequest(@NotBlank(message = "请提供要导入的 CSV 内容") String content) {
}
