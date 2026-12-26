package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.domain.Notification;
import com.healthcheck.dto.MarkAllReadResponse;
import com.healthcheck.dto.NotificationPageResponse;
import com.healthcheck.dto.NotificationView;
import com.healthcheck.dto.UnreadCountResponse;
import com.healthcheck.mapper.NotificationMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * 站内通知服务（EXAM-04 站内部分）。
 * 两条纪律：
 * 1) {@link #notify} 只做加法且吞掉自身异常——通知写失败绝不影响发布/审核等主业务流程；
 * 2) 所有读取/标记接口仅限本人数据（requireUser 后按 user_id 过滤），越权返回 404。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationService {

    /** 允许的通知类型（与 V14 迁移 CHECK 约束一致）。 */
    public static final String TYPE_REPORT_PUBLISHED = "REPORT_PUBLISHED";
    public static final String TYPE_EXEMPTION_REVIEWED = "EXEMPTION_REVIEWED";
    public static final String TYPE_MAKEUP_CREATED = "MAKEUP_CREATED";
    public static final String TYPE_SYSTEM = "SYSTEM";

    private static final int MAX_LIST_LIMIT = 100;

    private final NotificationMapper notificationMapper;
    private final AccessService accessService;

    /**
     * 系统内部写入一条站内通知。非事务方法：由调用方事务携带写入；
     * 任何异常仅记录告警，不向上传播。
     */
    public void notify(Long userId, String type, String title, String content, String link) {
        if (userId == null) {
            return;
        }
        try {
            Notification notification = new Notification();
            notification.setUserId(userId);
            notification.setType(truncate(type, 30));
            notification.setTitle(truncate(title, 120));
            notification.setContent(truncate(content, 500));
            notification.setLink(truncate(link, 200));
            notificationMapper.insert(notification);
        } catch (Exception ex) {
            log.warn("站内通知写入失败（不影响主业务）：userId={}, type={}, reason={}", userId, type, ex.getMessage());
        }
    }

    /** 本人最近通知列表（默认 20，最多 100 条），附带未读数。 */
    public NotificationPageResponse listMine(Integer limit) {
        SecurityUser user = accessService.requireUser();
        int size = limit == null || limit < 1 ? 20 : Math.min(limit, MAX_LIST_LIMIT);
        List<NotificationView> items = notificationMapper.findRecentByUser(user.getId(), size).stream()
                .map(NotificationView::from)
                .toList();
        int unread = notificationMapper.countUnread(user.getId());
        return new NotificationPageResponse(items, unread, items.size());
    }

    public UnreadCountResponse unreadCount() {
        SecurityUser user = accessService.requireUser();
        return new UnreadCountResponse(notificationMapper.countUnread(user.getId()));
    }

    /** 标记单条已读：仅本人；重复标记幂等返回当前状态。 */
    public NotificationView markRead(Long id) {
        SecurityUser user = accessService.requireUser();
        Notification notification = notificationMapper.findById(id);
        if (notification == null || !notification.getUserId().equals(user.getId())) {
            // 不区分“不存在”与“非本人”，避免探测他人通知 id
            throw ApiException.notFound("NOTIFICATION_NOT_FOUND", "通知不存在");
        }
        notificationMapper.markRead(id, user.getId());
        return NotificationView.from(notificationMapper.findById(id));
    }

    public MarkAllReadResponse markAllRead() {
        SecurityUser user = accessService.requireUser();
        return new MarkAllReadResponse(notificationMapper.markAllRead(user.getId()));
    }

    private String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
