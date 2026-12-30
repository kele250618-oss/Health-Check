package com.healthcheck.ext.service;

import com.healthcheck.config.AppProperties;
import com.healthcheck.ext.domain.ExtLlmProviderCfg;
import com.healthcheck.ext.domain.ExtLlmSwitchLog;
import com.healthcheck.ext.llm.DeepSeekProvider;
import com.healthcheck.ext.llm.GenericOpenAiProvider;
import com.healthcheck.ext.llm.ILLMProvider;
import com.healthcheck.ext.llm.ILLMProvider.ExtProviderTarget;
import com.healthcheck.ext.llm.ILLMProvider.LlmCallRequest;
import com.healthcheck.ext.llm.ILLMProvider.LlmCallResponse;
import com.healthcheck.ext.llm.ILLMProvider.LlmToolCall;
import com.healthcheck.ext.llm.ILLMProvider.LlmToolSpec;
import com.healthcheck.ext.llm.ILLMProvider.ProviderHealth;
import com.healthcheck.ext.llm.LlmProviderException;
import com.healthcheck.ext.mapper.ExtLlmProviderCfgMapper;
import com.healthcheck.ext.mapper.ExtLlmSwitchLogMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * V2.0 模型路由、主备降级与热切换核心。
 * - 统一超时/重试与滑动窗口熔断；
 * - 主模型熔断时自动切换至可用备用模型并写 ext_llm_switch_log（HOT_SWAP）；
 * - 支持 GLOBAL/SCHOOL/CLASS/BIZ 手动路由（内存态，可由切换日志回放恢复）；
 * - 主模型恢复健康后切回并写 RECOVER；
 * - 所有候选不可用或超预算时抛出 ExtModelUnavailableException，由业务层回退纯规则。
 */
@Service
public class ExtLlmRouterService {

    private static final Logger log = LoggerFactory.getLogger(ExtLlmRouterService.class);
    /** 清除范围路由的日志标记：复用既有 MANUAL 日志与表结构，重启回放时识别并停止回退到更早日志。 */
    private static final String CLEAR_REASON_PREFIX = "清除路由：";

    private final AppProperties appProperties;
    private final ExtLlmProviderCfgMapper cfgMapper;
    private final ExtLlmSwitchLogMapper switchLogMapper;
    private final ExtCryptoService cryptoService;
    private final ExtCircuitBreakerService circuitBreaker;
    private final DeepSeekProvider deepSeekProvider;
    private final com.healthcheck.ext.llm.ZhipuProvider zhipuProvider;
    private final GenericOpenAiProvider genericProvider;

    /** key = scopeType:scopeValue（GLOBAL 为 GLOBAL:） -> provider cfg id */
    private final ConcurrentHashMap<String, Long> runtimeRoutes = new ConcurrentHashMap<>();
    private volatile Long hotSwapOriginalGlobalId;
    private volatile boolean routesLoaded = false;

    public ExtLlmRouterService(AppProperties appProperties, ExtLlmProviderCfgMapper cfgMapper,
                               ExtLlmSwitchLogMapper switchLogMapper, ExtCryptoService cryptoService,
                               ExtCircuitBreakerService circuitBreaker, DeepSeekProvider deepSeekProvider,
                               com.healthcheck.ext.llm.ZhipuProvider zhipuProvider, GenericOpenAiProvider genericProvider) {
        this.appProperties = appProperties;
        this.cfgMapper = cfgMapper;
        this.switchLogMapper = switchLogMapper;
        this.cryptoService = cryptoService;
        this.circuitBreaker = circuitBreaker;
        this.deepSeekProvider = deepSeekProvider;
        this.zhipuProvider = zhipuProvider;
        this.genericProvider = genericProvider;
    }

    public record RouteContext(Long classId, String bizType) {
        public static RouteContext none() {
            return new RouteContext(null, null);
        }
    }

    public record LlmRequest(RouteContext context, String systemPrompt, String userPayload,
                             List<LlmToolSpec> tools) {
        public boolean structured() {
            return tools == null || tools.isEmpty();
        }
    }

    public record LlmOutcome(String content, String providerCode, String modelName, String actualModelVersion,
                             boolean fallbackSwitch, boolean hotSwapped, List<LlmToolCall> toolCalls) {
    }

    public record RouteSnapshot(String scopeType, String scopeValue, Long providerId, String providerCode,
                                String modelName, boolean defaultRoute) {
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        if (appProperties.getExtV2().isEnabled()) {
            try {
                rebuildRoutesFromLogs();
            } catch (Exception ex) {
                log.warn("从切换日志回放路由失败（可能尚未完成 Flyway 迁移）：{}", ex.getMessage());
            }
        }
    }

