package com.healthcheck.report;

import com.healthcheck.config.AppProperties;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

/**
 * 模型路由注册表与运行时热切换状态：
 * 从 app.model.*（主模型）与 app.model.fallbacks（备用模型）构建可用模型列表；
 * 默认 AUTO 模式按配置顺序路由（主模型失败自动切换备用），
 * 手动调用 {@link #switchTo(String)} 后立即生效（仅使用所选手动模型、不再自动切换），
 * 传 "auto" 或 null 恢复自动路由。状态仅保存在内存中，不落库、不写日志，重启后端后恢复 AUTO。
 */
@Component
public class ModelRouteRegistry {

    public static final String AUTO_KEY = "auto";
    public static final String ROLE_PRIMARY = "PRIMARY";
    public static final String ROLE_FALLBACK = "FALLBACK";
    public static final String ROLE_AUTO = "AUTO";

    private final AppProperties appProperties;
    private final AtomicReference<String> selectedKey = new AtomicReference<>(null);

    public ModelRouteRegistry(AppProperties appProperties) {
        this.appProperties = appProperties;
    }

    public record Route(String key, String provider, String model, String baseUrl, String apiKey,
                        int timeoutSeconds, String role) {
        public String displayName() {
            if (provider == null || provider.isBlank()) {
                return "模型 " + model;
            }
            return "模型 " + model + "（" + provider + "）";
        }
    }

    public record RoutePlan(List<Route> routes, List<String> configIssues, boolean manual) {
    }

    public record OptionView(String key, String label, String provider, String model, String role, String roleLabel) {
    }

    public record StateView(boolean externalEnabled, String mode, String selectedKey, String currentLabel,
                            List<String> effectiveOrder, List<OptionView> options) {
    }

    /**
     * 计算本次调用要使用的路由：手动模式仅返回所选模型（不走其他备用模型）；自动模式返回全部可用模型（按配置顺序）。
     */
    public RoutePlan plan() {
        List<String> configIssues = new ArrayList<>();
        List<Route> available = buildAvailableRoutes(configIssues);
        String selected = selectedKey.get();
        if (selected != null) {
            Route chosen = findRoute(available, selected);
            if (chosen != null) {
                return new RoutePlan(List.of(chosen), configIssues, true);
            }
            // 配置变更导致所选模型不可用：清理手动选择，回退自动路由
            selectedKey.compareAndSet(selected, null);
        }
        return new RoutePlan(available, configIssues, false);
    }

    /** 当前路由状态（供接口与前端展示，不包含任何密钥）。 */
    public StateView state() {
        AppProperties.Model model = appProperties.getModel();
        List<String> configIssues = new ArrayList<>();
        List<Route> available = buildAvailableRoutes(configIssues);
        List<OptionView> options = new ArrayList<>();
        options.add(new OptionView(AUTO_KEY, "自动路由（主模型失败自动切备用）", "", "", ROLE_AUTO, "自动路由"));
        for (Route route : available) {
            options.add(new OptionView(route.key(), optionLabel(route), route.provider(), route.model(),
                    route.role(), roleLabel(route.role())));
        }
        String selected = selectedKey.get();
        Route chosen = selected == null ? null : findRoute(available, selected);
        if (selected != null && chosen == null) {
            selectedKey.compareAndSet(selected, null);
            selected = null;
        }
        boolean manual = chosen != null;
        List<Route> effective = manual ? List.of(chosen) : available;
        List<String> effectiveOrder = effective.stream().map(Route::model).collect(Collectors.toList());
        String currentLabel;
        if (!model.isExternalEnabled()) {
            currentLabel = manual
                    ? "外部模型未启用（已手动指定 " + chosen.model() + "，但当前不会调用）"
                    : "外部模型未启用（始终使用本地模板 / 本地成分表）";
        } else if (available.isEmpty()) {
            currentLabel = "未配置可用模型（将回退本地模板 / 本地成分表）";
        } else if (manual) {
            currentLabel = "手动指定：" + chosen.model() + providerSuffix(chosen.provider()) + " · 仅使用该模型，不自动切换";
        } else {
            currentLabel = "自动路由：" + String.join(" → ", effectiveOrder);
        }
        return new StateView(model.isExternalEnabled(), manual ? "MANUAL" : "AUTO",
                manual ? selected : null, currentLabel, effectiveOrder, options);
    }

