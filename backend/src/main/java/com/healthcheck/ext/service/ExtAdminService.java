package com.healthcheck.ext.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.ext.domain.ExtAiAuditLog;
import com.healthcheck.ext.domain.ExtLlmProviderCfg;
import com.healthcheck.ext.domain.ExtLlmSwitchLog;
import com.healthcheck.ext.domain.ExtVenuePlaceholderCfg;
import com.healthcheck.ext.llm.ILLMProvider.ProviderHealth;
import com.healthcheck.ext.mapper.ExtAiAuditLogMapper;
import com.healthcheck.ext.mapper.ExtLlmProviderCfgMapper;
import com.healthcheck.ext.mapper.ExtLlmSwitchLogMapper;
import com.healthcheck.ext.mapper.ExtVenuePlaceholderCfgMapper;
import com.healthcheck.security.SecurityUser;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 管理端模型接入配置、连通性探测、默认模型与手动/热切换管理。
 */
@Service
public class ExtAdminService {

    private static final Pattern CODE_PATTERN = Pattern.compile("[a-z0-9][a-z0-9_-]{1,31}");
    private static final Set<String> BIZ_TYPES = Set.of("REPORT_EXPLAIN", "PRESCRIPTION", "NUTRITION", "QUALITY_EVAL");

    private final ExtLlmProviderCfgMapper cfgMapper;
    private final ExtLlmSwitchLogMapper switchLogMapper;
    private final ExtAiAuditLogMapper auditLogMapper;
    private final ExtVenuePlaceholderCfgMapper placeholderMapper;
    private final ExtLlmRouterService router;
    private final ExtCryptoService cryptoService;
    private final ExtAccessService accessService;
    private final AppProperties appProperties;

    public ExtAdminService(ExtLlmProviderCfgMapper cfgMapper, ExtLlmSwitchLogMapper switchLogMapper,
                           ExtAiAuditLogMapper auditLogMapper, ExtVenuePlaceholderCfgMapper placeholderMapper,
                           ExtLlmRouterService router, ExtCryptoService cryptoService,
                           ExtAccessService accessService, AppProperties appProperties) {
        this.cfgMapper = cfgMapper;
        this.switchLogMapper = switchLogMapper;
        this.auditLogMapper = auditLogMapper;
        this.placeholderMapper = placeholderMapper;
        this.router = router;
        this.cryptoService = cryptoService;
        this.accessService = accessService;
        this.appProperties = appProperties;
    }

    public record ProviderRequest(String providerCode, String providerName, String baseUrl, String modelName,
                                  String apiKey, Integer priority, Integer timeoutMs, Integer maxRetries,
                                  Integer cbErrorThreshold, Integer cbWindowSeconds, Integer cbCooldownSeconds,
                                  Boolean isEnabled) {
    }

    public record ProviderView(Long id, String providerCode, String providerName, String baseUrl, String modelName,
                               String apiKeyMasked, int priority, int timeoutMs, int maxRetries, int cbErrorThreshold,
                               int cbWindowSeconds, int cbCooldownSeconds, boolean isDefault, boolean isEnabled,
                               String healthStatus, LocalDateTime lastCheckTime, String lastCheckMessage,
                               boolean hotSwappedFrom, LocalDateTime createdAt, LocalDateTime updatedAt) {
    }

    public record ProbeView(boolean healthy, String healthStatus, String message, long latencyMs,
                            String actualModelVersion, ProviderView provider, boolean recovered) {
    }

    public record SwitchRequest(String scopeType, String scopeValue, Long providerId) {
    }

    public record SwitchView(boolean switched, String message, List<ExtLlmRouterService.RouteSnapshot> routes) {
    }

    public record ClearRouteRequest(String scopeType, String scopeValue) {
    }

    public record ConsoleState(List<ProviderView> providers, List<ExtLlmRouterService.RouteSnapshot> routes,
                               String activeSummary, List<ExtLlmSwitchLog> switchLogs,
                               List<ExtAiAuditLog> auditLogs, List<ExtVenuePlaceholderCfg> placeholders,
                               boolean amapConfigured) {
    }