    public synchronized void rebuildRoutesFromLogs() {
        runtimeRoutes.clear();
        hotSwapOriginalGlobalId = null;
        List<ExtLlmProviderCfg> all = cfgMapper.findAll();
        Map<String, Long> byProviderModel = new HashMap<>();
        for (ExtLlmProviderCfg cfg : all) {
            byProviderModel.put(cfg.getProviderCode() + "|" + cfg.getModelName(), cfg.getId());
        }
        Map<String, Long> fromProviderId = new HashMap<>();
        for (ExtLlmProviderCfg cfg : all) {
            fromProviderId.put(cfg.getProviderCode() + "|" + cfg.getModelName(), cfg.getId());
        }
        List<ExtLlmSwitchLog> logs = switchLogMapper.findLatestForRebuild(1000);
        Set<String> suppressedScopes = new HashSet<>();
        for (ExtLlmSwitchLog item : logs) {
            String key = scopeKey(item.getScopeType(), item.getScopeValue());
            if (suppressedScopes.contains(key)) {
                continue;
            }
            if (isClearLog(item)) {
                suppressedScopes.add(key);
                continue;
            }
            if (!runtimeRoutes.containsKey(key)) {
                Long targetId = byProviderModel.get(item.getToProvider() + "|" + item.getToModel());
                if (targetId != null) {
                    runtimeRoutes.put(key, targetId);
                }
                if ("GLOBAL".equals(item.getScopeType()) && "HOT_SWAP".equals(item.getSwitchType())) {
                    Long fromId = fromProviderId.get(item.getFromProvider() + "|" + item.getFromModel());
                    if (fromId != null) {
                        hotSwapOriginalGlobalId = fromId;
                    }
                }
            }
        }
        routesLoaded = true;
    }

    private static boolean isClearLog(ExtLlmSwitchLog item) {
        return item != null && item.getTriggerReason() != null
                && item.getTriggerReason().startsWith(CLEAR_REASON_PREFIX);
    }

    public ExtLlmProviderCfg effectiveProvider(RouteContext context) {
        Scoped selection = effectiveScoped(context);
        return selection == null ? null : selection.cfg;
    }

    /** 返回当前生效的路由范围与渠道，供管理端展示模型来源（BIZ/GLOBAL/回退）。 */
    public Scoped effectiveScoped(RouteContext context) {
        ensureLoaded();
        Map<Long, ExtLlmProviderCfg> enabled = new LinkedHashMap<>();
        for (ExtLlmProviderCfg cfg : cfgMapper.findEnabled()) {
            enabled.put(cfg.getId(), cfg);
        }
        return selectScoped(context, enabled);
    }

    /** 读取指定范围当前是否存在运行时路由，不存在返回 null。 */
    public Long routeProviderId(String scopeType, String scopeValue) {
        ensureLoaded();
        String normalizedScope = normalizeScope(scopeType);
        String normalizedValue = "GLOBAL".equals(normalizedScope) ? null : trimToNull(scopeValue);
        return runtimeRoutes.get(scopeKey(normalizedScope, normalizedValue));
    }

