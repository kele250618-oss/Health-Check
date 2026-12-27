package com.healthcheck.dto;

import java.util.List;

/**
 * GET /notifications 返回：当前页通知 + 全局未读数 + 当前筛选总数。
 * 旧 limit 模式仍返回 page=1、size=实际 limit、total=items.size；分页模式返回服务端分页信息。
 */
public record NotificationPageResponse(
        List<NotificationView> items,
        int unreadCount,
        int total,
        int page,
        int size) {
}
