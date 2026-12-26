package com.healthcheck.report;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.config.AppProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * OpenAI 兼容的 Chat Completions 适配器，内置模型路由与手动热切换：
 * 仅在 app.model.external-enabled=true 时调用；默认关闭，不发起任何外部网络请求。
 * 自动模式：先调用主模型（app.model.*），调用失败（如余额不足 HTTP 402、超时、网络异常、空响应）时
 * 按配置顺序尝试 app.model.fallbacks 中的备用模型，全部失败才抛出 ModelCallException。
 * 手动模式：通过 {@link ModelRouteRegistry#switchTo(String)} 选定某个模型后，仅调用该模型，不自动切换备用。
 */
@Component
@RequiredArgsConstructor
public class ConfigurableModelClient implements ReportModelClient {

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final ModelRouteRegistry routeRegistry;

    @Override
    public String generate(String systemPrompt, String userPayload) {
        return generateWithMeta(systemPrompt, userPayload).content();
    }

    @Override
    public ModelCallResult generateWithMeta(String systemPrompt, String userPayload) {
        AppProperties.Model model = appProperties.getModel();
        if (!model.isExternalEnabled()) {
            throw new ModelCallException("EXTERNAL_DISABLED", "外部模型调用未启用");
        }
        ModelRouteRegistry.RoutePlan plan = routeRegistry.plan();
        List<ModelRouteRegistry.Route> routes = plan.routes();
        if (routes.isEmpty()) {
            throw new ModelCallException("EXTERNAL_CONFIG_MISSING",
                    plan.configIssues().isEmpty() ? "未配置可用模型" : String.join("；", plan.configIssues()));
        }
        List<String> failures = new ArrayList<>();
        String firstReason = null;
        for (ModelRouteRegistry.Route route : routes) {
            try {
                String content = call(route, systemPrompt, userPayload);
                return new ModelCallResult(content, route.provider(), route.model(), plan.manual());
            } catch (ModelCallException ex) {
                if (firstReason == null) {
                    firstReason = ex.getReason();
                }
                String message = ex.getMessage() == null || ex.getMessage().isBlank() ? ex.getReason() : ex.getMessage();
                if (routes.size() == 1 && plan.configIssues().isEmpty()) {
                    // 仅配置单一可用模型（含手动指定单模型）：保持与既有实现一致的错误文案
                    failures.add(message);
                } else {
                    failures.add(route.displayName() + " 调用失败：" + message);
                }
            }
        }
        throw new ModelCallException(firstReason == null ? "MODEL_ERROR" : firstReason, String.join("；", failures));
    }

    private String call(ModelRouteRegistry.Route route, String systemPrompt, String userPayload) {
        int timeoutSeconds = Math.max(1, route.timeoutSeconds());
        String endpoint = route.baseUrl().replaceAll("/+$", "") + "/chat/completions";
        try {
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(timeoutSeconds))
                    .build();
            Map<String, Object> body = Map.of(
                    "model", route.model(),
                    "temperature", 0,
                    "stream", false,
                    "messages", List.of(
                            Map.of("role", "system", "content", systemPrompt),
                            Map.of("role", "user", "content", userPayload)));
            String json = objectMapper.writeValueAsString(body);
            HttpRequest request = HttpRequest.newBuilder(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(timeoutSeconds))
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .header("Authorization", "Bearer " + route.apiKey())
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ModelCallException("HTTP_ERROR", "模型服务返回 HTTP " + response.statusCode());
            }
            JsonNode root = objectMapper.readTree(response.body());
            JsonNode content = root.path("choices").path(0).path("message").path("content");
            if (!content.isTextual() || content.asText().isBlank()) {
                throw new ModelCallException("EMPTY_RESPONSE", "模型返回内容为空");
            }
            return content.asText();
        } catch (ModelCallException ex) {
            throw ex;
        } catch (HttpTimeoutException ex) {
            throw new ModelCallException("TIMEOUT", "模型调用超时", ex);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new ModelCallException("TIMEOUT", "模型调用被中断", ex);
        } catch (java.io.IOException ex) {
            throw new ModelCallException("NETWORK_ERROR", "模型服务网络异常", ex);
        } catch (Exception ex) {
            throw new ModelCallException("NETWORK_ERROR", "模型调用失败：" + ex.getClass().getSimpleName(), ex);
        }
    }
}