    public LlmOutcome invoke(LlmRequest request) {
        ensureLoaded();
        long start = System.currentTimeMillis();
        long deadline = start + Math.max(1000, appProperties.getExtV2().getTotalBudgetMs());
        List<ExtLlmProviderCfg> allEnabled = new ArrayList<>(cfgMapper.findEnabled());
        allEnabled.sort(Comparator.comparing((ExtLlmProviderCfg c) -> c.getPriority() == null ? 100 : c.getPriority())
                .thenComparing(ExtLlmProviderCfg::getId));
        Map<Long, ExtLlmProviderCfg> enabledMap = new LinkedHashMap<>();
        for (ExtLlmProviderCfg cfg : allEnabled) {
            enabledMap.put(cfg.getId(), cfg);
        }
        if (enabledMap.isEmpty()) {
            throw new ExtModelUnavailableException("未配置任何启用的模型渠道");
        }
        Scoped firstScope = selectScoped(request.context(), enabledMap);
        List<ExtLlmProviderCfg> candidates = new ArrayList<>();
        if (firstScope != null) {
            candidates.add(firstScope.cfg);
        }
        for (ExtLlmProviderCfg cfg : allEnabled) {
            if (candidates.stream().noneMatch(c -> c.getId().equals(cfg.getId()))) {
                candidates.add(cfg);
            }
        }
        boolean switched = false;
        boolean hotSwapped = false;
        List<String> failures = new ArrayList<>();
        for (int index = 0; index < candidates.size(); index++) {
            ExtLlmProviderCfg cfg = candidates.get(index);
            if (index > 0) {
                switched = true;
            }
            if (circuitBreaker.isOpen(cfg.getId())) {
                failures.add(label(cfg) + "：熔断冷却中");
                switched = true;
                continue;
            }
            if (System.currentTimeMillis() >= deadline) {
                failures.add(label(cfg) + "：总时间预算已耗尽");
                break;
            }
            String apiKey;
            try {
                apiKey = cryptoService.decrypt(cfg.getApiKeyCipher());
            } catch (Exception ex) {
                failures.add(label(cfg) + "：API Key 解密失败");
                continue;
            }
            if (apiKey == null || apiKey.isBlank()) {
                failures.add(label(cfg) + "：未配置 API Key");
                continue;
            }
            ProviderHealth httpProbe = null;
            ILLMProvider provider = adapterFor(cfg.getProviderCode());
            boolean providerSucceeded = false;
            String lastReason = "UNKNOWN";
            for (int attempt = 0; attempt <= Math.max(0, cfg.getMaxRetries()); attempt++) {
                long remaining = deadline - System.currentTimeMillis();
                if (remaining < 800) {
                    lastReason = "TOTAL_BUDGET_EXHAUSTED";
                    break;
                }
                int timeoutMs = (int) Math.min(cfg.getTimeoutMs(), remaining);
                ExtProviderTarget target = new ExtProviderTarget(cfg.getProviderCode(), cfg.getBaseUrl(), cfg.getModelName(),
                        apiKey, timeoutMs, 0, appProperties.getExtV2().isAllowPrivateEndpoints());
                LlmCallRequest callRequest = new LlmCallRequest(target, request.systemPrompt(), request.userPayload(),
                        request.tools());
                try {
                    LlmCallResponse response = request.structured() ? provider.invokeStructured(callRequest)
                            : provider.invokeWithTools(callRequest);
                    circuitBreaker.recordSuccess(cfg.getId());
                    String content = response.content() == null ? "" : response.content();
                    String version = response.actualModelVersion() == null || response.actualModelVersion().isBlank()
                            ? cfg.getModelName() : response.actualModelVersion();
                    return new LlmOutcome(content, cfg.getProviderCode(), cfg.getModelName(), version,
                            switched, hotSwapped, response.toolCalls() == null ? List.of() : response.toolCalls());
                } catch (LlmProviderException ex) {
                    lastReason = ex.getReason();
                    failures.add(label(cfg) + "：" + ex.getMessage());
                    if (ex.isCircuitEligible()) {
                        ExtCircuitBreakerService.FailureResult fr = circuitBreaker.recordFailure(cfg, ex.getReason());
                        if (fr.openedNow()) {
                            boolean swappedNow = tryHotSwap(request.context(), cfg,
                                    "连续失败达阈值（窗口 " + fr.windowCount() + " 次，最后原因 " + ex.getReason() + "）");
                            if (swappedNow) {
                                hotSwapped = true;
                                switched = true;
                            }
                            break;
                        }
                        if (attempt < cfg.getMaxRetries()) {
                            sleepQuietly(200L * (attempt + 1));
                            continue;
                        }
                    }
                    break;
                } catch (Exception ex) {
                    lastReason = "MODEL_ERROR";
                    failures.add(label(cfg) + "：" + ex.getClass().getSimpleName());
                    break;
                }
            }
            if ("UNKNOWN".equals(lastReason)) {
                failures.add(label(cfg) + "：调用失败");
            }
        }
        String summary = failures.isEmpty() ? "所有模型渠道均不可用" : String.join("；", failures);
        if (summary.length() > 900) {
            summary = summary.substring(0, 900);
        }
        throw new ExtModelUnavailableException(summary);
    }

