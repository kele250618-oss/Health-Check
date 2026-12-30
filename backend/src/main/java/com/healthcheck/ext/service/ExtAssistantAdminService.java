package com.healthcheck.ext.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.ext.domain.ExtFeatureFlag;
import com.healthcheck.ext.domain.ExtLlmProviderCfg;
import com.healthcheck.ext.mapper.ExtLlmProviderCfgMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AuditService;
import org.springframework.stereotype.Service;

import java.util.List;

/**
 * 管理端「小析 AI 助手」总开关与接入模型配置。
 * - 总开关持久化到 ext_feature_flag 的 V2_ASSISTANT_ENABLED（GLOBAL:*），未配置默认启用；
 * - 模型选择通过 BIZ:ASSISTANT_CHAT / BIZ:ASSISTANT_MOOD_HINT 两条既有路由实现，
 *   GLOBAL 清除两条业务路由并回退全局默认，SPECIFIC 将两条路由指向同一合法渠道；
 * - 仅返回渠道展示字段，不暴露 BaseURL、密钥或掩码密钥。
 */
@Service
public class ExtAssistantAdminService {

    public static final String ASSISTANT_CHAT_BIZ = "ASSISTANT_CHAT";
    public static final String ASSISTANT_MOOD_HINT_BIZ = "ASSISTANT_MOOD_HINT";
    private static final String FLAG_KEY = ExtFeatureFlagService.ASSISTANT_ENABLED_FLAG;
    private static final String FLAG_DESCRIPTION = "小析 AI 助手总开关";
    private static final List<String> ASSISTANT_BIZ_TYPES = List.of(ASSISTANT_CHAT_BIZ, ASSISTANT_MOOD_HINT_BIZ);

    private final ExtFeatureFlagService featureFlagService;
    private final ExtLlmRouterService router;
    private final ExtLlmProviderCfgMapper cfgMapper;
    private final ExtAdminService adminService;
    private final AuditService auditService;

    public ExtAssistantAdminService(ExtFeatureFlagService featureFlagService, ExtLlmRouterService router,
                                    ExtLlmProviderCfgMapper cfgMapper, ExtAdminService adminService,
                                    AuditService auditService) {
        this.featureFlagService = featureFlagService;
        this.router = router;
        this.cfgMapper = cfgMapper;
        this.adminService = adminService;
        this.auditService = auditService;
    }

    public record AssistantConfigUpdateRequest(Boolean enabled, String modelMode, Long providerId) {
    }

    public record AssistantProviderOption(Long id, String providerCode, String providerName, String modelName,
                                          String healthStatus, int priority, boolean isDefault) {
    }

    public record AssistantConfigView(boolean enabled, boolean aiEnabled, String modelMode, Long providerId,
                                      String effectiveModelLabel, String effectiveSource,
                                      List<AssistantProviderOption> providers) {
    }

    public record AssistantStatusView(boolean enabled, boolean aiEnabled, String modelMode, String modelLabel,
                                      String reason) {
    }

    public AssistantConfigView config() {
        boolean enabled = isAssistantEnabled();
        Long chatRouteId = router.routeProviderId("BIZ", ASSISTANT_CHAT_BIZ);
        Long moodRouteId = router.routeProviderId("BIZ", ASSISTANT_MOOD_HINT_BIZ);
        Long specificProviderId = null;
        if (chatRouteId != null && chatRouteId.equals(moodRouteId)) {
            specificProviderId = chatRouteId;
        } else if (chatRouteId != null || moodRouteId != null) {
            specificProviderId = chatRouteId != null ? chatRouteId : moodRouteId;
        }
        String modelMode = specificProviderId == null ? "GLOBAL" : "SPECIFIC";

        EffectiveSummary effective = effectiveSummary();
        List<AssistantProviderOption> providers = cfgMapper.findEnabled().stream()
                .map(cfg -> new AssistantProviderOption(cfg.getId(), cfg.getProviderCode(), cfg.getProviderName(),
                        cfg.getModelName(), cfg.getHealthStatus(), nvl(cfg.getPriority(), 100),
                        Boolean.TRUE.equals(cfg.getIsDefault())))
                .toList();
        return new AssistantConfigView(enabled, true, modelMode, specificProviderId,
                effective.modelLabel(), effective.source(), providers);
    }

