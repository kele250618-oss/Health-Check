package com.healthcheck.ext.service;

import com.healthcheck.config.AppProperties;
import com.healthcheck.ext.domain.ExtLlmProviderCfg;
import com.healthcheck.ext.mapper.ExtLlmProviderCfgMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.Locale;

/**
 * 首次启用 V2.0 且配置表为空时，把既有环境变量中的 DeepSeek/智谱 Key 加密导入管理端配置。
 * 导入后状态为 UNKNOWN 且不自动设为默认（必须先通过连通性探测才允许设默认生效）。
 */
@Component
@ConditionalOnProperty(prefix = "app.ext-v2", name = "enabled", havingValue = "true")
public class ExtProviderBootstrap implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(ExtProviderBootstrap.class);

    private final AppProperties appProperties;
    private final ExtLlmProviderCfgMapper cfgMapper;
    private final ExtCryptoService cryptoService;

    public ExtProviderBootstrap(AppProperties appProperties, ExtLlmProviderCfgMapper cfgMapper,
                                ExtCryptoService cryptoService) {
        this.appProperties = appProperties;
        this.cfgMapper = cfgMapper;
        this.cryptoService = cryptoService;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!appProperties.getExtV2().isEnabled() || !appProperties.getExtV2().isBootstrapFromEnv()) {
            return;
        }
        try {
            if (!cfgMapper.findAll().isEmpty()) {
                return;
            }
            AppProperties.Model model = appProperties.getModel();
            int created = 0;
            if (notBlank(model.getApiKey())) {
                String code = normalizeCode(model.getProvider(), "deepseek");
                String name = displayName(code);
                String baseUrl = trimTrailingSlash(notBlank(model.getBaseUrl()) ? model.getBaseUrl() : defaultBaseUrl(code));
                String modelName = notBlank(model.getName()) ? model.getName() : "deepseek-chat";
                if (notBlank(baseUrl)) {
                    cfgMapper.insert(build(code, name, baseUrl, modelName, model.getApiKey().trim(), 10,
                            Math.max(1000, model.getTimeoutSeconds() * 1000)));
                    created++;
                }
            }
            int priority = 20;
            if (model.getFallbacks() != null) {
                for (AppProperties.ProviderConfig fallback : model.getFallbacks()) {
                    if (fallback == null || !fallback.isEnabled() || !notBlank(fallback.getApiKey()) || !notBlank(fallback.getName())) {
                        continue;
                    }
                    String code = normalizeCode(fallback.getProvider(), inferFromName(fallback.getName()));
                    String baseUrl = trimTrailingSlash(notBlank(fallback.getBaseUrl()) ? fallback.getBaseUrl() : defaultBaseUrl(code));
                    if (!notBlank(baseUrl)) {
                        continue;
                    }
                    cfgMapper.insert(build(code, displayName(code), baseUrl, fallback.getName().trim(),
                            fallback.getApiKey().trim(), priority, Math.max(1000, fallback.getTimeoutSeconds() * 1000)));
                    created++;
                    priority += 10;
                }
            }
            if (created > 0) {
                log.info("已从环境变量导入 {} 个 V2.0 模型渠道配置（API Key 已加密，需在管理端探测连通性后再设默认）", created);
            }
        } catch (Exception ex) {
            log.warn("从环境变量导入 V2.0 模型配置失败：{}", ex.getMessage());
        }
    }

    private ExtLlmProviderCfg build(String code, String name, String baseUrl, String modelName, String apiKey,
                                    int priority, int timeoutMs) {
        ExtLlmProviderCfg cfg = new ExtLlmProviderCfg();
        cfg.setProviderCode(code);
        cfg.setProviderName(name);
        cfg.setBaseUrl(baseUrl);
        cfg.setModelName(modelName);
        cfg.setApiKeyCipher(cryptoService.encrypt(apiKey));
        cfg.setPriority(priority);
        cfg.setTimeoutMs(Math.min(timeoutMs, 120000));
        cfg.setMaxRetries(1);
        cfg.setCbErrorThreshold(2);
        cfg.setCbWindowSeconds(60);
        cfg.setCbCooldownSeconds(60);
        cfg.setIsDefault(false);
        cfg.setIsEnabled(true);
        cfg.setHealthStatus("UNKNOWN");
        cfg.setLastCheckMessage("由环境变量导入，尚未探测连通性");
        return cfg;
    }

    private static String normalizeCode(String provider, String fallback) {
        String code = provider == null ? "" : provider.trim().toLowerCase(Locale.ROOT);
        if (code.isBlank()) {
            code = fallback;
        }
        if (code.equals("glm") || code.equals("zhipuai") || code.equals("bigmodel")) {
            code = "zhipu";
        }
        if (code.equals("deepseek-api")) {
            code = "deepseek";
        }
        return code;
    }

    private static String inferFromName(String modelName) {
        String lower = modelName == null ? "" : modelName.toLowerCase(Locale.ROOT);
        return lower.contains("glm") ? "zhipu" : "deepseek";
    }

    private static String displayName(String code) {
        return switch (code) {
            case "deepseek" -> "DeepSeek";
            case "zhipu" -> "智谱 GLM";
            default -> code;
        };
    }

    private static String defaultBaseUrl(String code) {
        return switch (code) {
            case "deepseek" -> "https://api.deepseek.com/v1";
            case "zhipu" -> "https://open.bigmodel.cn/api/paas/v4";
            default -> "";
        };
    }

    private static String trimTrailingSlash(String url) {
        String value = url == null ? "" : url.trim();
        while (value.endsWith("/")) {
            value = value.substring(0, value.length() - 1);
        }
        return value;
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }
}