    /**
     * 热切换当前模型路由。key 为 "auto" 或 null/空串时恢复自动路由；
     * 否则必须命中当前可用的模型 key，立即对后续模型调用生效。返回切换后的状态。
     */
    public StateView switchTo(String key) {
        if (key == null || key.isBlank() || AUTO_KEY.equalsIgnoreCase(key.trim())) {
            selectedKey.set(null);
            return state();
        }
        String target = key.trim();
        List<String> configIssues = new ArrayList<>();
        List<Route> available = buildAvailableRoutes(configIssues);
        Route chosen = findRoute(available, target);
        if (chosen == null) {
            throw new IllegalArgumentException("未知或不可用的模型：" + key);
        }
        selectedKey.set(target);
        return state();
    }

    private Route findRoute(List<Route> routes, String key) {
        for (Route route : routes) {
            if (route.key().equals(key)) {
                return route;
            }
        }
        return null;
    }

    private List<Route> buildAvailableRoutes(List<String> configIssues) {
        AppProperties.Model model = appProperties.getModel();
        List<Route> routes = new ArrayList<>();
        Set<String> usedKeys = new LinkedHashSet<>();

        String baseUrl = trim(model.getBaseUrl());
        String name = trim(model.getName());
        String apiKey = trim(model.getApiKey());
        if (baseUrl.isEmpty()) {
            configIssues.add("未配置 MODEL_BASE_URL");
        }
        if (apiKey.isEmpty()) {
            configIssues.add("未配置 MODEL_API_KEY");
        }
        if (name.isEmpty()) {
            configIssues.add("未配置 MODEL_NAME");
        }
        if (!baseUrl.isEmpty() && !apiKey.isEmpty() && !name.isEmpty()) {
            usedKeys.add("primary");
            routes.add(new Route("primary", trim(model.getProvider()), name, baseUrl, apiKey,
                    Math.max(1, model.getTimeoutSeconds()), ROLE_PRIMARY));
        }

        if (model.getFallbacks() != null) {
            int index = 0;
            for (AppProperties.ProviderConfig fallback : model.getFallbacks()) {
                index++;
                if (fallback == null || !fallback.isEnabled()) {
                    continue;
                }
                String fbBaseUrl = trim(fallback.getBaseUrl());
                String fbName = trim(fallback.getName());
                String fbApiKey = trim(fallback.getApiKey());
                String fbProvider = trim(fallback.getProvider());
                if (fbBaseUrl.isEmpty() || fbName.isEmpty() || fbApiKey.isEmpty()) {
                    String label = fbName.isEmpty() ? "未命名" : fbName;
                    configIssues.add("备用模型 " + label + " 配置不完整（需 base-url / name / api-key）");
                    continue;
                }
                String keyBase = fbProvider.isEmpty() ? "fallback-" + index
                        : fbProvider.toLowerCase(Locale.ROOT) + ":" + fbName;
                String key = keyBase;
                int dup = 2;
                while (usedKeys.contains(key)) {
                    key = keyBase + "#" + dup;
                    dup++;
                }
                usedKeys.add(key);
                int timeout = fallback.getTimeoutSeconds() > 0
                        ? fallback.getTimeoutSeconds()
                        : Math.max(1, model.getTimeoutSeconds());
                routes.add(new Route(key, fbProvider, fbName, fbBaseUrl, fbApiKey, timeout, ROLE_FALLBACK));
            }
        }
        return routes;
    }

    private static String roleLabel(String role) {
        return ROLE_PRIMARY.equals(role) ? "主模型" : ROLE_FALLBACK.equals(role) ? "备用模型" : "自动路由";
    }

    private static String optionLabel(Route route) {
        String provider = providerLabel(route.provider());
        String role = roleLabel(route.role());
        return provider.isEmpty() ? route.model() + "（" + role + "）"
                : route.model() + "（" + provider + " · " + role + "）";
    }

    private static String providerLabel(String provider) {
        String p = trim(provider);
        if (p.isEmpty()) {
            return "";
        }
        return switch (p.toLowerCase(Locale.ROOT)) {
            case "zhipu" -> "智谱";
            case "deepseek" -> "DeepSeek";
            case "openai" -> "OpenAI";
            default -> p;
        };
    }

    private static String providerSuffix(String provider) {
        String p = trim(provider);
        return p.isEmpty() ? "" : "（" + p + "）";
    }

    private static String trim(String value) {
        return value == null ? "" : value.trim();
    }
}