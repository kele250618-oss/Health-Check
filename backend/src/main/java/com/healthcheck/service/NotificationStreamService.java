package com.healthcheck.service;

import com.healthcheck.mapper.NotificationMapper;
import com.healthcheck.security.SecurityUser;
import jakarta.annotation.PreDestroy;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 站内通知 SSE 流：只推送未读数字，作为 60s 轮询的实时增量；客户端仍保留轮询降级。
 * 多标签页/多设备按 (userId, SseEmitter) 独立维护，不缓存消息内容。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationStreamService {

    private static final long STREAM_TIMEOUT_MS = 30 * 60 * 1000L;

    private final NotificationMapper notificationMapper;
    private final AccessService accessService;
    private final Map<Long, Set<SseEmitter>> emitters = new ConcurrentHashMap<>();

    public SseEmitter subscribe() {
        SecurityUser user = accessService.requireUser();
        Long userId = user.getId();
        SseEmitter emitter = new SseEmitter(STREAM_TIMEOUT_MS);
        emitters.computeIfAbsent(userId, key -> ConcurrentHashMap.newKeySet()).add(emitter);
        Runnable cleanup = () -> remove(userId, emitter);
        emitter.onCompletion(cleanup);
        emitter.onTimeout(() -> {
            cleanup.run();
            emitter.complete();
        });
        emitter.onError(ex -> cleanup.run());
        sendUnread(emitter, userId);
        return emitter;
    }

    /** 当前用户未读数变化后推送；位于事务内时延迟到提交后，避免推送提交前旧值。 */
    public void unreadChangedAfterCommit(Long userId) {
        if (userId == null) {
            return;
        }
        afterCommit(() -> unreadChanged(userId));
    }

    /** 公告群发/撤回/恢复等影响多个用户时使用。 */
    public void unreadChangedAllAfterCommit() {
        afterCommit(this::unreadChangedAll);
    }

    private void afterCommit(Runnable action) {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    action.run();
                }
            });
        } else {
            action.run();
        }
    }

    private void unreadChanged(Long userId) {
        Set<SseEmitter> userEmitters = emitters.get(userId);
        if (userEmitters == null || userEmitters.isEmpty()) {
            return;
        }
        for (SseEmitter emitter : new HashSet<>(userEmitters)) {
            sendUnread(emitter, userId);
        }
    }

    private void unreadChangedAll() {
        for (Long userId : new HashSet<>(emitters.keySet())) {
            unreadChanged(userId);
        }
    }

    private void sendUnread(SseEmitter emitter, Long userId) {
        try {
            emitter.send(SseEmitter.event().name("unread")
                    .data(Map.of("unreadCount", notificationMapper.countUnread(userId))));
        } catch (Exception ex) {
            remove(userId, emitter);
            try {
                emitter.complete();
            } catch (Exception ignored) {
                // 客户端已断开
            }
            log.debug("通知 SSE 推送失败并移除连接：userId={}, reason={}", userId, ex.getMessage());
        }
    }

    private void remove(Long userId, SseEmitter emitter) {
        Set<SseEmitter> userEmitters = emitters.get(userId);
        if (userEmitters == null) {
            return;
        }
        userEmitters.remove(emitter);
        if (userEmitters.isEmpty()) {
            emitters.remove(userId, userEmitters);
        }
    }

    @PreDestroy
    void shutdown() {
        for (Set<SseEmitter> userEmitters : emitters.values()) {
            for (SseEmitter emitter : userEmitters) {
                try {
                    emitter.complete();
                } catch (Exception ignored) {
                    // 关闭阶段忽略
                }
            }
        }
        emitters.clear();
    }
}
