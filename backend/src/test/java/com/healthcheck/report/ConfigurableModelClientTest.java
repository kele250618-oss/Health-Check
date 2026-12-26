package com.healthcheck.report;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.config.AppProperties;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 模型路由：主模型失败（如余额不足 HTTP 402）时自动切换备用模型；全部失败才抛出聚合异常。
 */
class ConfigurableModelClientTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private HttpServer server;
    private String baseUrl;

    private final AtomicReference<Integer> primaryStatus = new AtomicReference<>(200);
    private final AtomicReference<String> primaryContent = new AtomicReference<>("{\"from\":\"primary\"}");
    private final AtomicReference<Integer> fallbackStatus = new AtomicReference<>(200);
    private final AtomicReference<String> fallbackContent = new AtomicReference<>("{\"from\":\"fallback\"}");
    private final AtomicReference<String> primaryAuth = new AtomicReference<>();
    private final AtomicReference<String> fallbackAuth = new AtomicReference<>();
    private final AtomicReference<String> primaryModelSent = new AtomicReference<>();
    private final AtomicReference<String> fallbackModelSent = new AtomicReference<>();
    private final AtomicInteger primaryCalls = new AtomicInteger();
    private final AtomicInteger fallbackCalls = new AtomicInteger();

    @BeforeEach
    void setUp() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/primary/chat/completions", exchange -> handle(exchange, primaryStatus, primaryContent,
                primaryAuth, primaryModelSent, primaryCalls));
        server.createContext("/fallback/chat/completions", exchange -> handle(exchange, fallbackStatus, fallbackContent,
                fallbackAuth, fallbackModelSent, fallbackCalls));
        server.start();
        baseUrl = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterEach
    void tearDown() {
        if (server != null) {
            server.stop(0);
        }
    }

    private void handle(HttpExchange exchange, AtomicReference<Integer> status, AtomicReference<String> content,
                        AtomicReference<String> auth, AtomicReference<String> modelSent, AtomicInteger counter)
            throws IOException {
        counter.incrementAndGet();
        auth.set(exchange.getRequestHeaders().getFirst("Authorization"));
        String requestBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        JsonNode parsed = objectMapper.readTree(requestBody);
        modelSent.set(parsed.path("model").asText());
        int code = status.get();
        String responseBody;
        if (code >= 200 && code < 300) {
            var root = objectMapper.createObjectNode();
            var choices = root.putArray("choices");
            var message = choices.addObject().putObject("message");
            message.put("role", "assistant");
            message.put("content", content.get());
            responseBody = objectMapper.writeValueAsString(root);
        } else {
            responseBody = "{\"error\":{\"message\":\"insufficient_balance_error\"}}";
        }
        byte[] bytes = responseBody.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
        exchange.sendResponseHeaders(code, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private AppProperties props(boolean externalEnabled) {
        AppProperties properties = new AppProperties();
        AppProperties.Model model = properties.getModel();
        model.setExternalEnabled(externalEnabled);
        model.setBaseUrl(baseUrl + "/primary");
        model.setName("deepseek-flash");
        model.setApiKey("primary-key");
        model.setTimeoutSeconds(5);
        return properties;
    }

    private AppProperties.ProviderConfig fallback(AppProperties properties, boolean enabled) {
        AppProperties.ProviderConfig fallback = new AppProperties.ProviderConfig();
        fallback.setProvider("zhipu");
        fallback.setBaseUrl(baseUrl + "/fallback");
        fallback.setName("glm-5.3-flash");
        fallback.setApiKey("fallback-key");
        fallback.setTimeoutSeconds(5);
        fallback.setEnabled(enabled);
        properties.getModel().getFallbacks().add(fallback);
        return fallback;
    }

    private ConfigurableModelClient client(AppProperties properties) {
        return client(properties, new ModelRouteRegistry(properties));
    }

    private ConfigurableModelClient client(AppProperties properties, ModelRouteRegistry registry) {
        return new ConfigurableModelClient(properties, objectMapper, registry);
    }

    @Test
    @DisplayName("主模型返回 HTTP 402：自动切换备用模型，返回备用模型内容与实际模型信息")
    void primaryInsufficientBalanceRoutesToFallback() {
        primaryStatus.set(402);
        fallbackStatus.set(200);
        AppProperties properties = props(true);
        fallback(properties, true);

        ModelCallResult result = client(properties).generateWithMeta("系统提示", "用户输入");

        assertThat(result.content()).isEqualTo("{\"from\":\"fallback\"}");
        assertThat(result.provider()).isEqualTo("zhipu");
        assertThat(result.modelName()).isEqualTo("glm-5.3-flash");
        assertThat(primaryCalls.get()).isEqualTo(1);
        assertThat(fallbackCalls.get()).isEqualTo(1);
        assertThat(primaryAuth.get()).isEqualTo("Bearer primary-key");
        assertThat(fallbackAuth.get()).isEqualTo("Bearer fallback-key");
        assertThat(primaryModelSent.get()).isEqualTo("deepseek-flash");
        assertThat(fallbackModelSent.get()).isEqualTo("glm-5.3-flash");
    }

    @Test
    @DisplayName("主模型成功时不调用备用模型")
    void primarySuccessDoesNotCallFallback() {
        primaryStatus.set(200);
        AppProperties properties = props(true);
        fallback(properties, true);

        ModelCallResult result = client(properties).generateWithMeta("系统提示", "用户输入");

        assertThat(result.content()).isEqualTo("{\"from\":\"primary\"}");
        assertThat(result.modelName()).isEqualTo("deepseek-flash");
        assertThat(fallbackCalls.get()).isZero();
    }

    @Test
    @DisplayName("主模型与备用模型均失败：抛出聚合异常，保留首个失败原因并列出各模型失败信息")
    void allProvidersFailThrowsAggregatedError() {
        primaryStatus.set(402);
        fallbackStatus.set(500);
        AppProperties properties = props(true);
        fallback(properties, true);

        assertThatThrownBy(() -> client(properties).generate("系统提示", "用户输入"))
                .isInstanceOfSatisfying(ModelCallException.class, ex -> {
                    assertThat(ex.getReason()).isEqualTo("HTTP_ERROR");
                    assertThat(ex.getMessage()).contains("deepseek-flash").contains("HTTP 402")
                            .contains("glm-5.3-flash").contains("zhipu").contains("HTTP 500");
                });
    }

    @Test
    @DisplayName("备用模型关闭：只调用主模型，失败文案与既有实现一致")
    void fallbackDisabledKeepsSingleModelError() {
        primaryStatus.set(402);
        AppProperties properties = props(true);
        fallback(properties, false);

        assertThatThrownBy(() -> client(properties).generate("系统提示", "用户输入"))
                .isInstanceOfSatisfying(ModelCallException.class, ex -> {
                    assertThat(ex.getReason()).isEqualTo("HTTP_ERROR");
                    assertThat(ex.getMessage()).isEqualTo("模型服务返回 HTTP 402");
                });
        assertThat(fallbackCalls.get()).isZero();
    }

    @Test
    @DisplayName("主模型缺少密钥但备用模型配置完整：跳过主模型并由备用模型完成")
    void missingPrimaryKeyStillRoutesToFallback() {
        primaryStatus.set(402);
        AppProperties properties = props(true);
        properties.getModel().setApiKey("");
        fallback(properties, true);

        ModelCallResult result = client(properties).generateWithMeta("系统提示", "用户输入");

        assertThat(result.modelName()).isEqualTo("glm-5.3-flash");
        assertThat(primaryCalls.get()).isZero();
        assertThat(fallbackCalls.get()).isEqualTo(1);
    }

    @Test
    @DisplayName("外部模型关闭：不发起任何网络请求")
    void externalDisabledDoesNotCallAnyProvider() {
        AppProperties properties = props(false);
        fallback(properties, true);

        assertThatThrownBy(() -> client(properties).generate("系统提示", "用户输入"))
                .isInstanceOfSatisfying(ModelCallException.class, ex -> {
                    assertThat(ex.getReason()).isEqualTo("EXTERNAL_DISABLED");
                });
        assertThat(primaryCalls.get()).isZero();
        assertThat(fallbackCalls.get()).isZero();
    }

    @Test
    @DisplayName("手动切换到备用模型：即使主模型可用也只调用所选模型，结果标记 manual")
    void manualSwitchToFallbackOnlyCallsSelectedModel() {
        primaryStatus.set(200);
        fallbackStatus.set(200);
        AppProperties properties = props(true);
        fallback(properties, true);
        ModelRouteRegistry registry = new ModelRouteRegistry(properties);

        ModelRouteRegistry.StateView state = registry.switchTo("zhipu:glm-5.3-flash");

        assertThat(state.mode()).isEqualTo("MANUAL");
        assertThat(state.selectedKey()).isEqualTo("zhipu:glm-5.3-flash");
        assertThat(state.effectiveOrder()).containsExactly("glm-5.3-flash");
        assertThat(state.currentLabel()).contains("手动指定").contains("glm-5.3-flash");
        assertThat(state.options()).extracting(ModelRouteRegistry.OptionView::key)
                .containsExactly("auto", "primary", "zhipu:glm-5.3-flash");
        assertThat(state.options().get(2).label()).isEqualTo("glm-5.3-flash（智谱 · 备用模型）");

        ModelCallResult result = client(properties, registry).generateWithMeta("系统提示", "用户输入");

        assertThat(result.content()).isEqualTo("{\"from\":\"fallback\"}");
        assertThat(result.provider()).isEqualTo("zhipu");
        assertThat(result.modelName()).isEqualTo("glm-5.3-flash");
        assertThat(result.manual()).isTrue();
        assertThat(primaryCalls.get()).isZero();
        assertThat(fallbackCalls.get()).isEqualTo(1);
    }

    @Test
    @DisplayName("手动切换到主模型：主模型失败不回退备用模型，直接抛出单模型错误")
    void manualPrimaryFailureDoesNotFallBack() {
        primaryStatus.set(402);
        fallbackStatus.set(200);
        AppProperties properties = props(true);
        fallback(properties, true);
        ModelRouteRegistry registry = new ModelRouteRegistry(properties);
        registry.switchTo("primary");

        assertThatThrownBy(() -> client(properties, registry).generateWithMeta("系统提示", "用户输入"))
                .isInstanceOfSatisfying(ModelCallException.class, ex -> {
                    assertThat(ex.getReason()).isEqualTo("HTTP_ERROR");
                    assertThat(ex.getMessage()).isEqualTo("模型服务返回 HTTP 402");
                });
        assertThat(primaryCalls.get()).isEqualTo(1);
        assertThat(fallbackCalls.get()).isZero();
    }

    @Test
    @DisplayName("手动切换后恢复自动路由：立即恢复主模型优先，主成功时不调用备用模型")
    void switchBackToAutoRestoresPrimaryFirst() {
        primaryStatus.set(200);
        AppProperties properties = props(true);
        fallback(properties, true);
        ModelRouteRegistry registry = new ModelRouteRegistry(properties);
        registry.switchTo("zhipu:glm-5.3-flash");
        ModelRouteRegistry.StateView state = registry.switchTo("auto");

        assertThat(state.mode()).isEqualTo("AUTO");
        assertThat(state.selectedKey()).isNull();
        assertThat(state.effectiveOrder()).containsExactly("deepseek-flash", "glm-5.3-flash");
        ModelCallResult result = client(properties, registry).generateWithMeta("系统提示", "用户输入");
        assertThat(result.content()).isEqualTo("{\"from\":\"primary\"}");
        assertThat(result.manual()).isFalse();
        assertThat(primaryCalls.get()).isEqualTo(1);
        assertThat(fallbackCalls.get()).isZero();
    }

    @Test
    @DisplayName("手动切换未知模型：拒绝并保持原有选择")
    void unknownModelKeyRejectedAndSelectionKept() {
        AppProperties properties = props(true);
        fallback(properties, true);
        ModelRouteRegistry registry = new ModelRouteRegistry(properties);
        registry.switchTo("zhipu:glm-5.3-flash");

        assertThatThrownBy(() -> registry.switchTo("no-such-model"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("未知或不可用");
        ModelRouteRegistry.StateView state = registry.state();
        assertThat(state.mode()).isEqualTo("MANUAL");
        assertThat(state.selectedKey()).isEqualTo("zhipu:glm-5.3-flash");
    }
}