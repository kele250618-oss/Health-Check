package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.Announcement;
import com.healthcheck.dto.AnnouncementRequest;
import com.healthcheck.dto.AnnouncementView;
import com.healthcheck.mapper.AnnouncementMapper;
import com.healthcheck.mapper.NotificationMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * 管理端 SYSTEM 公告：仅 ADMIN 可新建草稿、编辑、发布、撤回。
 * 发布时向所有启用账号群发一条 SYSTEM 通知；编辑已发布公告同步投递副本，
 * 撤回使用通知软删除，不删除公告记录。
 */
@Service
@RequiredArgsConstructor
public class AnnouncementService {

    public static final String STATUS_DRAFT = "DRAFT";
    public static final String STATUS_PUBLISHED = "PUBLISHED";
    public static final String STATUS_REVOKED = "REVOKED";

    private final AnnouncementMapper announcementMapper;
    private final NotificationMapper notificationMapper;
    private final AccessService accessService;
    private final AuditService auditService;
    private final NotificationStreamService notificationStreamService;

    public List<AnnouncementView> list() {
        requireAdmin();
        return announcementMapper.findAllWithRecipientCount().stream().map(AnnouncementView::from).toList();
    }

    @Transactional
    public AnnouncementView create(AnnouncementRequest request) {
        SecurityUser admin = requireAdmin();
        Validated value = validate(request);
        Announcement announcement = new Announcement();
        announcement.setTitle(value.title());
        announcement.setContent(value.content());
        announcement.setLink(value.link());
        announcement.setStatus(STATUS_DRAFT);
        announcement.setCreatedBy(admin.getId());
        announcementMapper.insert(announcement);
        auditService.log(admin.getId(), "ANNOUNCEMENT_CREATE", "ANNOUNCEMENT", announcement.getId(),
                "创建系统公告《" + value.title() + "》");
        return view(announcement.getId());
    }

    @Transactional
    public AnnouncementView update(Long id, AnnouncementRequest request) {
        SecurityUser admin = requireAdmin();
        Announcement existing = requireAnnouncement(id);
        if (STATUS_REVOKED.equals(existing.getStatus())) {
            throw ApiException.conflict("ANNOUNCEMENT_STATE_CONFLICT", "已撤回的公告不能编辑");
        }
        Validated value = validate(request);
        announcementMapper.updateContent(id, value.title(), value.content(), value.link());
        if (STATUS_PUBLISHED.equals(existing.getStatus())) {
            notificationMapper.updateAnnouncementForAll(id, value.title(), value.content(), value.link());
        }
        auditService.log(admin.getId(), "ANNOUNCEMENT_UPDATE", "ANNOUNCEMENT", id,
                "编辑系统公告《" + value.title() + "》");
        return view(id);
    }

    @Transactional
    public AnnouncementView publish(Long id) {
        SecurityUser admin = requireAdmin();
        Announcement announcement = requireAnnouncement(id);
        if (announcementMapper.publish(id) == 0) {
            throw ApiException.conflict("ANNOUNCEMENT_STATE_CONFLICT", "仅草稿公告可发布");
        }
        int sent = notificationMapper.insertAnnouncementForAll(
                id, announcement.getTitle(), announcement.getContent(), announcement.getLink());
        notificationStreamService.unreadChangedAllAfterCommit();
        auditService.log(admin.getId(), "ANNOUNCEMENT_PUBLISH", "ANNOUNCEMENT", id,
                "发布系统公告《" + announcement.getTitle() + "》，接收账号 " + sent);
        return view(id);
    }

    @Transactional
    public AnnouncementView revoke(Long id) {
        SecurityUser admin = requireAdmin();
        Announcement announcement = requireAnnouncement(id);
        if (announcementMapper.revoke(id) == 0) {
            throw ApiException.conflict("ANNOUNCEMENT_STATE_CONFLICT", "仅已发布公告可撤回");
        }
        notificationMapper.archiveAnnouncementForAll(id);
        notificationStreamService.unreadChangedAllAfterCommit();
        auditService.log(admin.getId(), "ANNOUNCEMENT_REVOKE", "ANNOUNCEMENT", id,
                "撤回系统公告《" + announcement.getTitle() + "》");
        return view(id);
    }