    public AssistantStatusView status() {
        boolean enabled = isAssistantEnabled();
        Long chatRouteId = router.routeProviderId("BIZ", ASSISTANT_CHAT_BIZ);
        Long moodRouteId = router.routeProviderId("BIZ", ASSISTANT_MOOD_HINT_BIZ);
        String modelMode = (chatRouteId == null && moodRouteId == null) ? "GLOBAL" : "SPECIFIC";
        EffectiveSummary effective = enabled ? effectiveSummary() : new EffectiveSummary(null, "NONE");
        return new AssistantStatusView(enabled, true, modelMode, effective.modelLabel(),
                enabled ? null : "小析助手已被管理员停用");
    }

    public boolean isAssistantEnabled() {
        return featureFlagService.isEnabled(FLAG_KEY, null);
    }

    /**
     * 保存配置：先完成全部校验与探测，再写开关与路由；任一运行时步骤异常时回滚到原开关/原路由。
     */
    public synchronized AssistantConfigView update(AssistantConfigUpdateRequest request, SecurityUser actor) {
        if (request == null) {
            throw ApiException.unprocessable("INVALID_ASSISTANT_CONFIG", "请提交小析助手配置");
        }
        if (request.enabled() == null) {
            throw ApiException.unprocessable("INVALID_ASSISTANT_CONFIG", "请提交总开关状态 enabled",
                    List.of(new com.healthcheck.common.FieldErrorItem("enabled", "总开关状态不能为空")));
        }
        String modelMode = normalizeModelMode(request.modelMode());
        ExtLlmProviderCfg selected = null;
        if ("SPECIFIC".equals(modelMode)) {
            if (request.providerId() == null) {
                throw ApiException.unprocessable("INVALID_ASSISTANT_CONFIG", "选择指定模型渠道时必须选择可用渠道",
                        List.of(new com.healthcheck.common.FieldErrorItem("providerId", "请选择模型渠道")));
            }
            selected = validateProvider(request.providerId(), actor);
        }

        boolean originalEnabled = isAssistantEnabled();
        Long originalChatRouteId = router.routeProviderId("BIZ", ASSISTANT_CHAT_BIZ);
        Long originalMoodRouteId = router.routeProviderId("BIZ", ASSISTANT_MOOD_HINT_BIZ);

        try {
            ExtFeatureFlag saved = featureFlagService.setFlag(FLAG_KEY, "GLOBAL", "*", request.enabled(),
                    FLAG_DESCRIPTION, actor.getId());
            applyRoutes(modelMode, selected, actor);
            String providerDetail = selected == null ? "GLOBAL" : selected.getProviderCode() + "/" + selected.getModelName();
            auditService.log(actor.getId(), "ASSISTANT_CONFIG_UPDATE", "ext_assistant_config", saved.getId(),
                    "enabled=" + request.enabled() + "; modelMode=" + modelMode + "; provider=" + providerDetail
                            + "; providerId=" + (selected == null ? "-" : selected.getId()) + "; aiEnabled=true");
        } catch (RuntimeException ex) {
            compensate(originalEnabled, originalChatRouteId, originalMoodRouteId, actor);
            throw ex;
        }
        return config();
    }

    private ExtLlmProviderCfg validateProvider(Long providerId, SecurityUser actor) {
        ExtLlmProviderCfg cfg = cfgMapper.findById(providerId);
        if (cfg == null) {
            throw ApiException.unprocessable("PROVIDER_NOT_FOUND", "所选模型渠道不存在");
        }
        if (!Boolean.TRUE.equals(cfg.getIsEnabled())) {
            throw ApiException.unprocessable("PROVIDER_DISABLED", "目标模型渠道未启用");
        }
        String health = cfg.getHealthStatus();
        if ("UNHEALTHY".equals(health)) {
            throw ApiException.unprocessable("PROVIDER_UNHEALTHY", "目标模型渠道最近一次探测不健康，请先重新探测或改选其它渠道");
        }
        if (!"HEALTHY".equals(health)) {
            ExtAdminService.ProbeView probe = adminService.probeProvider(providerId, actor);
            if (!probe.healthy()) {
                String message = probe.message() == null || probe.message().isBlank() ? "连通性校验未通过" : probe.message();
                throw ApiException.unprocessable("PROVIDER_UNHEALTHY",
                        "目标模型渠道连通性校验未通过：" + message);
            }
            cfg = cfgMapper.findById(providerId);
            if (cfg == null || !Boolean.TRUE.equals(cfg.getIsEnabled())) {
                throw ApiException.unprocessable("PROVIDER_DISABLED", "目标模型渠道已停用");
            }
        }
        return cfg;
    }

