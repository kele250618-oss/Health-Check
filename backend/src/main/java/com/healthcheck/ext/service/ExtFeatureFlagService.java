package com.healthcheck.ext.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.ext.domain.ExtFeatureFlag;
import com.healthcheck.ext.mapper.ExtFeatureFlagMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * F11 灰度开关：ext_feature_flag 动态读取 + 本地短 TTL 缓存（默认 10s）。
 * 语义：未配置开关默认启用；显式配置 enabled=0 时停用；数据库异常按停用处理（回退纯规则）。
 */
@Service
public class ExtFeatureFlagService {

    private static final Logger log = LoggerFactory.getLogger(ExtFeatureFlagService.class);
    public static final long DEFAULT_CACHE_TTL_MS = 10_000L;
    /** 管理端「小析 AI 助手」总开关；未配置默认启用。 */
    public static final String ASSISTANT_ENABLED_FLAG = "V2_ASSISTANT_ENABLED";
    /** 预留：小析仅规则模式开关（P1，当前未启用）。 */
    public static final String ASSISTANT_CHAT_FLAG = "V2_ASSISTANT_CHAT";

    private static final Map<String, String> BIZ_FLAG_KEYS = Map.of(
            "REPORT_EXPLAIN", "V2_REPORT_AI",
            "QUALITY_EVAL", "V2_QUALITY_EVAL",
            "PRESCRIPTION", "V2_PRESCRIPTION",
            "NUTRITION", "V2_NUTRITION",
            "VENUE", "V2_VENUE");
    private static final Set<String> ALLOWED_SCOPE_TYPES = Set.of("GLOBAL", "CLASS");

    private final ExtFeatureFlagMapper flagMapper;
    private final AppProperties appProperties;
    private final Map<String, CacheEntry> cache = new ConcurrentHashMap<>();

    public ExtFeatureFlagService(ExtFeatureFlagMapper flagMapper, AppProperties appProperties) {
        this.flagMapper = flagMapper;
        this.appProperties = appProperties;
    }

    private record CacheEntry(boolean enabled, long expiresAtNanos) {
    }

    public static String flagKeyForBiz(String bizType) {
        if (bizType == null) {
            return null;
        }
        return BIZ_FLAG_KEYS.get(bizType.trim().toUpperCase(Locale.ROOT));
    }

    /**
     * 读取开关：环境总开关关闭或数据库异常返回 false；数据库显式配置优先于默认启用。
     * 作用域优先级：CLASS（按班级ID） > GLOBAL（*）；SCHOOL 当前无班级映射，保留未启用。
     */
    public boolean isEnabled(String flagKey, Long classId) {
        if (!appProperties.getExtV2().isEnabled()) {
            return false;
        }
        if (flagKey == null || flagKey.isBlank()) {
            return true;
        }
        String key = flagKey.trim().toUpperCase(Locale.ROOT);
        String cacheKey = key + ":" + (classId == null ? "*" : classId);
        long now = System.nanoTime();
        CacheEntry entry = cache.get(cacheKey);
        if (entry != null && now < entry.expiresAtNanos()) {
            return entry.enabled();
        }
        boolean enabled = loadFromDb(key, classId);
        long ttlMs = appProperties.getExtV2().getFlagCacheTtlMs() > 0
                ? appProperties.getExtV2().getFlagCacheTtlMs() : DEFAULT_CACHE_TTL_MS;
        cache.put(cacheKey, new CacheEntry(enabled, now + TimeUnit.MILLISECONDS.toNanos(ttlMs)));
        return enabled;
    }

    private boolean loadFromDb(String flagKey, Long classId) {
        try {
            if (classId != null) {
                ExtFeatureFlag classFlag = flagMapper.findOne(flagKey, "CLASS", String.valueOf(classId));
                if (classFlag != null) {
                    return Boolean.TRUE.equals(classFlag.getEnabled());
                }
            }
            ExtFeatureFlag globalFlag = flagMapper.findOne(flagKey, "GLOBAL", "*");
            if (globalFlag != null) {
                return Boolean.TRUE.equals(globalFlag.getEnabled());
            }
            return true;
        } catch (Exception ex) {
            log.warn("读取灰度开关失败，按关闭处理（回退纯规则）：flag={}, classId={}, error={}",
                    flagKey, classId, ex.getClass().getSimpleName());
            return false;
        }
    }

    public record FlagUpdateRequest(String scopeType, String scopeKey, Boolean enabled, String description) {
    }

    public void invalidateAll() {
        cache.clear();
    }

    public List<ExtFeatureFlag> listAll() {
        return flagMapper.findAll();
    }

    public ExtFeatureFlag setFlag(String flagKey, String scopeType, String scopeKey, Boolean enabled,
                                  String description, Long updatedBy) {
        if (flagKey == null || flagKey.isBlank() || flagKey.length() > 64) {
            throw ApiException.unprocessable("INVALID_FLAG", "开关键不能为空且长度不超过 64");
        }
        String normalizedScope = scopeType == null ? "GLOBAL" : scopeType.trim().toUpperCase(Locale.ROOT);
        if (!ALLOWED_SCOPE_TYPES.contains(normalizedScope)) {
            throw ApiException.unprocessable("INVALID_FLAG_SCOPE", "作用域仅支持 GLOBAL/CLASS");
        }
        String normalizedKey = scopeKey == null || scopeKey.isBlank()
                ? ("GLOBAL".equals(normalizedScope) ? "*" : normalizedScope) : scopeKey.trim();
        if ("GLOBAL".equals(normalizedScope)) {
            normalizedKey = "*";
        }
        if (normalizedKey.length() > 64) {
            throw ApiException.unprocessable("INVALID_FLAG_SCOPE", "作用域键长度不超过 64");
        }
        String desc = description == null ? null : (description.length() > 250 ? description.substring(0, 250) : description);
        ExtFeatureFlag flag = new ExtFeatureFlag();
        flag.setFlagKey(flagKey.trim().toUpperCase(Locale.ROOT));
        flag.setScopeType(normalizedScope);
        flag.setScopeKey(normalizedKey);
        flag.setEnabled(Boolean.TRUE.equals(enabled));
        flag.setDescription(desc);
        flag.setUpdatedBy(updatedBy);
        flagMapper.upsert(flag);
        invalidateAll();
        ExtFeatureFlag saved = flagMapper.findOne(flag.getFlagKey(), flag.getScopeType(), flag.getScopeKey());
        return saved == null ? flag : saved;
    }
}