package com.healthcheck.dto;

import java.time.LocalDateTime;

/** 管理端系统公告视图。 */
public record AnnouncementView(
        Long id,
        String title,
        String content,
        String link,
        String status,
        Long createdBy,
        Integer recipientCount,
        LocalDateTime createdAt,
        LocalDateTime updatedAt,
        LocalDateTime publishedAt,
        LocalDateTime revokedAt) {

    public static AnnouncementView from(com.healthcheck.domain.Announcement a) {
        return new AnnouncementView(a.getId(), a.getTitle(), a.getContent(), a.getLink(), a.getStatus(),
                a.getCreatedBy(), a.getRecipientCount() == null ? 0 : a.getRecipientCount(),
                a.getCreatedAt(), a.getUpdatedAt(), a.getPublishedAt(), a.getRevokedAt());
    }
}
