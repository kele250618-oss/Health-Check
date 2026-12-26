package com.healthcheck.dto;

import java.util.List;

/** GET /notifications 返回：最近通知 + 未读数，一次请求满足中心页与角标。 */
public record NotificationPageResponse(List<NotificationView> items, int unreadCount, int total) {
}
