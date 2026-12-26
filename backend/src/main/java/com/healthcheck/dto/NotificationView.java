package com.healthcheck.dto;

import java.time.LocalDateTime;

/** 站内通知视图：只暴露本人可见字段。 */
public record NotificationView(
        Long id,
        String type,
        String title,
        String content,
        String link,
        boolean read,
        LocalDateTime readAt,
        LocalDateTime createdAt) {

    public static NotificationView from(com.healthcheck.domain.Notification n) {
        return new NotificationView(n.getId(), n.getType(), n.getTitle(), n.getContent(), n.getLink(),
                n.getReadAt() != null, n.getReadAt(), n.getCreatedAt());
    }
}