    public ProviderHealth probe(ExtLlmProviderCfg cfg) {
        try {
            String apiKey = cryptoService.decrypt(cfg.getApiKeyCipher());
            if (apiKey == null || apiKey.isBlank()) {
                return new ProviderHealth(false, "未配置 API Key", 0, cfg.getModelName());
            }
            ExtProviderTarget target = new ExtProviderTarget(cfg.getProviderCode(), cfg.getBaseUrl(), cfg.getModelName(),
                    apiKey, cfg.getTimeoutMs(), 0, appProperties.getExtV2().isAllowPrivateEndpoints());
            ProviderHealth health = adapterFor(cfg.getProviderCode()).healthCheck(target);
            if (health.healthy()) {
                circuitBreaker.recordSuccess(cfg.getId());
            }
            return health;
        } catch (Exception ex) {
            return new ProviderHealth(false, "探测失败：" + ex.getMessage(), 0, cfg.getModelName());
        }
    }

    public void setManualRoute(String scopeType, String scopeValue, ExtLlmProviderCfg target,
                               Long operatorId, String operatorName, String reason) {
        ensureLoaded();
        String normalizedScope = normalizeScope(scopeType);
        String normalizedValue = "GLOBAL".equals(normalizedScope) ? null : trimToNull(scopeValue);
        String key = scopeKey(normalizedScope, normalizedValue);
        Long previousId = runtimeRoutes.get(key);
        ExtLlmProviderCfg previous = previousId == null ? null : cfgMapper.findById(previousId);
        runtimeRoutes.put(key, target.getId());
        if ("GLOBAL".equals(normalizedScope)) {
            hotSwapOriginalGlobalId = null;
        }
        writeSwitchLog("MANUAL", normalizedScope, normalizedValue, previous, target, reason, operatorId, operatorName);
    }

    public void clearRoute(String scopeType, String scopeValue) {
        clearRoute(scopeType, scopeValue, null, "SYSTEM", null);
    }

    public void clearRoute(String scopeType, String scopeValue, Long operatorId, String operatorName, String reason) {
        ensureLoaded();
        String normalizedScope = normalizeScope(scopeType);
        if ("GLOBAL".equals(normalizedScope)) {
            throw new IllegalArgumentException("GLOBAL 路由不允许清空，请直接切换到目标模型");
        }
        String normalizedValue = trimToNull(scopeValue);
        String key = scopeKey(normalizedScope, normalizedValue);
        Long previousId = runtimeRoutes.remove(key);
        if (previousId == null) {
            return;
        }
        ExtLlmProviderCfg previous = cfgMapper.findById(previousId);
        String detail = reason == null || reason.isBlank() ? "回退默认模型" : reason.trim();
        String triggerReason = detail.startsWith(CLEAR_REASON_PREFIX) ? detail : CLEAR_REASON_PREFIX + detail;
        if (triggerReason.length() > 500) {
            triggerReason = triggerReason.substring(0, 500);
        }
        ExtLlmSwitchLog item = new ExtLlmSwitchLog();
        item.setSwitchType("MANUAL");
        item.setScopeType(normalizedScope);
        item.setScopeValue(normalizedValue);
        item.setFromProvider(previous == null ? null : previous.getProviderCode());
        item.setFromModel(previous == null ? null : previous.getModelName());
        item.setToProvider(previous == null ? "CLEARED" : previous.getProviderCode());
        item.setToModel(previous == null ? "CLEARED" : previous.getModelName());
        item.setTriggerReason(triggerReason);
        item.setOperatorId(operatorId);
        item.setOperatorName(operatorName == null ? "SYSTEM" : operatorName);
        switchLogMapper.insert(item);
    }

    /** 当默认渠道被探测为不健康且当前 GLOBAL 覆盖指向它时，撤掉覆盖，交由其它启用渠道接手。 */
    public void detachGlobalRouteIfPointsTo(Long providerId) {
        ensureLoaded();
        String key = scopeKey("GLOBAL", null);
        Long current = runtimeRoutes.get(key);
        if (current != null && current.equals(providerId)) {
            runtimeRoutes.remove(key);
            if (providerId.equals(hotSwapOriginalGlobalId)) {
                hotSwapOriginalGlobalId = null;
            }
        }
    }

    public List<RouteSnapshot> listRoutes() {
        ensureLoaded();
        List<RouteSnapshot> result = new ArrayList<>();
        Long globalId = runtimeRoutes.get(scopeKey("GLOBAL", null));
        for (Map.Entry<String, Long> entry : runtimeRoutes.entrySet()) {
            if (entry.getKey().equals(scopeKey("GLOBAL", null)) && globalId == null) {
                continue;
            }
            ExtLlmProviderCfg cfg = cfgMapper.findById(entry.getValue());
            if (cfg == null) {
                continue;
            }
            String[] parts = entry.getKey().split(":", 2);
            result.add(new RouteSnapshot(parts[0], parts.length > 1 && !parts[1].isEmpty() ? parts[1] : null,
                    cfg.getId(), cfg.getProviderCode(), cfg.getModelName(), "GLOBAL".equals(parts[0])));
        }
        return result;
    }

