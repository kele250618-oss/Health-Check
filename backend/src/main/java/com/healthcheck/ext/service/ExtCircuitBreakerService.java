package com.healthcheck.ext.service;

import com.healthcheck.ext.domain.ExtLlmProviderCfg;
import org.springframework.stereotype.Service;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 滑动窗口熔断器：仅统计超时、429、5xx（及网络异常）；成功即清零。
 * 达到窗口内阈值后开启冷却窗口，冷却结束后进入半开（允许试探）；试探失败重新开启，成功清零。
 */
@Service
public class ExtCircuitBreakerService {

    private final ConcurrentHashMap<Long, Entry> entries = new ConcurrentHashMap<>();

    public record FailureResult(boolean openedNow, int windowCount, long openRemainingMs) {
    }

    public boolean isOpen(Long providerId) {
        Entry entry = entries.get(providerId);
        if (entry == null) {
            return false;
        }
        synchronized (entry) {
            return entry.openUntil > System.currentTimeMillis();
        }
    }

    public FailureResult recordFailure(ExtLlmProviderCfg cfg, String reason) {
        Entry entry = entries.computeIfAbsent(cfg.getId(), k -> new Entry());
        long now = System.currentTimeMillis();
        long windowMs = Math.max(1, cfg.getCbWindowSeconds()) * 1000L;
        int threshold = Math.max(1, cfg.getCbErrorThreshold());
        long cooldownMs = Math.max(1, cfg.getCbCooldownSeconds()) * 1000L;
        synchronized (entry) {
            while (!entry.failures.isEmpty() && now - entry.failures.peekFirst() > windowMs) {
                entry.failures.pollFirst();
            }
            entry.failures.addLast(now);
            boolean wasOpen = entry.openUntil > now;
            boolean openedNow = false;
            if (entry.failures.size() >= threshold) {
                entry.openUntil = now + cooldownMs;
                openedNow = !wasOpen;
            }
            return new FailureResult(openedNow, entry.failures.size(), Math.max(0, entry.openUntil - now));
        }
    }

    public void recordSuccess(Long providerId) {
        Entry entry = entries.get(providerId);
        if (entry == null) {
            return;
        }
        synchronized (entry) {
            entry.failures.clear();
            entry.openUntil = 0;
        }
    }

    public void resetAll() {
        entries.clear();
    }

    private static final class Entry {
        private final Deque<Long> failures = new ArrayDeque<>();
        private long openUntil = 0;
    }
}