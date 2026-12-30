package com.healthcheck.ext;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.ext.service.ExtLlmRouterService;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 管理端「小析 AI 助手」启停与模型接入验收：
 * 权限边界、总开关默认启用、指定模型渠道探测与双 BIZ 路由、切回全局默认清除路由且重启回放不复活、
 * 非法/停用/不健康渠道校验不产生半更新、停用后学生端接口 403 而天气/日报不受影响、审计无敏感字段。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ExtAssistantAdminIntegrationTest {

    private static final String CSRF = "X-XSRF-TOKEN";
    private static final String DEMO_PASSWORD = "Demo@1234";
    private static final String ASSISTANT = "/api/v1/ext/assistant";
    private static final String ADMIN = "/api/v1/ext/admin";
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final AtomicInteger LLM_CALLS = new AtomicInteger();
    private static volatile String lastModelRequest = "";
    private static volatile boolean failProbe = false;

    private static HttpServer mockServer;
    private static int mockPort;

    static {
        try {
            mockServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            mockPort = mockServer.getAddress().getPort();
            mockServer.createContext("/v1/chat/completions", ExtAssistantAdminIntegrationTest::handleLlm);
            mockServer.start();
        } catch (IOException ex) {
            throw new ExceptionInInitializerError(ex);
        }
    }

    @AfterAll
    static void stopMockServer() {
        if (mockServer != null) {
            mockServer.stop(0);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("app.ext-v2.enabled", () -> "true");
        registry.add("app.ext-v2.bootstrap-from-env", () -> "false");
        registry.add("app.ext-v2.crypto-key", () -> "test-assistant-admin-secret-key-123456");
        registry.add("app.ext-v2.total-budget-ms", () -> "10000");
        registry.add("app.ext-v2.allow-private-endpoints", () -> "true");
        registry.add("app.growth.enabled", () -> "true");
        registry.add("app.ext-v2.amap.api-key", () -> "");
        registry.add("spring.flyway.clean-on-validation-error", () -> "true");
    }

    private static void handleLlm(HttpExchange exchange) throws IOException {
        String reqBody = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        lastModelRequest = reqBody;
        LLM_CALLS.incrementAndGet();
        try {
            JsonNode req = MAPPER.readTree(reqBody);
            boolean probe = req.has("max_tokens")
                    || req.path("messages").path(0).path("content").asText("").contains("连通性探针");
            if (probe && failProbe) {
                sendJson(exchange, 503, "{\"error\":{\"message\":\"mock probe unavailable\"}}");
                return;
            }
            boolean chat = req.toString().contains("对话问答助手");
            String content;
            if (probe) {
                content = "OK";
            } else if (chat) {
                content = "{\"reply\":\"建议按今天的待执行课次先热身，再完成 50 米跑起跑练习，运动后及时补水。\"}";
            } else {
                content = "{\"hint\":\"近几天记录有波动，先放慢节奏、注意补水与休息。\"}";
            }
            ObjectNode resp = MAPPER.createObjectNode();
            resp.put("model", "assistant-admin-mock");
            resp.putArray("choices").addObject().putObject("message")
                    .put("role", "assistant").put("content", content);
            sendJson(exchange, 200, resp.toString());
        } catch (Exception ex) {
            sendJson(exchange, 500, "{\"error\":{\"message\":\"mock handler error\"}}");
        }
    }

    private static void sendJson(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json;charset=UTF-8");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private ExtLlmRouterService router;
    @Autowired
    private Clock clock;

    private Session admin;
    private Session student;
    private long primaryId;
    private long altId;

    private record Session(MockHttpSession session, String csrf) {
    }

    @BeforeAll
    void seed() throws Exception {
        flyway.clean();
        flyway.migrate();
        LocalDate today = LocalDate.now(clock);
        LocalDate weekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));

        jdbc.update("INSERT INTO tests (id, batch_id, student_id, revision, group_code, rule_set_id, status, "
                + "attempt_type, is_current, total) VALUES (9001, 1, 4, 1, 'DEMO', 1, 'PUBLISHED', 'REGULAR', 1, 80.0)");
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, points, contribution) VALUES "
                + "(9001, 'run50', 9.10, 's', 70.00, 28.0000), (9001, 'jump', 170.00, 'cm', 70.00, 42.0000)");
        jdbc.update("INSERT INTO growth_plans (id, student_id, test_id, test_revision, batch_id, week_start, "
                + "goal_item_code, goal_item_name, status, strategy_version, source_revision, version, confirmed_at) "
                + "VALUES (9001, 4, 9001, 1, 1, ?, 'run50', '50 米跑', 'ACTIVE', 'test-v1', 'test-src', 1, NOW(3))",
                weekStart);
        String snapshot = "{\"name\":\"起跑反应练习\",\"category\":\"速度\"}";
        jdbc.update("INSERT INTO plan_sessions (id, plan_id, session_date, week_day, slot, start_time, template_id, "
                        + "template_code, template_version, template_snapshot, duration_minutes, intensity_low, "
                        + "intensity_high, reason, status) VALUES (9001, 9001, ?, 1, 'MORNING', '07:30:00', 1, "
                        + "'SPRINT_STARTS', 1, ?, 15, 4, 6, '测试课次', 'SCHEDULED')",
                today, snapshot);
        for (String purpose : new String[]{"PROFILE", "TRAINING", "NUTRITION"}) {
            jdbc.update("INSERT INTO growth_consents (student_id, purpose, version, status, granted_at) "
                    + "VALUES (4, ?, 'v1', 'ACTIVE', NOW(3))", purpose);
        }

        admin = login("admin");
        student = login("student_a");
    }

    @Test
    @Order(1)
    @DisplayName("权限边界、初始默认配置与渠道敏感字段裁剪")
    void rbacAndInitialConfig() throws Exception {
        expectError(mockMvc.perform(get(ADMIN + "/assistant/config")).andReturn(), 401, "UNAUTHORIZED");
        expectError(doGet(student, ADMIN + "/assistant/config"), 403, "FORBIDDEN");
        expectError(mockMvc.perform(get(ASSISTANT + "/status")).andReturn(), 401, "UNAUTHORIZED");

        JsonNode createdAt = expectOk(doPost(admin, ADMIN + "/providers", providerPayload(
                "assistant_primary", "小析主渠道", "assistant-primary", "sk-assistant-secret-primary")));
        primaryId = createdAt.path("id").asLong();
        JsonNode altCreated = expectOk(doPost(admin, ADMIN + "/providers", providerPayload(
                "assistant_alt", "全局备用", "assistant-alt", "sk-assistant-secret-alt")));
        altId = altCreated.path("id").asLong();
        assertThat(primaryId).isPositive();
        assertThat(altId).isPositive();

        JsonNode initial = expectOk(doGet(admin, ADMIN + "/assistant/config"));
        assertThat(initial.path("enabled").asBoolean()).isTrue();
        assertThat(initial.path("aiEnabled").asBoolean()).isTrue();
        assertThat(initial.path("modelMode").asText()).isEqualTo("GLOBAL");
        assertThat(initial.path("providerId").isNull()).isTrue();
        assertThat(initial.path("providers")).hasSize(2);
        assertProvidersTrimmed(initial);
        String raw = initial.toString();
        assertThat(raw).doesNotContain("baseUrl", "apiKey", "apiKeyMasked", "sk-assistant-secret", "127.0.0.1");

        JsonNode statusBeforeDefault = expectOk(doGet(student, ASSISTANT + "/status"));
        assertThat(statusBeforeDefault.path("enabled").asBoolean()).isTrue();
        assertThat(statusBeforeDefault.path("aiEnabled").asBoolean()).isTrue();
        assertThat(statusBeforeDefault.path("modelMode").asText()).isEqualTo("GLOBAL");
        assertThat(statusBeforeDefault.path("modelLabel").asText()).contains("小析主渠道", "assistant-primary");

        expectOk(doPost(admin, ADMIN + "/providers/" + primaryId + "/probe", null));
        expectOk(doPost(admin, ADMIN + "/providers/" + primaryId + "/default", null));

        JsonNode withDefault = expectOk(doGet(admin, ADMIN + "/assistant/config"));
        assertThat(withDefault.path("enabled").asBoolean()).isTrue();
        assertThat(withDefault.path("modelMode").asText()).isEqualTo("GLOBAL");
        assertThat(withDefault.path("effectiveSource").asText()).isEqualTo("GLOBAL_DEFAULT");
        assertThat(withDefault.path("effectiveModelLabel").asText()).isEqualTo("小析主渠道 · assistant-primary");
    }

    @Test
    @Order(2)
    @DisplayName("指定未探测渠道会触发探测，写入两条 BIZ 路由并真实用于问答，不影响其它业务路由")
    void saveSpecificProviderRoutesBothBizTypes() throws Exception {
        // 其它业务路由先切到主渠道，后续小析配置不得影响它
        expectOk(doPost(admin, ADMIN + "/routes/switch", map(
                "scopeType", "BIZ", "scopeValue", "REPORT_EXPLAIN", "providerId", primaryId)));

        int callsBefore = LLM_CALLS.get();
        JsonNode saved = expectOk(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "SPECIFIC", "providerId", altId)));
        assertThat(saved.path("enabled").asBoolean()).isTrue();
        assertThat(saved.path("modelMode").asText()).isEqualTo("SPECIFIC");
        assertThat(saved.path("providerId").asLong()).isEqualTo(altId);
        assertThat(saved.path("effectiveModelLabel").asText()).isEqualTo("全局备用 · assistant-alt");
        assertThat(saved.path("effectiveSource").asText()).isEqualTo("SPECIFIC");
        assertThat(LLM_CALLS.get()).as("UNKNOWN 渠道保存前应触发探测").isGreaterThan(callsBefore);
        assertProvidersTrimmed(saved);
        assertThat(saved.toString()).doesNotContain("baseUrl", "apiKey", "sk-assistant-secret");

        JsonNode console = expectOk(doGet(admin, ADMIN + "/console"));
        JsonNode chatRoute = findRoute(console.path("routes"), "BIZ", "ASSISTANT_CHAT");
        JsonNode moodRoute = findRoute(console.path("routes"), "BIZ", "ASSISTANT_MOOD_HINT");
        assertThat(chatRoute).isNotNull();
        assertThat(moodRoute).isNotNull();
        assertThat(chatRoute.path("providerId").asLong()).isEqualTo(altId);
        assertThat(moodRoute.path("providerId").asLong()).isEqualTo(altId);
        JsonNode reportRoute = findRoute(console.path("routes"), "BIZ", "REPORT_EXPLAIN");
        assertThat(reportRoute).isNotNull();
        assertThat(reportRoute.path("providerId").asLong()).isEqualTo(primaryId);
        assertThat(findDefaultProvider(console.path("providers")).path("id").asLong()).isEqualTo(primaryId);

        JsonNode status = expectOk(doGet(student, ASSISTANT + "/status"));
        assertThat(status.path("enabled").asBoolean()).isTrue();
        assertThat(status.path("modelMode").asText()).isEqualTo("SPECIFIC");
        assertThat(status.path("modelLabel").asText()).isEqualTo("全局备用 · assistant-alt");

        // 真实调用问答与状态参考：模型请求应落到 alt 渠道模型
        JsonNode chat = expectOk(doPost(student, ASSISTANT + "/chat", map("message", "今天训练怎么安排")));
        assertThat(chat.path("reply").asText()).isNotBlank();
        assertThat(lastModelRequest).contains("assistant-alt").doesNotContain("assistant-primary");
        expectOk(doPost(student, ASSISTANT + "/mood-hint", map("moodTag", "疲惫")));
        assertThat(lastModelRequest).contains("assistant-alt");
    }

    @Test
    @Order(3)
    @DisplayName("切回跟随全局默认会清除小析路由，且重启日志回放不会复活旧路由；其它 BIZ 路由保持不变")
    void globalClearsRoutesAndSurvivesReplay() throws Exception {
        JsonNode saved = expectOk(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "GLOBAL", "providerId", null)));
        assertThat(saved.path("modelMode").asText()).isEqualTo("GLOBAL");
        assertThat(saved.path("providerId").isNull()).isTrue();
        assertThat(saved.path("effectiveSource").asText()).isEqualTo("GLOBAL_DEFAULT");
        assertThat(saved.path("effectiveModelLabel").asText()).isEqualTo("小析主渠道 · assistant-primary");

        JsonNode console = expectOk(doGet(admin, ADMIN + "/console"));
        assertThat(findRoute(console.path("routes"), "BIZ", "ASSISTANT_CHAT")).isNull();
        assertThat(findRoute(console.path("routes"), "BIZ", "ASSISTANT_MOOD_HINT")).isNull();
        assertThat(findRoute(console.path("routes"), "BIZ", "REPORT_EXPLAIN").path("providerId").asLong())
                .isEqualTo(primaryId);

        // 模拟服务重启：仅从 ext_llm_switch_log 回放，不应被更早的 SPECIFIC 路由日志恢复
        router.rebuildRoutesFromLogs();
        assertThat(router.routeProviderId("BIZ", "ASSISTANT_CHAT")).isNull();
        assertThat(router.routeProviderId("BIZ", "ASSISTANT_MOOD_HINT")).isNull();
        assertThat(router.routeProviderId("BIZ", "REPORT_EXPLAIN")).isEqualTo(primaryId);
        JsonNode afterReplay = expectOk(doGet(admin, ADMIN + "/assistant/config"));
        assertThat(afterReplay.path("modelMode").asText()).isEqualTo("GLOBAL");
        assertThat(afterReplay.path("providerId").isNull()).isTrue();
        assertThat(afterReplay.path("effectiveSource").asText()).isEqualTo("GLOBAL_DEFAULT");

        // 再次指定 SPECIFIC 后重启回放可恢复两条路由
        expectOk(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "SPECIFIC", "providerId", altId)));
        router.rebuildRoutesFromLogs();
        assertThat(router.routeProviderId("BIZ", "ASSISTANT_CHAT")).isEqualTo(altId);
        assertThat(router.routeProviderId("BIZ", "ASSISTANT_MOOD_HINT")).isEqualTo(altId);
    }

    @Test
    @Order(4)
    @DisplayName("非法参数、不存在渠道、停用渠道、探测失败均 422 且不产生半更新")
    void validationFailuresKeepOriginalConfig() throws Exception {
        JsonNode before = expectOk(doGet(admin, ADMIN + "/assistant/config"));
        assertThat(before.path("modelMode").asText()).isEqualTo("SPECIFIC");
        assertThat(before.path("providerId").asLong()).isEqualTo(altId);
        assertThat(before.path("enabled").asBoolean()).isTrue();

        expectError(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "BAD_MODE", "providerId", altId)), 422, "INVALID_ASSISTANT_CONFIG");
        expectError(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "SPECIFIC", "providerId", null)), 422, "INVALID_ASSISTANT_CONFIG");
        expectError(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "SPECIFIC", "providerId", 999999)), 422, "PROVIDER_NOT_FOUND");

        // 停用 alt 渠道后保存应 422，且原开关与路由不变
        Map<String, Object> disableAlt = providerPayload(
                "assistant_alt", "全局备用", "assistant-alt", "");
        disableAlt.put("apiKey", "");
        disableAlt.put("isEnabled", false);
        expectOk(doPut(admin, ADMIN + "/providers/" + altId, disableAlt));
        expectError(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "SPECIFIC", "providerId", altId)), 422, "PROVIDER_DISABLED");
        JsonNode afterDisabledAttempt = expectOk(doGet(admin, ADMIN + "/assistant/config"));
        assertThat(afterDisabledAttempt.path("enabled").asBoolean()).isTrue();
        assertThat(afterDisabledAttempt.path("modelMode").asText()).isEqualTo("SPECIFIC");
        assertThat(afterDisabledAttempt.path("providerId").asLong()).isEqualTo(altId);

        // 重新启用并把健康状态置为 UNKNOWN，探测失败应 422
        Map<String, Object> enableAlt = providerPayload(
                "assistant_alt", "全局备用", "assistant-alt", "");
        enableAlt.put("apiKey", "");
        enableAlt.put("isEnabled", true);
        expectOk(doPut(admin, ADMIN + "/providers/" + altId, enableAlt));
        jdbc.update("UPDATE ext_llm_provider_cfg SET health_status = 'UNKNOWN' WHERE id = ?", altId);
        failProbe = true;
        try {
            expectError(doPut(admin, ADMIN + "/assistant/config", map(
                    "enabled", true, "modelMode", "SPECIFIC", "providerId", altId)), 422, "PROVIDER_UNHEALTHY");
        } finally {
            failProbe = false;
        }
        JsonNode afterProbeFail = expectOk(doGet(admin, ADMIN + "/assistant/config"));
        assertThat(afterProbeFail.path("enabled").asBoolean()).isTrue();
        assertThat(afterProbeFail.path("modelMode").asText()).isEqualTo("SPECIFIC");
        assertThat(afterProbeFail.path("providerId").asLong()).isEqualTo(altId);
        assertThat(router.routeProviderId("BIZ", "REPORT_EXPLAIN")).isEqualTo(primaryId);

        // 探测恢复后重新保存合法渠道成功
        expectOk(doPost(admin, ADMIN + "/providers/" + altId + "/probe", null));
        JsonNode resaved = expectOk(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "SPECIFIC", "providerId", altId)));
        assertThat(resaved.path("effectiveSource").asText()).isEqualTo("SPECIFIC");
        assertThat(resaved.path("providerId").asLong()).isEqualTo(altId);
    }

    @Test
    @Order(5)
    @DisplayName("关闭总开关后学生端隐藏依据/接口 403，天气与每日摘要不受影响；审计无密钥；重开恢复")
    void disableSwitchBlocksAssistantAndAuditSafe() throws Exception {
        JsonNode disabled = expectOk(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", false, "modelMode", "GLOBAL", "providerId", null)));
        assertThat(disabled.path("enabled").asBoolean()).isFalse();
        assertThat(disabled.path("modelMode").asText()).isEqualTo("GLOBAL");

        JsonNode status = expectOk(doGet(student, ASSISTANT + "/status"));
        assertThat(status.path("enabled").asBoolean()).isFalse();
        assertThat(status.path("aiEnabled").asBoolean()).isTrue();
        assertThat(status.path("modelLabel").isNull()).isTrue();
        assertThat(status.path("reason").asText()).contains("停用");

        expectError(doPost(student, ASSISTANT + "/chat", map("message", "今天训练怎么安排")),
                403, "ASSISTANT_DISABLED");
        expectError(doPost(student, ASSISTANT + "/mood-hint", map("moodTag", "疲惫")),
                403, "ASSISTANT_DISABLED");
        // 未受影响接口
        expectOk(doGet(student, ASSISTANT + "/weather"));
        expectOk(doGet(student, ASSISTANT + "/daily-summary"));

        Integer flagRow = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_feature_flag WHERE flag_key = 'V2_ASSISTANT_ENABLED' "
                        + "AND scope_type = 'GLOBAL' AND scope_key = '*' AND enabled = 0", Integer.class);
        assertThat(flagRow).isEqualTo(1);
        Map<String, Object> audit = jdbc.queryForMap(
                "SELECT action, reason FROM audit_logs WHERE action = 'ASSISTANT_CONFIG_UPDATE' "
                        + "ORDER BY id DESC LIMIT 1");
        String reason = String.valueOf(audit.get("reason"));
        assertThat(reason).contains("enabled=false", "modelMode=GLOBAL");
        assertThat(reason).doesNotContain("sk-assistant-secret", "127.0.0.1", "baseUrl", "apiKey");

        JsonNode enabled = expectOk(doPut(admin, ADMIN + "/assistant/config", map(
                "enabled", true, "modelMode", "GLOBAL", "providerId", null)));
        assertThat(enabled.path("enabled").asBoolean()).isTrue();
        JsonNode statusReenabled = expectOk(doGet(student, ASSISTANT + "/status"));
        assertThat(statusReenabled.path("enabled").asBoolean()).isTrue();
        assertThat(statusReenabled.path("reason").isNull()).isTrue();

        JsonNode chat = expectOk(doPost(student, ASSISTANT + "/chat", map("message", "今天训练怎么安排")));
        assertThat(chat.path("reply").asText()).isNotBlank();
        assertThat(lastModelRequest).contains("assistant-primary").doesNotContain("assistant-alt");
        expectOk(doPost(student, ASSISTANT + "/mood-hint", map("moodTag", "疲惫")));
        assertThat(lastModelRequest).contains("assistant-primary");
    }

    private void assertProvidersTrimmed(JsonNode config) {
        Set<String> allowed = Set.of("id", "providerCode", "providerName", "modelName",
                "healthStatus", "priority", "isDefault");
        for (JsonNode provider : config.path("providers")) {
            Set<String> fields = new HashSet<>();
            provider.fieldNames().forEachRemaining(fields::add);
            assertThat(fields).isEqualTo(allowed);
        }
    }

    private static JsonNode findRoute(JsonNode routes, String scopeType, String scopeValue) {
        for (JsonNode route : routes) {
            if (scopeType.equals(route.path("scopeType").asText())
                    && scopeValue.equals(route.path("scopeValue").asText())) {
                return route;
            }
        }
        return null;
    }

    private static JsonNode findDefaultProvider(JsonNode providers) {
        for (JsonNode provider : providers) {
            if (provider.path("isDefault").asBoolean()) {
                return provider;
            }
        }
        return MAPPER.nullNode();
    }

    private Map<String, Object> providerPayload(String code, String name, String model, String apiKey) {
        return map("providerCode", code, "providerName", name,
                "baseUrl", "http://127.0.0.1:" + mockPort + "/v1/", "modelName", model,
                "apiKey", apiKey, "priority", 10, "timeoutMs", 3000, "maxRetries", 0,
                "cbErrorThreshold", 2, "cbWindowSeconds", 60, "cbCooldownSeconds", 5, "isEnabled", true);
    }

    private String json(Object value) throws Exception {
        return MAPPER.writeValueAsString(value);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            m.put(String.valueOf(kv[i]), kv[i + 1]);
        }
        return m;
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).path("token").asText();
    }

    private Session login(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", DEMO_PASSWORD)))).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s", login).isEqualTo(200);
        MockHttpSession authed = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(authed, fetchCsrf(authed));
    }

    private MvcResult doGet(Session s, String path) throws Exception {
        return mockMvc.perform(get(path).session(s.session)).andReturn();
    }

    private MvcResult doPost(Session s, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder b = post(path).session(s.session).header(CSRF, s.csrf);
        if (payload != null) {
            b.contentType(MediaType.APPLICATION_JSON).content(json(payload));
        }
        return mockMvc.perform(b).andReturn();
    }

    private MvcResult doPut(Session s, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder b = put(path).session(s.session).header(CSRF, s.csrf)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload));
        return mockMvc.perform(b).andReturn();
    }

    private JsonNode expectOk(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus())
                .as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);
        return body(r);
    }

    private JsonNode expectError(MvcResult r, int status, String code) throws Exception {
        assertThat(r.getResponse().getStatus())
                .as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(status);
        JsonNode node = body(r);
        if (code != null) {
            assertThat(node.path("code").asText()).isEqualTo(code);
        }
        return node;
    }

    private JsonNode body(MvcResult r) throws Exception {
        return MAPPER.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }
}