    public String currentRouteSummary() {
        ensureLoaded();
        ExtLlmProviderCfg def = cfgMapper.findDefault();
        ExtLlmProviderCfg active = effectiveProvider(RouteContext.none());
        String globalOverride = "";
        Long overrideId = runtimeRoutes.get(scopeKey("GLOBAL", null));
        if (overrideId != null) {
            ExtLlmProviderCfg cfg = cfgMapper.findById(overrideId);
            if (cfg != null) {
                globalOverride = cfg.getProviderCode() + "/" + cfg.getModelName();
            }
        }
        return "DEFAULT=" + (def == null ? "-" : def.getProviderCode() + "/" + def.getModelName())
                + "|ROUTE=" + (active == null ? "-" : active.getProviderCode() + "/" + active.getModelName())
                + "|OVERRIDE=" + (globalOverride.isBlank() ? "-" : globalOverride);
    }

    public boolean wasHotSwappedFrom(ExtLlmProviderCfg cfg) {
        return cfg != null && cfg.getId() != null && cfg.getId().equals(hotSwapOriginalGlobalId);
    }

    /**
     * 主模型健康探测成功且当前处于 GLOBAL HOT_SWAP 状态时，自动切回并写 RECOVER。
     * 返回是否发生了恢复切换。
     */
    public boolean recoverIfNeeded(ExtLlmProviderCfg cfg, String operatorName) {
        ensureLoaded();
        if (cfg == null || hotSwapOriginalGlobalId == null || !hotSwapOriginalGlobalId.equals(cfg.getId())) {
            return false;
        }
        if (!Boolean.TRUE.equals(cfg.getIsEnabled())) {
            return false;
        }
        String key = scopeKey("GLOBAL", null);
        Long currentId = runtimeRoutes.get(key);
        if (currentId != null && currentId.equals(cfg.getId())) {
            hotSwapOriginalGlobalId = null;
            return false;
        }
        ExtLlmProviderCfg current = currentId == null ? null : cfgMapper.findById(currentId);
        runtimeRoutes.put(key, cfg.getId());
        hotSwapOriginalGlobalId = null;
        writeSwitchLog("RECOVER", "GLOBAL", null, current, cfg,
                "主模型连通性探测恢复健康，自动切回", null, operatorName == null ? "SYSTEM" : operatorName);
        return true;
    }

    private boolean tryHotSwap(RouteContext context, ExtLlmProviderCfg failed, String reason) {
        Long failedId = failed.getId();
        List<ExtLlmProviderCfg> enabled = new ArrayList<>(cfgMapper.findEnabled());
        enabled.sort(Comparator.comparing((ExtLlmProviderCfg c) -> c.getPriority() == null ? 100 : c.getPriority())
                .thenComparing(ExtLlmProviderCfg::getId));
        ExtLlmProviderCfg next = enabled.stream()
                .filter(c -> !c.getId().equals(failedId))
                .filter(c -> !circuitBreaker.isOpen(c.getId()))
                .filter(c -> {
                    try {
                        String key = cryptoService.decrypt(c.getApiKeyCipher());
                        return key != null && !key.isBlank();
                    } catch (Exception ex) {
                        return false;
                    }
                })
                .findFirst().orElse(null);
        if (next == null) {
            return false;
        }
        Scoped effective = effectiveScope(context);
        if (effective == null) {
            return false;
        }
        if (!effective.cfg.getId().equals(failedId)) {
            // 失败的并非当前生效路由，只尝试当前备选即可，不改写路由
            return false;
        }
        String key = scopeKey(effective.scopeType, effective.scopeValue);
        Long currentTarget = runtimeRoutes.get(key);
        if (currentTarget != null && currentTarget.equals(next.getId())) {
            return false;
        }
        runtimeRoutes.put(key, next.getId());
        if ("GLOBAL".equals(effective.scopeType)) {
            hotSwapOriginalGlobalId = failedId;
        }
        writeSwitchLog("HOT_SWAP", effective.scopeType, effective.scopeValue, failed, next, reason, null, "SYSTEM");
        log.warn("模型熔断热切换：{} -> {}（范围 {}{}）", label(failed), label(next), effective.scopeType,
                effective.scopeValue == null ? "" : ":" + effective.scopeValue);
        return true;
    }

