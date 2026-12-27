package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** 管理端 SYSTEM 公告：草稿、发布后群发、可编辑/撤回。 */
@Data
public class Announcement {
    private Long id;
    private String title;
    private String content;
    private String link;
    private String status;
    private Long createdBy;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
    private LocalDateTime publishedAt;
    private LocalDateTime revokedAt;
    /** 查询附加字段：当前公告关联的通知记录数。 */
    private Integer recipientCount;
}