    public List<ProviderView> listProviders() {
        return cfgMapper.findAll().stream().map(this::toView).toList();
    }

    public ConsoleState consoleState(int limit) {
        int safe = Math.max(1, Math.min(200, limit));
        return new ConsoleState(listProviders(), router.listRoutes(), router.currentRouteSummary(),
                switchLogMapper.findRecent(safe), auditLogMapper.findRecent(safe), placeholderMapper.findAll(),
                !isBlank(appProperties.getExtV2().getAmap().getApiKey()));
    }

    @Transactional
    public ProviderView createProvider(ProviderRequest request, SecurityUser actor) {
        Validated v = validate(request, true, null);
        ExtLlmProviderCfg cfg = new ExtLlmProviderCfg();
        cfg.setProviderCode(v.providerCode);
        cfg.setProviderName(v.providerName);
        cfg.setBaseUrl(v.baseUrl);
        cfg.setModelName(v.modelName);
        cfg.setApiKeyCipher(cryptoService.encrypt(v.apiKey));
        cfg.setPriority(v.priority);
        cfg.setTimeoutMs(v.timeoutMs);
        cfg.setMaxRetries(v.maxRetries);
        cfg.setCbErrorThreshold(v.cbErrorThreshold);
        cfg.setCbWindowSeconds(v.cbWindowSeconds);
        cfg.setCbCooldownSeconds(v.cbCooldownSeconds);
        cfg.setIsDefault(false);
        cfg.setIsEnabled(v.isEnabled);
        cfg.setHealthStatus("UNKNOWN");
        cfg.setCreatedBy(actor.getId());
        cfg.setUpdatedBy(actor.getId());
        cfgMapper.insert(cfg);
        return toView(cfgMapper.findById(cfg.getId()));
    }

    @Transactional
    public ProviderView updateProvider(Long id, ProviderRequest request, SecurityUser actor) {
        ExtLlmProviderCfg existing = requireProvider(id);
        Validated v = validate(request, false, id);
        boolean connectionChanged = !existing.getBaseUrl().equals(v.baseUrl)
                || !existing.getModelName().equals(v.modelName)
                || (v.apiKey != null && !v.apiKey.isBlank());
        if (!existing.getProviderCode().equals(v.providerCode)) {
            throw ApiException.unprocessable("PROVIDER_CODE_IMMUTABLE", "渠道编码创建后不可修改，请新建渠道");
        }
        ExtLlmProviderCfg cfg = new ExtLlmProviderCfg();
        cfg.setId(id);
        cfg.setProviderCode(existing.getProviderCode());
        cfg.setProviderName(v.providerName);
        cfg.setBaseUrl(v.baseUrl);
        cfg.setModelName(v.modelName);
        if (connectionChanged) {
            cfg.setApiKeyCipher(v.apiKey == null || v.apiKey.isBlank() ? existing.getApiKeyCipher() : cryptoService.encrypt(v.apiKey));
            cfg.setHealthStatus("UNKNOWN");
            cfg.setLastCheckTime(null);
            cfg.setLastCheckMessage("配置已变更，需重新探测连通性");
        } else {
            cfg.setApiKeyCipher(existing.getApiKeyCipher());
            cfg.setHealthStatus(existing.getHealthStatus());
            cfg.setLastCheckTime(existing.getLastCheckTime());
            cfg.setLastCheckMessage(existing.getLastCheckMessage());
        }
        cfg.setPriority(v.priority);
        cfg.setTimeoutMs(v.timeoutMs);
        cfg.setMaxRetries(v.maxRetries);
        cfg.setCbErrorThreshold(v.cbErrorThreshold);
        cfg.setCbWindowSeconds(v.cbWindowSeconds);
        cfg.setCbCooldownSeconds(v.cbCooldownSeconds);
        cfg.setIsEnabled(v.isEnabled);
        cfg.setUpdatedBy(actor.getId());
        cfgMapper.update(cfg);
        if (Boolean.TRUE.equals(existing.getIsDefault()) && (connectionChanged || !v.isEnabled)) {
            cfgMapper.setDefault(id, 0, actor.getId());
            router.detachGlobalRouteIfPointsTo(id);
        }
        return toView(cfgMapper.findById(id));
    }

