package com.healthcheck.app.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;

/**
 * APP-01 一期限流：登录失败次数限制与刷新接口基础防刷（单实例内存计数，重启归零）。
 * 仅用于降低暴力尝试与高频刷新风险，不替代网关/WAF 级防护。
 */
@Component
public class AppLoginGuard {

    private final AppProperties appProperties;
    private final Clock clock;
    private final ConcurrentHashMap<String, Deque<Long>> loginFailures = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Deque<Long>> refreshHits = new ConcurrentHashMap<>();

    public AppLoginGuard(AppProperties appProperties, Clock clock) {
        this.appProperties = appProperties;
        this.clock = clock;
    }

    public void checkLoginAllowed(String login, String clientIp) {
        String key = loginKey(login, clientIp);
        long now = clock.millis();
        long windowMs = Math.max(1, appProperties.getAppAuth().getLoginFailureWindowSeconds()) * 1000L;
        int max = Math.max(1, appProperties.getAppAuth().getLoginMaxFailures());
        Deque<Long> hits = loginFailures.get(key);
        if (hits == null) {
            return;
        }
        synchronized (hits) {
            prune(hits, now - windowMs);
            if (hits.size() >= max) {
                throw ApiException.tooManyRequests("TOO_MANY_ATTEMPTS", "登录尝试过于频繁，请稍后再试");
            }
        }
    }

    public void recordLoginFailure(String login, String clientIp) {
        String key = loginKey(login, clientIp);
        long now = clock.millis();
        Deque<Long> hits = loginFailures.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (hits) {
            hits.addLast(now);
            prune(hits, now - Math.max(1, appProperties.getAppAuth().getLoginFailureWindowSeconds()) * 1000L);
        }
        pruneMap(loginFailures);
    }

    public void resetLoginFailures(String login, String clientIp) {
        loginFailures.remove(loginKey(login, clientIp));
    }

    public void checkRefreshAllowed(String clientIp) {
        long now = clock.millis();
        int max = Math.max(1, appProperties.getAppAuth().getRefreshRateLimitPerMinute());
        String key = "refresh|" + (clientIp == null ? "unknown" : clientIp);
        Deque<Long> hits = refreshHits.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (hits) {
            prune(hits, now - 60_000L);
            if (hits.size() >= max) {
                throw ApiException.tooManyRequests("TOO_MANY_ATTEMPTS", "请求过于频繁，请稍后再试");
            }
            hits.addLast(now);
        }
        pruneMap(refreshHits);
    }

    private String loginKey(String login, String clientIp) {
        return "login|" + (login == null ? "" : login.toLowerCase()) + "|" + (clientIp == null ? "unknown" : clientIp);
    }

    private void prune(Deque<Long> hits, long threshold) {
        while (!hits.isEmpty() && hits.peekFirst() < threshold) {
            hits.pollFirst();
        }
    }

    private void pruneMap(ConcurrentHashMap<String, Deque<Long>> map) {
        if (map.size() <= 2000) {
            return;
        }
        map.entrySet().removeIf(e -> {
            Deque<Long> d = e.getValue();
            synchronized (d) {
                return d.isEmpty();
            }
        });
    }
}
