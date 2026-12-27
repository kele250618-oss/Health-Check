package com.healthcheck.controller;

import com.healthcheck.dto.MarkAllReadResponse;
import com.healthcheck.dto.NotificationPageResponse;
import com.healthcheck.dto.NotificationPreferencesRequest;
import com.healthcheck.dto.NotificationPreferencesView;
import com.healthcheck.dto.NotificationView;
import com.healthcheck.dto.UnreadCountResponse;
import com.healthcheck.service.NotificationPreferenceService;
import com.healthcheck.service.NotificationService;
import com.healthcheck.service.NotificationStreamService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * 站内通知中心（EXAM-04 站内部分）：登录用户读写本人通知；外部渠道（短信/微信/邮件）未配置、不启用。
 */
@RestController
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
public class NotificationController {

    private final NotificationService notificationService;
    private final NotificationPreferenceService notificationPreferenceService;
    private final NotificationStreamService notificationStreamService;

    @GetMapping
    public NotificationPageResponse list(
            @RequestParam(required = false) Integer limit,
            @RequestParam(required = false) Integer page,
            @RequestParam(required = false) Integer size,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) Boolean unreadOnly,
            @RequestParam(required = false) Boolean archivedOnly) {
        return notificationService.listMine(limit, page, size, type, unreadOnly, archivedOnly);
    }

    @GetMapping("/unread-count")
    public UnreadCountResponse unreadCount() {
        return notificationService.unreadCount();
    }

    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream() {
        return notificationStreamService.subscribe();
    }

    @GetMapping("/preferences")
    public NotificationPreferencesView preferences() {
        return notificationPreferenceService.get();
    }

    @PutMapping("/preferences")
    public NotificationPreferencesView updatePreferences(@RequestBody NotificationPreferencesRequest request) {
        return notificationPreferenceService.update(request);
    }

    @PostMapping("/{id}/read")
    public NotificationView markRead(@PathVariable Long id) {
        return notificationService.markRead(id);
    }

    @PostMapping("/{id}/unread")
    public NotificationView markUnread(@PathVariable Long id) {
        return notificationService.markUnread(id);
    }

    @PostMapping("/read-all")
    public MarkAllReadResponse markAllRead() {
        return notificationService.markAllRead();
    }

    @PostMapping("/{id}/restore")
    public NotificationView restore(@PathVariable Long id) {
        return notificationService.restore(id);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        notificationService.delete(id);
        return ResponseEntity.noContent().build();
    }
}