    private Scoped effectiveScope(RouteContext context) {
        Map<Long, ExtLlmProviderCfg> enabled = new LinkedHashMap<>();
        for (ExtLlmProviderCfg cfg : cfgMapper.findEnabled()) {
            enabled.put(cfg.getId(), cfg);
        }
        return selectScoped(context, enabled);
    }

    private Scoped selectScoped(RouteContext context, Map<Long, ExtLlmProviderCfg> enabled) {
        if (enabled.isEmpty()) {
            return null;
        }
        List<String[]> lookup = new ArrayList<>();
        if (context != null) {
            if (context.bizType() != null && !context.bizType().isBlank()) {
                lookup.add(new String[]{"BIZ", context.bizType().trim().toUpperCase()});
            }
            if (context.classId() != null) {
                lookup.add(new String[]{"CLASS", String.valueOf(context.classId())});
            }
        }
        lookup.add(new String[]{"SCHOOL", null});
        for (String[] item : lookup) {
            if ("SCHOOL".equals(item[0])) {
                continue; // 没有学校维度数据时保留扩展键，不参与默认匹配
            }
            Long routeId = runtimeRoutes.get(scopeKey(item[0], item[1]));
            if (routeId != null) {
                ExtLlmProviderCfg cfg = enabled.get(routeId);
                if (cfg != null) {
                    return new Scoped(cfg, item[0], item[1]);
                }
            }
        }
        ExtLlmProviderCfg def = enabled.values().stream().filter(c -> Boolean.TRUE.equals(c.getIsDefault())).findFirst().orElse(null);
        ExtLlmProviderCfg first = def != null ? def : enabled.values().iterator().next();
        String globalOverride = null;
        Long overrideId = runtimeRoutes.get(scopeKey("GLOBAL", null));
        ExtLlmProviderCfg override = overrideId == null ? null : enabled.get(overrideId);
        if (override != null) {
            return new Scoped(override, "GLOBAL", globalOverride);
        }
        return new Scoped(first, "GLOBAL", globalOverride);
    }

    public record Scoped(ExtLlmProviderCfg cfg, String scopeType, String scopeValue) {
    }

    private void writeSwitchLog(String switchType, String scopeType, String scopeValue, ExtLlmProviderCfg from,
                                ExtLlmProviderCfg to, String reason, Long operatorId, String operatorName) {
        ExtLlmSwitchLog item = new ExtLlmSwitchLog();
        item.setSwitchType(switchType);
        item.setScopeType(scopeType);
        item.setScopeValue(scopeValue);
        item.setFromProvider(from == null ? null : from.getProviderCode());
        item.setFromModel(from == null ? null : from.getModelName());
        item.setToProvider(to.getProviderCode());
        item.setToModel(to.getModelName());
        item.setTriggerReason(reason == null ? "" : (reason.length() > 500 ? reason.substring(0, 500) : reason));
        item.setOperatorId(operatorId);
        item.setOperatorName(operatorName == null ? "SYSTEM" : operatorName);
        switchLogMapper.insert(item);
    }

    public ILLMProvider adapterFor(String providerCode) {
        String code = providerCode == null ? "" : providerCode.trim().toLowerCase();
        if (code.equals("deepseek") || code.equals("deepseek-api")) {
            return deepSeekProvider;
        }
        if (code.equals("zhipu") || code.equals("glm") || code.equals("zhipuai") || code.equals("bigmodel")) {
            return zhipuProvider;
        }
        return genericProvider;
    }

    private void ensureLoaded() {
        if (!routesLoaded) {
            synchronized (this) {
                if (!routesLoaded) {
                    try {
                        rebuildRoutesFromLogs();
                    } catch (Exception ex) {
                        routesLoaded = true;
                    }
                }
            }
        }
    }

    private static void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }

    private static String label(ExtLlmProviderCfg cfg) {
        return cfg.getProviderCode() + "/" + cfg.getModelName();
    }

    public static String normalizeScope(String scopeType) {
        String s = scopeType == null ? "GLOBAL" : scopeType.trim().toUpperCase();
        if (!List.of("GLOBAL", "SCHOOL", "CLASS", "BIZ").contains(s)) {
            throw new IllegalArgumentException("scopeType 必须是 GLOBAL/SCHOOL/CLASS/BIZ");
        }
        return s;
    }

    private static String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String t = value.trim();
        return t.isEmpty() ? null : t;
    }

    private static String scopeKey(String scopeType, String scopeValue) {
        return scopeType + ":" + (scopeValue == null ? "" : scopeValue);
    }
}