    @Transactional
    public ProbeView probeProvider(Long id, SecurityUser actor) {
        return doProbe(requireProvider(id), actor);
    }

    @Transactional
    public ProviderView setDefaultProvider(Long id, SecurityUser actor) {
        ExtLlmProviderCfg cfg = requireProvider(id);
        if (!Boolean.TRUE.equals(cfg.getIsEnabled())) {
            throw ApiException.unprocessable("PROVIDER_DISABLED", "请先启用该模型渠道");
        }
        ProbeView probe = doProbe(cfg, actor);
        if (!probe.healthy()) {
            throw ApiException.unprocessable("PROVIDER_UNHEALTHY", "连通性校验未通过，不能设为默认生效：" + probe.message());
        }
        ExtLlmProviderCfg fresh = requireProvider(id);
        cfgMapper.clearDefaultExcept(id);
        cfgMapper.setDefault(id, 1, actor.getId());
        router.setManualRoute("GLOBAL", null, fresh, actor.getId(), actorDisplay(actor),
                "手动设为默认模型并切换全局生效");
        return toView(cfgMapper.findById(id));
    }

    @Transactional
    public SwitchView manualSwitch(SwitchRequest request, SecurityUser actor) {
        if (request == null || request.providerId() == null) {
            throw ApiException.unprocessable("INVALID_SWITCH", "请选择目标模型渠道");
        }
        String scopeType;
        try {
            scopeType = ExtLlmRouterService.normalizeScope(request.scopeType());
        } catch (IllegalArgumentException ex) {
            throw ApiException.unprocessable("INVALID_SCOPE", ex.getMessage());
        }
        String scopeValue = normalizeScopeValue(scopeType, request.scopeValue());
        ExtLlmProviderCfg cfg = requireProvider(request.providerId());
        if (!Boolean.TRUE.equals(cfg.getIsEnabled())) {
            throw ApiException.unprocessable("PROVIDER_DISABLED", "目标模型渠道未启用");
        }
        if ("GLOBAL".equals(scopeType)) {
            if (!"HEALTHY".equals(cfg.getHealthStatus())) {
                ProbeView probe = doProbe(cfg, actor);
                if (!probe.healthy()) {
                    throw ApiException.unprocessable("PROVIDER_UNHEALTHY", "连通性校验未通过，不能设为默认生效：" + probe.message());
                }
            }
            ExtLlmProviderCfg fresh = requireProvider(cfg.getId());
            cfgMapper.clearDefaultExcept(cfg.getId());
            cfgMapper.setDefault(cfg.getId(), 1, actor.getId());
            router.setManualRoute("GLOBAL", null, fresh, actor.getId(), actorDisplay(actor), "手动切换全局默认模型");
            return new SwitchView(true, "已手动切换全局默认模型为 " + cfg.getProviderCode() + "/" + cfg.getModelName(),
                    router.listRoutes());
        }
        if ("UNHEALTHY".equals(cfg.getHealthStatus())) {
            throw ApiException.unprocessable("PROVIDER_UNHEALTHY", "目标渠道最近一次探测不健康，请先重新探测或改选其它渠道");
        }
        router.setManualRoute(scopeType, scopeValue, cfg, actor.getId(), actorDisplay(actor),
                "手动切换 " + scopeType + (scopeValue == null ? "" : ":" + scopeValue) + " 路由");
        return new SwitchView(true, "已手动切换 " + scopeType + (scopeValue == null ? "" : ":" + scopeValue)
                + " 路由为 " + cfg.getProviderCode() + "/" + cfg.getModelName(), router.listRoutes());
    }

