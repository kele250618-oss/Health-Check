package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.domain.Notification;
import com.healthcheck.dto.MarkAllReadResponse;
import com.healthcheck.dto.NotificationPageResponse;
import com.healthcheck.dto.NotificationView;
import com.healthcheck.dto.UnreadCountResponse;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.NotificationMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Set;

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

    /** 允许的通知类型（与通知迁移 CHECK 约束一致，V17 教师事件、V18 成绩申诉、V20 周报待复核）。 */
    public static final String TYPE_REPORT_PUBLISHED = "REPORT_PUBLISHED";
    public static final String TYPE_EXEMPTION_REVIEWED = "EXEMPTION_REVIEWED";
    public static final String TYPE_MAKEUP_CREATED = "MAKEUP_CREATED";
    public static final String TYPE_SYSTEM = "SYSTEM";
    public static final String TYPE_EXEMPTION_SUBMITTED = "EXEMPTION_SUBMITTED";
    public static final String TYPE_GROWTH_ADJUSTMENT_REQUESTED = "GROWTH_ADJUSTMENT_REQUESTED";
    public static final String TYPE_GROWTH_RESUME_REQUESTED = "GROWTH_RESUME_REQUESTED";
    public static final String TYPE_SCORE_APPEAL_SUBMITTED = "SCORE_APPEAL_SUBMITTED";
    public static final String TYPE_SCORE_APPEAL_ACCEPTED = "SCORE_APPEAL_ACCEPTED";
    public static final String TYPE_SCORE_APPEAL_REJECTED = "SCORE_APPEAL_REJECTED";
    public static final String TYPE_SCORE_APPEAL_CORRECTED = "SCORE_APPEAL_CORRECTED";
    public static final String TYPE_GROWTH_REVIEW_SUBMITTED = "GROWTH_REVIEW_SUBMITTED";
    public static final String TYPE_PRESCRIPTION_APPROVED = "PRESCRIPTION_APPROVED";
    public static final String TYPE_PRESCRIPTION_REJECTED = "PRESCRIPTION_REJECTED";
    public static final String TYPE_PRESCRIPTION_REFERRAL = "PRESCRIPTION_REFERRAL";

    private static final int MAX_LIST_LIMIT = 100;
    private static final int DEFAULT_LIST_LIMIT = 20;
    private static final int DEFAULT_PAGE = 1;
    private static final int DEFAULT_PAGE_SIZE = 10;
    private static final int MAX_PAGE_SIZE = 50;
    private static final Set<String> ALLOWED_TYPES = Set.of(
            TYPE_REPORT_PUBLISHED, TYPE_EXEMPTION_REVIEWED, TYPE_MAKEUP_CREATED, TYPE_SYSTEM,
            TYPE_EXEMPTION_SUBMITTED, TYPE_GROWTH_ADJUSTMENT_REQUESTED, TYPE_GROWTH_RESUME_REQUESTED,
            TYPE_SCORE_APPEAL_SUBMITTED, TYPE_SCORE_APPEAL_ACCEPTED, TYPE_SCORE_APPEAL_REJECTED,
            TYPE_SCORE_APPEAL_CORRECTED, TYPE_GROWTH_REVIEW_SUBMITTED,
            TYPE_PRESCRIPTION_APPROVED, TYPE_PRESCRIPTION_REJECTED, TYPE_PRESCRIPTION_REFERRAL);

    private final NotificationMapper notificationMapper;
    private final AccessService accessService;
    private final ClassMapper classMapper;
    private final NotificationPreferenceService notificationPreferenceService;
    private final NotificationStreamService notificationStreamService;

    /**
     * 系统内部写入一条站内通知。非事务方法：由调用方事务携带写入；
     * 任何异常仅记录告警，不向上传播。
     */
    public void notify(Long userId, String type, String title, String content, String link) {
        if (userId == null) {
            return;
        }
        try {
            if (!notificationPreferenceService.isDeliverable(userId, type)) {
                return;
            }
            Notification notification = new Notification();
            notification.setUserId(userId);
            notification.setType(truncate(type, 30));
            notification.setTitle(truncate(title, 120));
            notification.setContent(truncate(content, 500));
            notification.setLink(truncate(link, 200));
            notificationMapper.insert(notification);
            notificationStreamService.unreadChangedAfterCommit(userId);
        } catch (Exception ex) {
            log.warn("站内通知写入失败（不影响主业务）：userId={}, type={}, reason={}", userId, type, ex.getMessage());
        }
    }

    /**
     * 向班级内所有启用教师投递同一条事件通知；没有班级或教师时静默跳过。
     * 单个教师写入失败不影响其他教师或业务主流程。
     */
    public void notifyClassTeachers(Long classId, String type, String title, String content, String link) {
        if (classId == null) {
            return;
        }
        try {
            for (Long teacherId : classMapper.findEnabledTeacherIds(classId)) {
                notify(teacherId, type, title, content, link);
            }
        } catch (Exception ex) {
            log.warn("班级教师通知写入失败（不影响主业务）：classId={}, type={}, reason={}",
                    classId, type, ex.getMessage());
        }
    }

    /**
     * 本人通知列表。
     * 不传 page/size 时兼容旧 limit 模式；传任一参数即进入服务端分页模式。
     * type/unreadOnly 在两种模式下都生效；unreadCount 始终是全局未读数，不受筛选影响。
     */
    public NotificationPageResponse listMine(Integer limit, Integer page, Integer size,
                                             String type, Boolean unreadOnly, Boolean archivedOnly) {
        SecurityUser user = accessService.requireUser();
        String normalizedType = normalizeType(type);
        boolean onlyUnread = Boolean.TRUE.equals(unreadOnly);
        boolean archived = Boolean.TRUE.equals(archivedOnly);
        int unread = notificationMapper.countUnread(user.getId());

        if (page == null && size == null) {
            int legacySize = limit == null || limit < 1
                    ? DEFAULT_LIST_LIMIT : Math.min(limit, MAX_LIST_LIMIT);
            List<NotificationView> items = (archived
                    ? notificationMapper.findArchivedPageByUser(
                            user.getId(), normalizedType, 0L, legacySize)
                    : notificationMapper.findPageByUser(
                            user.getId(), normalizedType, onlyUnread, 0L, legacySize)).stream()
                    .map(NotificationView::from)
                    .toList();
            return new NotificationPageResponse(items, unread, items.size(), 1, legacySize);
        }

        int actualPage = page == null || page < 1 ? DEFAULT_PAGE : page;
        int actualSize = size == null ? DEFAULT_PAGE_SIZE : Math.max(1, Math.min(size, MAX_PAGE_SIZE));
        int total = archived
                ? notificationMapper.countArchivedByUser(user.getId(), normalizedType)
                : notificationMapper.countByUser(user.getId(), normalizedType, onlyUnread);
        long offset = (long) (actualPage - 1) * actualSize;
        List<NotificationView> items = offset >= total
                ? List.of()
                : (archived
                        ? notificationMapper.findArchivedPageByUser(
                                user.getId(), normalizedType, offset, actualSize)
                        : notificationMapper.findPageByUser(
                                user.getId(), normalizedType, onlyUnread, offset, actualSize)).stream()
                .map(NotificationView::from)
                .toList();
        return new NotificationPageResponse(items, unread, total, actualPage, actualSize);
    }

    /** 兼容旧调用方的 limit 重载；Controller 现已显式传入分页与筛选参数。 */
    public NotificationPageResponse listMine(Integer limit, Integer page, Integer size,
                                             String type, Boolean unreadOnly) {
        return listMine(limit, page, size, type, unreadOnly, null);
    }

    /** 兼容更旧调用方的 limit 重载。 */
    public NotificationPageResponse listMine(Integer limit) {
        return listMine(limit, null, null, null, null, null);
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
        notificationStreamService.unreadChangedAfterCommit(user.getId());
        return NotificationView.from(notificationMapper.findById(id));
    }

    /** 标记单条未读：仅本人；已读→未读，已未读时重复调用幂等返回当前状态。 */
    public NotificationView markUnread(Long id) {
        SecurityUser user = accessService.requireUser();
        Notification notification = notificationMapper.findById(id);
        if (notification == null || !notification.getUserId().equals(user.getId())) {
            throw ApiException.notFound("NOTIFICATION_NOT_FOUND", "通知不存在");
        }
        notificationMapper.markUnread(id, user.getId());
        Notification updated = notificationMapper.findById(id);
        if (updated == null) {
            throw ApiException.notFound("NOTIFICATION_NOT_FOUND", "通知不存在");
        }
        notificationStreamService.unreadChangedAfterCommit(user.getId());
        return NotificationView.from(updated);
    }

    public MarkAllReadResponse markAllRead() {
        SecurityUser user = accessService.requireUser();
        int marked = notificationMapper.markAllRead(user.getId());
        notificationStreamService.unreadChangedAfterCommit(user.getId());
        return new MarkAllReadResponse(marked);
    }

    /** 删除本人单条通知：软删除（仅从本人通知中心隐藏），不扩大管理员代删能力。 */
    public void delete(Long id) {
        SecurityUser user = accessService.requireUser();
        if (notificationMapper.softDelete(id, user.getId()) == 0) {
            throw ApiException.notFound("NOTIFICATION_NOT_FOUND", "通知不存在");
        }
        notificationStreamService.unreadChangedAfterCommit(user.getId());
    }

    /** 恢复本人归档的通知；公告撤回产生的副本不在本人恢复范围，仍统一返回 404。 */
    public NotificationView restore(Long id) {
        SecurityUser user = accessService.requireUser();
        if (notificationMapper.restore(id, user.getId()) == 0) {
            throw ApiException.notFound("NOTIFICATION_NOT_FOUND", "通知不存在");
        }
        Notification restored = notificationMapper.findById(id);
        if (restored == null) {
            throw ApiException.notFound("NOTIFICATION_NOT_FOUND", "通知不存在");
        }
        notificationStreamService.unreadChangedAfterCommit(user.getId());
        return NotificationView.from(restored);
    }

    private String normalizeType(String type) {
        if (type == null) {
            return null;
        }
        String trimmed = type.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        if (!ALLOWED_TYPES.contains(trimmed)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "INVALID_NOTIFICATION_TYPE", "通知类型不合法");
        }
        return trimmed;
    }

    private String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