    /** 删除草稿；已发布/已撤回公告不能删除，保留接收记录。 */
    @Transactional
    public void deleteDraft(Long id) {
        SecurityUser admin = requireAdmin();
        Announcement announcement = requireAnnouncement(id);
        if (announcementMapper.deleteDraft(id) == 0) {
            throw ApiException.conflict("ANNOUNCEMENT_STATE_CONFLICT", "仅草稿公告可删除");
        }
        auditService.log(admin.getId(), "ANNOUNCEMENT_DELETE", "ANNOUNCEMENT", id,
                "删除系统公告草稿《" + announcement.getTitle() + "》");
    }

    /** 已撤回公告恢复到已发布：恢复公告级撤回的投递副本，不恢复用户本人归档的副本。 */
    @Transactional
    public AnnouncementView restore(Long id) {
        SecurityUser admin = requireAdmin();
        Announcement announcement = requireAnnouncement(id);
        if (announcementMapper.restore(id) == 0) {
            throw ApiException.conflict("ANNOUNCEMENT_STATE_CONFLICT", "仅已撤回公告可恢复");
        }
        int restored = notificationMapper.restoreAnnouncementForAll(id);
        notificationStreamService.unreadChangedAllAfterCommit();
        auditService.log(admin.getId(), "ANNOUNCEMENT_RESTORE", "ANNOUNCEMENT", id,
                "恢复系统公告《" + announcement.getTitle() + "》，恢复接收副本 " + restored);
        return view(id);
    }

    private SecurityUser requireAdmin() {
        SecurityUser user = accessService.requireUser();
        if (!accessService.isAdmin(user)) {
            throw ApiException.forbidden("FORBIDDEN", "仅系统管理员可管理公告");
        }
        return user;
    }

    private Announcement requireAnnouncement(Long id) {
        Announcement announcement = announcementMapper.findById(id);
        if (announcement == null) {
            throw ApiException.notFound("ANNOUNCEMENT_NOT_FOUND", "公告不存在");
        }
        return announcement;
    }

    private AnnouncementView view(Long id) {
        Announcement current = announcementMapper.findById(id);
        if (current == null) {
            throw ApiException.notFound("ANNOUNCEMENT_NOT_FOUND", "公告不存在");
        }
        return AnnouncementView.from(current);
    }

    private Validated validate(AnnouncementRequest request) {
        String title = request == null || request.title() == null ? "" : request.title().trim();
        String content = request == null || request.content() == null ? "" : request.content().trim();
        String link = request == null || request.link() == null ? null : request.link().trim();
        if (link != null && link.isEmpty()) {
            link = null;
        }
        List<FieldErrorItem> errors = new java.util.ArrayList<>();
        if (title.isEmpty()) {
            errors.add(new FieldErrorItem("title", "请填写公告标题"));
        } else if (title.length() > 120) {
            errors.add(new FieldErrorItem("title", "公告标题不能超过 120 个字符"));
        }
        if (content.isEmpty()) {
            errors.add(new FieldErrorItem("content", "请填写公告内容"));
        } else if (content.length() > 500) {
            errors.add(new FieldErrorItem("content", "公告内容不能超过 500 个字符"));
        }
        if (link != null && link.length() > 200) {
            errors.add(new FieldErrorItem("link", "公告链接不能超过 200 个字符"));
        }
        if (link != null && (!link.startsWith("/") || link.startsWith("//"))) {
            errors.add(new FieldErrorItem("link", "公告链接仅支持以 / 开头的站内路径，且不能以 // 开头"));
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败", errors);
        }
        return new Validated(title, content, link);
    }

    private record Validated(String title, String content, String link) {
    }
}