    public void clearScopedRoute(ClearRouteRequest request) {
        String scopeType;
        try {
            scopeType = ExtLlmRouterService.normalizeScope(request == null ? null : request.scopeType());
        } catch (IllegalArgumentException ex) {
            throw ApiException.unprocessable("INVALID_SCOPE", ex.getMessage());
        }
        if ("GLOBAL".equals(scopeType)) {
            throw ApiException.unprocessable("INVALID_SCOPE", "GLOBAL 路由不能清空，请切换到目标渠道");
        }
        String scopeValue = normalizeScopeValue(scopeType, request == null ? null : request.scopeValue());
        router.clearRoute(scopeType, scopeValue);
    }

    private ProbeView doProbe(ExtLlmProviderCfg cfg, SecurityUser actor) {
        ProviderHealth health = router.probe(cfg);
        String status = health.healthy() ? "HEALTHY" : "UNHEALTHY";
        String message = health.message() == null ? "" : (health.message().length() > 500 ? health.message().substring(0, 500) : health.message());
        boolean wasDefault = Boolean.TRUE.equals(cfg.getIsDefault());
        cfgMapper.updateHealth(cfg.getId(), status, message, LocalDateTime.now(), !health.healthy() && wasDefault ? 1 : 0);
        boolean recovered = false;
        if (!health.healthy()) {
            router.detachGlobalRouteIfPointsTo(cfg.getId());
        } else {
            ExtLlmProviderCfg fresh = cfgMapper.findById(cfg.getId());
            recovered = router.recoverIfNeeded(fresh, actor == null ? "SYSTEM" : actor.getLogin());
        }
        return new ProbeView(health.healthy(), status, message, health.latencyMs(), health.actualModelVersion(),
                toView(cfgMapper.findById(cfg.getId())), recovered);
    }

    private ProviderView toView(ExtLlmProviderCfg cfg) {
        return new ProviderView(cfg.getId(), cfg.getProviderCode(), cfg.getProviderName(), cfg.getBaseUrl(),
                cfg.getModelName(), cryptoService.maskCipher(cfg.getApiKeyCipher()), nvl(cfg.getPriority(), 100),
                nvl(cfg.getTimeoutMs(), 15000), nvl(cfg.getMaxRetries(), 2), nvl(cfg.getCbErrorThreshold(), 5),
                nvl(cfg.getCbWindowSeconds(), 60), nvl(cfg.getCbCooldownSeconds(), 60),
                Boolean.TRUE.equals(cfg.getIsDefault()), Boolean.TRUE.equals(cfg.getIsEnabled()),
                cfg.getHealthStatus(), cfg.getLastCheckTime(), cfg.getLastCheckMessage(),
                router.wasHotSwappedFrom(cfg), cfg.getCreatedAt(), cfg.getUpdatedAt());
    }

    private ExtLlmProviderCfg requireProvider(Long id) {
        ExtLlmProviderCfg cfg = cfgMapper.findById(id);
        if (cfg == null) {
            throw ApiException.notFound("PROVIDER_NOT_FOUND", "模型渠道配置不存在");
        }
        return cfg;
    }

