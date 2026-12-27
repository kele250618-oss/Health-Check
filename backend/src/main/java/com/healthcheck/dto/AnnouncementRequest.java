package com.healthcheck.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** 管理端系统公告标题/正文/站内链接。 */
public record AnnouncementRequest(
        @NotBlank(message = "请填写公告标题") @Size(max = 120, message = "公告标题不能超过 120 个字符") String title,
        @NotBlank(message = "请填写公告内容") @Size(max = 500, message = "公告内容不能超过 500 个字符") String content,
        @Size(max = 200, message = "公告链接不能超过 200 个字符") String link) {
}