    private void applyRoutes(String modelMode, ExtLlmProviderCfg selected, SecurityUser actor) {
        if ("SPECIFIC".equals(modelMode)) {
            for (String biz : ASSISTANT_BIZ_TYPES) {
                router.setManualRoute("BIZ", biz, selected, actor.getId(), actorDisplay(actor),
                        "管理端配置小析助手接入模型为 " + selected.getProviderCode() + "/" + selected.getModelName());
            }
        } else {
            for (String biz : ASSISTANT_BIZ_TYPES) {
                router.clearRoute("BIZ", biz, actor.getId(), actorDisplay(actor), "小析助手跟随全局默认模型");
            }
        }
    }

    private void compensate(boolean originalEnabled, Long originalChatRouteId, Long originalMoodRouteId,
                            SecurityUser actor) {
        try {
            featureFlagService.setFlag(FLAG_KEY, "GLOBAL", "*", originalEnabled, FLAG_DESCRIPTION, actor.getId());
        } catch (RuntimeException ignored) {
            // 回滚失败不覆盖原始异常；下方尽力恢复路由
        }
        restoreRoute(ASSISTANT_CHAT_BIZ, originalChatRouteId, actor);
        restoreRoute(ASSISTANT_MOOD_HINT_BIZ, originalMoodRouteId, actor);
    }

    private void restoreRoute(String biz, Long providerId, SecurityUser actor) {
        try {
            if (providerId == null) {
                router.clearRoute("BIZ", biz, actor.getId(), actorDisplay(actor), "小析助手配置保存失败回滚");
                return;
            }
            ExtLlmProviderCfg cfg = cfgMapper.findById(providerId);
            if (cfg != null) {
                router.setManualRoute("BIZ", biz, cfg, actor.getId(), actorDisplay(actor), "小析助手配置保存失败回滚");
            } else {
                router.clearRoute("BIZ", biz, actor.getId(), actorDisplay(actor), "小析助手配置保存失败回滚");
            }
        } catch (RuntimeException ignored) {
            // 尽力恢复
        }
    }

    private EffectiveSummary effectiveSummary() {
        ExtLlmRouterService.Scoped scoped = router.effectiveScoped(
                new ExtLlmRouterService.RouteContext(null, ASSISTANT_CHAT_BIZ));
        if (scoped == null || scoped.cfg() == null) {
            return new EffectiveSummary(null, "NONE");
        }
        ExtLlmProviderCfg cfg = scoped.cfg();
        String label = displayLabel(cfg);
        if ("BIZ".equals(scoped.scopeType()) && ASSISTANT_CHAT_BIZ.equalsIgnoreCase(scoped.scopeValue())) {
            return new EffectiveSummary(label, "SPECIFIC");
        }
        ExtLlmProviderCfg defaultCfg = cfgMapper.findDefault();
        if (defaultCfg != null && defaultCfg.getId() != null && defaultCfg.getId().equals(cfg.getId())) {
            return new EffectiveSummary(label, "GLOBAL_DEFAULT");
        }
        return new EffectiveSummary(label, "FALLBACK");
    }

    public static String displayLabel(ExtLlmProviderCfg cfg) {
        if (cfg == null) {
            return null;
        }
        String providerName = cfg.getProviderName() == null || cfg.getProviderName().isBlank()
                ? cfg.getProviderCode() : cfg.getProviderName();
        return providerName + " · " + cfg.getModelName();
    }

    private static String normalizeModelMode(String raw) {
        String mode = raw == null ? "GLOBAL" : raw.trim().toUpperCase(java.util.Locale.ROOT);
        if (!"GLOBAL".equals(mode) && !"SPECIFIC".equals(mode)) {
            throw ApiException.unprocessable("INVALID_ASSISTANT_CONFIG", "modelMode 仅支持 GLOBAL/SPECIFIC",
                    List.of(new com.healthcheck.common.FieldErrorItem("modelMode", "仅支持 GLOBAL 或 SPECIFIC")));
        }
        return mode;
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

    private record EffectiveSummary(String modelLabel, String source) {
    }
}