    private Validated validate(ProviderRequest request, boolean create, Long existingId) {
        if (request == null) {
            throw ApiException.unprocessable("INVALID_PROVIDER", "请求体不能为空");
        }
        String code = request.providerCode() == null ? "" : request.providerCode().trim().toLowerCase(Locale.ROOT);
        if (!CODE_PATTERN.matcher(code).matches()) {
            throw ApiException.unprocessable("INVALID_PROVIDER", "渠道编码需为 2-32 位小写字母、数字、下划线或连字符");
        }
        String name = trim(request.providerName());
        if (name.isEmpty() || name.length() > 64) {
            throw ApiException.unprocessable("INVALID_PROVIDER", "渠道名称不能为空且不超过 64 字");
        }
        String baseUrl = trim(request.baseUrl());
        while (baseUrl.endsWith("/")) {
            baseUrl = baseUrl.substring(0, baseUrl.length() - 1);
        }
        validateBaseUrl(baseUrl);
        String modelName = trim(request.modelName());
        if (modelName.isEmpty() || modelName.length() > 100) {
            throw ApiException.unprocessable("INVALID_PROVIDER", "模型名称不能为空且不超过 100 字");
        }
        String apiKey = request.apiKey() == null ? "" : request.apiKey().trim();
        if (apiKey.length() > 512) {
            throw ApiException.unprocessable("INVALID_PROVIDER", "API Key 长度超出限制");
        }
        if (create && apiKey.isEmpty()) {
            throw ApiException.unprocessable("API_KEY_REQUIRED", "新建渠道必须填写 API Key");
        }
        int priority = request.priority() == null ? 100 : request.priority();
        int timeoutMs = request.timeoutMs() == null ? 15000 : request.timeoutMs();
        int maxRetries = request.maxRetries() == null ? 2 : request.maxRetries();
        int threshold = request.cbErrorThreshold() == null ? 5 : request.cbErrorThreshold();
        int window = request.cbWindowSeconds() == null ? 60 : request.cbWindowSeconds();
        int cooldown = request.cbCooldownSeconds() == null ? 60 : request.cbCooldownSeconds();
        if (priority < 1 || priority > 999 || timeoutMs < 1000 || timeoutMs > 120000 || maxRetries < 0 || maxRetries > 5
                || threshold < 1 || threshold > 100 || window < 10 || window > 3600 || cooldown < 5 || cooldown > 3600) {
            throw ApiException.unprocessable("INVALID_PROVIDER", "优先级/超时/重试/熔断参数超出允许范围");
        }
        ExtLlmProviderCfg conflict = cfgMapper.findByProviderAndModel(code, modelName);
        if (conflict != null && (existingId == null || !conflict.getId().equals(existingId))) {
            throw ApiException.conflict("PROVIDER_EXISTS", "相同渠道编码与模型名称的配置已存在");
        }
        boolean enabled = request.isEnabled() == null || request.isEnabled();
        return new Validated(code, name, baseUrl, modelName, apiKey, priority, timeoutMs, maxRetries,
                threshold, window, cooldown, enabled);
    }

    private String normalizeScopeValue(String scopeType, String raw) {
        String value = trim(raw);
        if ("GLOBAL".equals(scopeType)) {
            return null;
        }
        if (value.isEmpty()) {
            throw ApiException.unprocessable("INVALID_SCOPE", scopeType + " 路由必须提供 scopeValue");
        }
        if (value.length() > 64) {
            throw ApiException.unprocessable("INVALID_SCOPE", "scopeValue 不能超过 64 字");
        }
        if ("CLASS".equals(scopeType)) {
            try {
                long classId = Long.parseLong(value);
                if (classId <= 0) {
                    throw new NumberFormatException();
                }
                return String.valueOf(classId);
            } catch (NumberFormatException ex) {
                throw ApiException.unprocessable("INVALID_SCOPE", "CLASS 路由的 scopeValue 必须为正整数班级 ID");
            }
        }
        if ("BIZ".equals(scopeType)) {
            String biz = value.toUpperCase(Locale.ROOT);
            if (!BIZ_TYPES.contains(biz)) {
                throw ApiException.unprocessable("INVALID_SCOPE", "BIZ 路由仅支持 REPORT_EXPLAIN/PRESCRIPTION/NUTRITION/QUALITY_EVAL");
            }
            return biz;
        }
        return value;
    }

    private void validateBaseUrl(String baseUrl) {
        try {
            ExtEndpointGuard.validate(baseUrl, appProperties.getExtV2().isAllowPrivateEndpoints());
        } catch (IllegalArgumentException ex) {
            throw ApiException.unprocessable("INVALID_PROVIDER", ex.getMessage());
        }
    }

    private static String actorDisplay(SecurityUser actor) {
        if (actor == null) {
            return "SYSTEM";
        }
        String display = actor.getDisplayName();
        return display == null || display.isBlank() ? actor.getLogin() : display + "(" + actor.getLogin() + ")";
    }

    private static int nvl(Integer value, int fallback) {
        return value == null ? fallback : value;
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private record Validated(String providerCode, String providerName, String baseUrl, String modelName, String apiKey,
                             int priority, int timeoutMs, int maxRetries, int cbErrorThreshold, int cbWindowSeconds,
                             int cbCooldownSeconds, boolean isEnabled) {
    }
}