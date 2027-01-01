package com.healthcheck.ext;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.config.AppProperties;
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
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * V2.0 扩展端到端验收（独立测试库 health_check_test + Flyway clean/migrate + MockMvc + 本地 Mock LLM/高德服务）。
 * 覆盖 F1~F10：分层报告与冲突/回退、综合素质评价、健康筛查门控与处方复核、营养区间、高德缓存与占位图、
 * 管理端 Provider 加密/探测/默认/路由/热切换/恢复与超管 RBAC。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ExtV2IntegrationTest {

    private static final String CSRF = "X-XSRF-TOKEN";
    private static final String DEMO_PASSWORD = "Demo@1234";
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private static HttpServer mockServer;
    private static int mockPort;
    private static volatile String deepseekMode = "NORMAL";
    private static volatile String zhipuMode = "NORMAL";
    private static volatile String amapMode = "NORMAL";
    private static volatile boolean forceWrongScore = false;
    private static volatile String lastAmapQuery = "";
    private static volatile int modelCallCount = 0;

    static {
        try {
            mockServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            mockPort = mockServer.getAddress().getPort();
            mockServer.createContext("/deepseek/v1/chat/completions", ex -> handleModel(ex, "deepseek"));
            mockServer.createContext("/zhipu/v4/chat/completions", ex -> handleModel(ex, "zhipu"));
            mockServer.createContext("/amap", ExtV2IntegrationTest::handleAmap);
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
    static void extProperties(DynamicPropertyRegistry registry) {
        registry.add("app.ext-v2.enabled", () -> "true");
        registry.add("app.ext-v2.bootstrap-from-env", () -> "false");
        registry.add("app.ext-v2.crypto-key", () -> "test-ext-v2-secret-key-1234567890");
        registry.add("app.ext-v2.total-budget-ms", () -> "10000");
        registry.add("app.ext-v2.allow-private-endpoints", () -> "true");
        registry.add("app.ext-v2.amap.api-key", () -> "mock-amap-key");
        registry.add("app.ext-v2.amap.base-url", () -> "http://127.0.0.1:" + mockPort + "/amap");
        registry.add("app.ext-v2.flag-cache-ttl-ms", () -> "120");
        registry.add("app.growth.enabled", () -> "false");
        registry.add("spring.flyway.clean-on-validation-error", () -> "true");
    }

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private AppProperties appProperties;

    private Session admin, teacher1, teacher2, studentA;
    private long deepseekId, zhipuId;

    // ==================== Mock 服务 ====================

    private static void handleModel(HttpExchange exchange, String provider) throws IOException {
        String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        String mode = "deepseek".equals(provider) ? deepseekMode : zhipuMode;
        if ("FAIL503".equals(mode)) {
            sendJson(exchange, 503, "{\"error\":{\"message\":\"mock provider unavailable\"}}");
            return;
        }
        modelCallCount++;
        try {
            JsonNode req = MAPPER.readTree(body);
            String model = req.path("model").asText(provider + "-mock");
            String system = req.path("messages").path(0).path("content").asText("");
            String user = req.path("messages").path(1).path("content").asText("");
            boolean probe = req.has("max_tokens") || system.contains("连通性探针");
            String content = probe ? "OK" : buildModelContent(user);
            ObjectNode resp = MAPPER.createObjectNode();
            resp.put("model", model + "-mock");
            ObjectNode message = resp.putArray("choices").addObject().putObject("message");
            message.put("role", "assistant");
            message.put("content", content);
            sendJson(exchange, 200, resp.toString());
        } catch (Exception ex) {
            sendJson(exchange, 500, "{\"error\":{\"message\":\"mock handler error\"}}");
        }
    }

    private static String buildModelContent(String userContent) throws Exception {
        JsonNode payload = MAPPER.readTree(userContent);
        if (payload.has("screeningLevel")) {
            return buildFittResponse(payload);
        }
        if (payload.has("qualityInputs")) {
            return buildQualityResponse(payload);
        }
        if (payload.has("snapshotVersion")) {
            return buildReportResponse(payload);
        }
        if (payload.has("energyKcal") && payload.has("proteinG")) {
            return buildNutritionResponse(payload);
        }
        throw new IllegalStateException("unknown model payload");
    }

    private static String buildReportResponse(JsonNode snapshot) throws Exception {
        JsonNode items = snapshot.path("items");
        JsonNode first = items.isArray() && !items.isEmpty() ? items.get(0) : null;
        String code = first == null ? "TOTAL" : first.path("itemCode").asText("TOTAL");
        BigDecimal points = first == null ? BigDecimal.ZERO : new BigDecimal(first.path("points").asText("0"));
        if (forceWrongScore) {
            points = points.add(new BigDecimal("10"));
        }
        BigDecimal total = new BigDecimal(snapshot.path("total").asText("0"));
        ObjectNode advice = MAPPER.createObjectNode();
        advice.put("summary", "本次体测规则总分 " + total.stripTrailingZeros().toPlainString()
                + " 分，以下解读仅依据脱敏实测与规则结果，重点围绕薄弱项目提供参考性说明，具体安排以体育教师判断为准。");
        advice.putArray("strengths").add("已测项目得分以规则评分结果为准，优势项目可作为后续锻炼的兴趣切入点");
        advice.putArray("suggestions").add("建议在体育教师指导和健康筛查前提下，围绕薄弱项目安排循序渐进的练习，并保证休息与恢复。");
        ArrayNode claims = advice.putArray("numericClaims");
        ObjectNode c1 = claims.addObject();
        c1.put("itemCode", code);
        c1.put("points", points);
        ObjectNode c2 = claims.addObject();
        c2.put("itemCode", "TOTAL");
        c2.put("points", total);
        return MAPPER.writeValueAsString(advice);
    }

    private static String buildQualityResponse(JsonNode payload) throws Exception {
        BigDecimal total = new BigDecimal(payload.path("total").asText("0"));
        ObjectNode out = MAPPER.createObjectNode();
        out.put("summary", "结合本次体测规则结果与自报的锻炼打卡、劳动实践情况，可以看到持续参与和愿意自我观察的基础，后续可在教师支持下稳步形成规律锻炼习惯。");
        out.putArray("strengths").add("能够完成体质健康测试并记录日常锻炼与劳动实践情况");
        out.putArray("growthDirections").add("在体育教师或辅导员支持下，围绕薄弱项目制定循序渐进的锻炼目标");
        out.put("boundaryNote", "本评价仅供综合素质评价参考，不作为评价结论，不构成心理或医疗诊断。");
        ObjectNode claim = out.putArray("numericClaims").addObject();
        claim.put("itemCode", "TOTAL");
        claim.put("points", total);
        return MAPPER.writeValueAsString(out);
    }

    private static String buildFittResponse(JsonNode payload) throws Exception {
        String level = payload.path("screeningLevel").asText("LOW");
        JsonNode snapshot = payload.path("snapshot");
        List<String> focus = new ArrayList<>();
        JsonNode weakness = snapshot.path("weaknessItems");
        if (weakness.isArray()) {
            for (JsonNode w : weakness) {
                if (focus.size() < 2) {
                    focus.add(w.asText());
                }
            }
        }
        if (focus.isEmpty() && snapshot.path("items").isArray() && !snapshot.path("items").isEmpty()) {
            focus.add(snapshot.path("items").get(0).path("itemCode").asText("run50"));
        }
        ObjectNode out = MAPPER.createObjectNode();
        ArrayNode focusArr = out.putArray("focusItems");
        focus.forEach(focusArr::add);
        boolean medium = "MEDIUM".equals(level);
        ObjectNode frequency = out.putObject("frequency");
        frequency.put("sessionsPerWeek", 3);
        frequency.put("note", "从每周三次开始，适应后由体育教师评估调整");
        ObjectNode intensity = out.putObject("intensity");
        intensity.put("rpeLow", 2);
        intensity.put("rpeHigh", medium ? 4 : 5);
        intensity.put("note", "以运动中能正常对话为宜，避免高强度");
        ObjectNode time = out.putObject("time");
        time.put("minutesLow", medium ? 15 : 20);
        time.put("minutesHigh", medium ? 30 : 35);
        time.put("note", "包含热身与放松时间");
        ObjectNode type = out.putObject("type");
        type.putArray("aerobic").add("快走");
        type.putArray("strength").add("徒手深蹲");
        type.putArray("flexibility").add("拉伸");
        ObjectNode volume = out.putObject("volume");
        volume.put("weeklyMinutesLow", 45);
        volume.put("weeklyMinutesHigh", medium ? 90 : 105);
        volume.put("note", "先稳定频次与单次时长，保持规律");
        ObjectNode progression = out.putObject("progression");
        progression.put("note", "至少四周内保持当前范围，不自动加量，调整须经体育教师复核");
        out.putArray("safety").add("如出现胸痛、头晕、心悸、呼吸困难或关节疼痛，立即停止并报告体育教师");
        return MAPPER.writeValueAsString(out);
    }

    private static String buildNutritionResponse(JsonNode target) throws Exception {
        int eLow = target.path("energyKcal").path("low").asInt();
        int eHigh = target.path("energyKcal").path("high").asInt();
        double pLow = target.path("proteinG").path("low").asDouble();
        double pHigh = target.path("proteinG").path("high").asDouble();
        double fLow = target.path("fatG").path("low").asDouble();
        double fHigh = target.path("fatG").path("high").asDouble();
        double cLow = target.path("carbG").path("low").asDouble();
        double cHigh = target.path("carbG").path("high").asDouble();
        int energy = (int) Math.round((eLow + eHigh) / 2.0);
        double protein = clamp(round1((pLow + pHigh) / 2.0), pLow, pHigh);
        double fat = clamp(round1((fLow + fHigh) / 2.0), fLow, fHigh);
        double carb = clamp(round1((cLow + cHigh) / 2.0), cLow, cHigh);
        int bE = (int) Math.round(energy * 0.30);
        int lE = (int) Math.round(energy * 0.40);
        int dE = energy - bE - lE;
        double bP = round1(protein * 0.30);
        double lP = round1(protein * 0.40);
        double dP = round1(protein - bP - lP);
        double bF = round1(fat * 0.30);
        double lF = round1(fat * 0.40);
        double dF = round1(fat - bF - lF);
        double bC = round1(carb * 0.30);
        double lC = round1(carb * 0.40);
        double dC = round1(carb - bC - lC);
        ObjectNode out = MAPPER.createObjectNode();
        ArrayNode meals = out.putArray("meals");
        addMockMeal(meals, "早餐", bE, bP, bF, bC);
        addMockMeal(meals, "午餐", lE, lP, lF, lC);
        addMockMeal(meals, "晚餐", dE, dP, dF, dC);
        ObjectNode total = out.putObject("total");
        total.put("energyKcal", energy);
        total.put("proteinG", protein);
        total.put("fatG", fat);
        total.put("carbG", carb);
        ArrayNode tips = out.putArray("tips");
        tips.add("食物份量按食堂供应调整，训练日注意补水。");
        tips.add("特殊健康状况以医嘱为准。");
        return MAPPER.writeValueAsString(out);
    }

    private static void addMockMeal(ArrayNode meals, String name, int e, double p, double f, double c) {
        ObjectNode meal = meals.addObject();
        meal.put("name", name);
        meal.put("energyKcal", e);
        meal.put("proteinG", p);
        meal.put("fatG", f);
        meal.put("carbG", c);
        meal.putArray("foods").add("主食1份").add("蛋白质食物1份").add("蔬菜1份");
    }

    private static void handleAmap(HttpExchange exchange) throws IOException {
        String query = exchange.getRequestURI().getRawQuery();
        lastAmapQuery = query == null ? "" : query;
        if ("FAIL".equals(amapMode)) {
            sendJson(exchange, 500, "{\"status\":\"0\",\"info\":\"MOCK_AMAP_FAIL\"}");
            return;
        }
        String json = """
                {"status":"1","info":"OK","pois":[
                  {"id":"B0TEST001","name":"测试篮球馆","type":"体育休闲服务;运动场馆;篮球场","typecode":"080104",
                   "pname":"福建省","cityname":"福州市","adname":"仓山区",
                   "address":"测试路1号","location":"119.401000,26.081000","distance":"150",
                   "photos":[{"url":"https://img.example.com/basketball.jpg"}]},
                  {"id":"B0TEST002","name":"测试体育中心","type":"体育休闲服务;运动场馆;体育场馆","typecode":"080100",
                   "pname":"福建省","cityname":"福州市","adname":"仓山区",
                   "address":"测试路2号","location":"119.402000,26.082000","distance":"300","photos":[]}
                ]}
                """;
        sendJson(exchange, 200, json);
    }

    private static void sendJson(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    private static double clamp(double v, double low, double high) {
        return Math.max(low, Math.min(high, v));
    }

    private static double round1(double v) {
        return BigDecimal.valueOf(v).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    // ==================== 会话与请求工具 ====================

    private record Session(MockHttpSession session, String csrf) {
    }

    private JsonNode body(MvcResult result) throws Exception {
        return MAPPER.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private String json(Object value) throws Exception {
        return MAPPER.writeValueAsString(value);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).get("token").asText();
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
        return mockMvc.perform(put(path).session(s.session).header(CSRF, s.csrf)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload))).andReturn();
    }

    private JsonNode expectOk(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus()).as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);
        return body(r);
    }

    private JsonNode expectError(MvcResult r, int status, String code) throws Exception {
        assertThat(r.getResponse().getStatus()).as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(status);
        JsonNode node = body(r);
        assertThat(node.path("code").asText()).isEqualTo(code);
        return node;
    }

    private Map<String, Object> screeningLow() {
        Map<String, Object> s = new LinkedHashMap<>();
        for (String field : List.of("chestPainOrDizziness", "cardioCerebrovascularDisease", "uncontrolledHypertension",
                "recentSurgeryOrFracture", "pregnancyOrPostpartum", "severeAsthmaOrBreathless", "infectiousOrFever",
                "otherHighRisk", "discomfortDuringExercise", "chronicDiseaseOrMedication", "recentSedentaryOrFatigue",
                "injuryHistory")) {
            s.put(field, false);
        }
        return s;
    }

    @BeforeAll
    void setUp() throws Exception {
        flyway.clean();
        flyway.migrate();
        jdbc.update("INSERT INTO batches (id, class_id, name, term, rule_set_id, mode, status, created_by) " +
                "VALUES (2, 1, 'V2 测试批次', '2026-2027 学年第一学期', 1, 'DEMO', 'OPEN', 2)");
        jdbc.update("INSERT INTO tests (id, batch_id, student_id, revision, group_code, rule_set_id, status, attempt_type, total, " +
                        "bonus_points, grade, is_current, scored_at, published_at) VALUES " +
                        "(201, 2, 4, 1, 'DEMO', 1, 'PUBLISHED', 'REGULAR', 80.0, 0, '良好', 1, '2026-12-01 10:00:00', '2026-12-01 10:00:00')");
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) " +
                "VALUES (201, 'run50', 8.50, 's', 2, 80.00, 32.0000), (201, 'jump', 190.00, 'cm', 5, 80.00, 48.0000)");
        admin = login("admin");
        teacher1 = login("teacher1");
        teacher2 = login("teacher2");
        studentA = login("student_a");
    }

    // ==================== 用例 ====================

    @Test
    @Order(1)
    @DisplayName("F6/RBAC：非超管不可访问模型管理；学生分层报告初始仅展示实测与规则两层")
    void layeredReportAndAdminRbac() throws Exception {
        expectError(doGet(studentA, "/api/v1/ext/admin/console"), 403, "FORBIDDEN");
        expectError(doGet(teacher1, "/api/v1/ext/admin/console"), 403, "FORBIDDEN");

        JsonNode report = expectOk(doGet(studentA, "/api/v1/ext/students/me/reports/layered?testId=201"));
        assertThat(report.path("testId").asLong()).isEqualTo(201);
        assertThat(report.path("measured")).hasSize(2);
        JsonNode measuredRun50 = report.path("measured").get(0);
        assertThat(measuredRun50.path("category").asText()).isNotBlank();
        assertThat(measuredRun50.path("direction").asText()).isNotBlank();
        assertThat(measuredRun50.path("stageScope").asText()).isNotBlank();
        assertThat(measuredRun50.path("standardSource").asText()).contains("国家学生体质健康标准");
        assertThat(report.path("ruleResult")).hasSize(2);
        assertThat(report.path("ai").isNull()).isTrue();
        assertThat(report.path("total").asDouble()).isEqualTo(80.0);

        MvcResult export = doGet(studentA, "/api/v1/ext/students/me/reports/export?testId=201");
        assertThat(export.getResponse().getStatus()).isEqualTo(200);
        assertThat(export.getResponse().getHeader("Content-Disposition")).contains("layered-report-201.csv");
        String csv = export.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(csv).contains("实测结果", "规则计算结果", "AI参考建议", "尚未生成");
        assertThat(csv).contains("数据字典依据", "标准来源：《国家学生体质健康标准（2014年修订）》");

        JsonNode console = expectOk(doGet(admin, "/api/v1/ext/admin/console"));
        assertThat(console.path("providers")).isEmpty();
        assertThat(console.path("amapConfigured").asBoolean()).isTrue();
    }

    @Test
    @Order(2)
    @DisplayName("F9/F10：Provider 加密与掩码、未探测不可设默认、探测后设默认、按业务手动路由与清除")
    void providerCrudProbeDefaultAndScopedSwitch() throws Exception {
        deepseekMode = "FAIL503";
        Map<String, Object> deepseek = map("providerCode", "deepseek", "providerName", "DeepSeek 主用",
                "baseUrl", "http://127.0.0.1:" + mockPort + "/deepseek/v1", "modelName", "deepseek-chat",
                "apiKey", "sk-deepseek-secret-1234", "priority", 10, "timeoutMs", 2000, "maxRetries", 1,
                "cbErrorThreshold", 2, "cbWindowSeconds", 60, "cbCooldownSeconds", 5, "isEnabled", true);
        JsonNode created = expectOk(doPost(admin, "/api/v1/ext/admin/providers", deepseek));
        deepseekId = created.path("id").asLong();
        assertThat(created.path("apiKeyMasked").asText()).contains("****").doesNotContain("sk-deepseek-secret-1234");
        assertThat(created.path("healthStatus").asText()).isEqualTo("UNKNOWN");
        assertThat(created.path("isDefault").asBoolean()).isFalse();

        JsonNode failedProbe = expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + deepseekId + "/probe", null));
        assertThat(failedProbe.path("healthy").asBoolean()).isFalse();
        assertThat(failedProbe.path("healthStatus").asText()).isEqualTo("UNHEALTHY");
        expectError(doPost(admin, "/api/v1/ext/admin/providers/" + deepseekId + "/default", null), 422, "PROVIDER_UNHEALTHY");

        deepseekMode = "NORMAL";
        JsonNode okProbe = expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + deepseekId + "/probe", null));
        assertThat(okProbe.path("healthy").asBoolean()).isTrue();
        assertThat(okProbe.path("provider").path("healthStatus").asText()).isEqualTo("HEALTHY");

        JsonNode def = expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + deepseekId + "/default", null));
        assertThat(def.path("isDefault").asBoolean()).isTrue();

        Map<String, Object> zhipu = map("providerCode", "zhipu", "providerName", "智谱备用",
                "baseUrl", "http://127.0.0.1:" + mockPort + "/zhipu/v4", "modelName", "glm-5.3-flash",
                "apiKey", "sk-zhipu-secret-5678", "priority", 20, "timeoutMs", 2000, "maxRetries", 0,
                "cbErrorThreshold", 2, "cbWindowSeconds", 60, "cbCooldownSeconds", 5, "isEnabled", true);
        JsonNode zCreated = expectOk(doPost(admin, "/api/v1/ext/admin/providers", zhipu));
        zhipuId = zCreated.path("id").asLong();
        JsonNode zProbe = expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + zhipuId + "/probe", null));
        assertThat(zProbe.path("healthy").asBoolean()).isTrue();

        JsonNode switched = expectOk(doPost(admin, "/api/v1/ext/admin/routes/switch",
                map("scopeType", "BIZ", "scopeValue", "REPORT_EXPLAIN", "providerId", zhipuId)));
        assertThat(switched.path("switched").asBoolean()).isTrue();
        assertThat(switched.path("routes").toString()).contains("REPORT_EXPLAIN");
        expectOk(doPost(admin, "/api/v1/ext/admin/routes/clear",
                map("scopeType", "BIZ", "scopeValue", "REPORT_EXPLAIN")));

        String consoleText = expectOk(doGet(admin, "/api/v1/ext/admin/console")).toString();
        assertThat(consoleText).doesNotContain("sk-deepseek-secret-1234").doesNotContain("sk-zhipu-secret-5678");
        assertThat(consoleText).contains("MANUAL");
    }

    @Test
    @Order(3)
    @DisplayName("F1/F8：AI 解读 SUCCESS；数值与规则不一致时 CONFLICT 并写冲突审计；实测/规则层保持不变")
    void reportSuccessAndConflictAudit() throws Exception {
        JsonNode ok = expectOk(doPost(studentA, "/api/v1/ext/students/me/reports/explain",
                map("testId", 201, "refresh", true)));
        assertThat(ok.path("ai").path("status").asText()).isEqualTo("SUCCESS");
        assertThat(ok.path("ai").path("providerCode").asText()).isEqualTo("deepseek");
        assertThat(ok.path("ai").path("actualModelVersion").asText()).contains("deepseek-chat");
        assertThat(ok.path("ai").path("aiGenerated").asBoolean()).isTrue();
        assertThat(ok.path("ai").path("output").path("summary").asText()).isNotBlank();
        assertThat(ok.path("ai").path("disclaimerText").asText()).contains("AI参考建议");
        assertThat(ok.path("ai").path("contentDigest").asText()).matches("[0-9a-f]{64}");
        assertThat(ok.path("measured").get(0).path("value").asDouble()).isEqualTo(8.5);
        assertThat(ok.path("conflicts")).isEmpty();
        MvcResult aiExport = doGet(studentA, "/api/v1/ext/students/me/reports/export?testId=201");
        String aiCsv = aiExport.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(aiCsv).contains("AI生成", "SHA-256", ok.path("ai").path("contentDigest").asText());
        Integer callAudits = jdbc.queryForObject("SELECT COUNT(*) FROM ext_ai_audit_log WHERE event_type='LLM_CALL'", Integer.class);
        assertThat(callAudits).isGreaterThanOrEqualTo(1);

        forceWrongScore = true;
        try {
            JsonNode conflict = expectOk(doPost(studentA, "/api/v1/ext/students/me/reports/explain",
                    map("testId", 201, "refresh", true)));
            assertThat(conflict.path("ai").path("status").asText()).isEqualTo("CONFLICT");
            assertThat(conflict.path("conflicts").size()).isGreaterThanOrEqualTo(1);
            assertThat(conflict.path("conflicts").get(0).path("type").asText()).isEqualTo("ITEM_MISMATCH");
            assertThat(conflict.path("conflicts").get(0).path("actual").asText()).isEqualTo("80");
            assertThat(conflict.path("measured").get(0).path("value").asDouble()).isEqualTo(8.5);
        } finally {
            forceWrongScore = false;
        }
        Integer conflictAudits = jdbc.queryForObject("SELECT COUNT(*) FROM ext_ai_audit_log WHERE event_type='CONFLICT_DETECTED'", Integer.class);
        assertThat(conflictAudits).isGreaterThanOrEqualTo(1);
    }

    @Test
    @Order(4)
    @DisplayName("F10：主模型连续 5xx 达阈值触发熔断热切换到智谱，恢复探测成功后自动 RECOVER 回切")
    void hotSwapAndRecover() throws Exception {
        deepseekMode = "FAIL503";
        JsonNode swapped = expectOk(doPost(studentA, "/api/v1/ext/students/me/reports/explain",
                map("testId", 201, "refresh", true)));
        assertThat(swapped.path("ai").path("status").asText()).isEqualTo("SUCCESS");
        assertThat(swapped.path("ai").path("providerCode").asText()).isEqualTo("zhipu");
        assertThat(swapped.path("ai").path("isFallbackSwitch").asBoolean()).isTrue();
        Map<String, Object> hotLog = jdbc.queryForMap("SELECT * FROM ext_llm_switch_log WHERE switch_type='HOT_SWAP' ORDER BY id DESC LIMIT 1");
        assertThat(hotLog.get("from_provider")).isEqualTo("deepseek");
        assertThat(hotLog.get("to_provider")).isEqualTo("zhipu");
        assertThat(hotLog.get("scope_type")).isEqualTo("GLOBAL");
        assertThat(String.valueOf(hotLog.get("operator_name"))).isEqualTo("SYSTEM");

        deepseekMode = "NORMAL";
        JsonNode probe = expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + deepseekId + "/probe", null));
        assertThat(probe.path("healthy").asBoolean()).isTrue();
        assertThat(probe.path("recovered").asBoolean()).isTrue();
        Map<String, Object> recoverLog = jdbc.queryForMap("SELECT * FROM ext_llm_switch_log WHERE switch_type='RECOVER' ORDER BY id DESC LIMIT 1");
        assertThat(recoverLog.get("to_provider")).isEqualTo("deepseek");
        assertThat(recoverLog.get("scope_type")).isEqualTo("GLOBAL");

        JsonNode back = expectOk(doPost(studentA, "/api/v1/ext/students/me/reports/explain",
                map("testId", 201, "refresh", true)));
        assertThat(back.path("ai").path("providerCode").asText()).isEqualTo("deepseek");
        assertThat(back.path("ai").path("status").asText()).isEqualTo("SUCCESS");
    }

    @Test
    @Order(5)
    @DisplayName("F10 回退：双模型均不可用时回退纯规则解释，provider/model 为空且状态 FALLBACK_RULE")
    void pureRuleFallbackWhenBothUnavailable() throws Exception {
        deepseekMode = "FAIL503";
        zhipuMode = "FAIL503";
        JsonNode fallback;
        try {
            fallback = expectOk(doPost(studentA, "/api/v1/ext/students/me/reports/explain",
                    map("testId", 201, "refresh", true)));
        } finally {
            deepseekMode = "NORMAL";
            zhipuMode = "NORMAL";
        }
        assertThat(fallback.path("ai").path("status").asText()).isEqualTo("FALLBACK_RULE");
        assertThat(fallback.path("ai").path("aiGenerated").asBoolean()).isFalse();
        assertThat(fallback.path("ai").path("contentDigest").asText()).matches("[0-9a-f]{64}");
        assertThat(fallback.path("ai").path("providerCode").isNull()).isTrue();
        assertThat(fallback.path("ai").path("actualModelVersion").isNull()).isTrue();
        assertThat(fallback.path("ai").path("output").path("summary").asText()).contains("80");
        assertThat(fallback.path("ai").path("disclaimerText").asText()).contains("纯规则回退");
        Map<String, Object> row = jdbc.queryForMap(
                "SELECT provider_code, actual_model_version, status FROM ext_llm_analysis_output " +
                        "WHERE test_record_id=201 AND biz_type='REPORT_EXPLAIN' ORDER BY id DESC LIMIT 1");
        assertThat(row.get("provider_code")).isNull();
        assertThat(row.get("actual_model_version")).isNull();
        assertThat(row.get("status")).isEqualTo("FALLBACK_RULE");
        Integer fallbackAudits = jdbc.queryForObject("SELECT COUNT(*) FROM ext_ai_audit_log WHERE event_type='FALLBACK_RULE'", Integer.class);
        assertThat(fallbackAudits).isGreaterThanOrEqualTo(1);

        // 恢复渠道与熔断状态，供后续营养/综合素质用例使用
        expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + deepseekId + "/probe", null));
        expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + zhipuId + "/probe", null));
    }

    @Test
    @Order(6)
    @DisplayName("F7：综合素质评价输出发展性描述与边界声明；检测到直接个人标识时拒绝")
    void qualityEvaluation() throws Exception {
        Map<String, Object> req = map("testId", 201, "psychologicalSelfAssessment", "最近学习压力较大，希望规律运动改善状态",
                "exerciseCheckins", 6, "laborPracticeHours", 12.5, "laborPracticeSummary", "参与校园清洁与器材整理");
        JsonNode ok = expectOk(doPost(studentA, "/api/v1/ext/students/me/quality-evaluation", req));
        assertThat(ok.path("ai").path("status").asText()).isEqualTo("SUCCESS");
        assertThat(ok.path("ai").path("aiGenerated").asBoolean()).isTrue();
        assertThat(ok.path("ai").path("output").path("summary").asText()).isNotBlank();
        assertThat(ok.path("ai").path("output").path("boundaryNote").asText()).contains("仅供综合素质评价参考");
        assertThat(ok.path("ai").path("disclaimerText").asText()).contains("不作为评价结论");
        assertThat(ok.path("ai").path("output").path("growthDirections").size()).isGreaterThanOrEqualTo(1);
        JsonNode latest = expectOk(doGet(studentA, "/api/v1/ext/students/me/quality-evaluation?testId=201"));
        assertThat(latest.path("ai").path("status").asText()).isEqualTo("SUCCESS");

        Map<String, Object> pii = map("testId", 201, "psychologicalSelfAssessment", "请联系我 13800138000",
                "exerciseCheckins", 1, "laborPracticeHours", 1.0, "laborPracticeSummary", "整理器材");
        expectError(doPost(studentA, "/api/v1/ext/students/me/quality-evaluation", pii), 422, "PII_DETECTED");
    }

    @Test
    @Order(7)
    @DisplayName("F2：高风险仅转诊不生成处方；低风险走 DRAFT→PENDING_REVIEW→APPROVED 且教师授权校验；驳回需意见")
    void trainingGateAndReviewWorkflow() throws Exception {
        Map<String, Object> highScreen = screeningLow();
        highScreen.put("chestPainOrDizziness", true);
        JsonNode high = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", highScreen)));
        assertThat(high.path("screeningLevel").asText()).isEqualTo("HIGH");
        assertThat(high.path("state").asText()).isEqualTo("REFERRAL_ONLY");
        assertThat(high.path("fittVpDraft").isNull()).isTrue();
        assertThat(high.path("referralAdvice").asText()).contains("校医院").contains("运动风险评估");
        assertThat(high.path("executable").asBoolean()).isFalse();
        expectError(doPost(studentA, "/api/v1/ext/students/me/prescriptions/" + high.path("id").asLong() + "/submit", null),
                409, "INVALID_STATE");

        JsonNode low = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", screeningLow())));
        long lowId = low.path("id").asLong();
        assertThat(low.path("screeningLevel").asText()).isEqualTo("LOW");
        assertThat(low.path("state").asText()).isEqualTo("DRAFT");
        assertThat(low.path("executable").asBoolean()).isFalse();
        assertThat(low.path("fittVpDraft").path("frequency").path("sessionsPerWeek").asInt()).isEqualTo(3);
        assertThat(low.path("fittVpDraft").path("safety").toString()).contains("停止");

        JsonNode submitted = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions/" + lowId + "/submit", null));
        assertThat(submitted.path("state").asText()).isEqualTo("PENDING_REVIEW");

        // 未授权教师（teacher2 不在班级 1）看不到也不能复核
        JsonNode t2List = expectOk(doGet(teacher2, "/api/v1/ext/teachers/prescriptions?state=PENDING_REVIEW"));
        assertThat(t2List.toString()).doesNotContain("\"id\":" + lowId);
        expectError(doGet(teacher2, "/api/v1/ext/teachers/prescriptions/" + lowId), 403, "CLASS_FORBIDDEN");
        expectError(doPost(teacher2, "/api/v1/ext/teachers/prescriptions/" + lowId + "/review",
                map("action", "APPROVE", "comment", "越权")), 403, "CLASS_FORBIDDEN");

        JsonNode t1List = expectOk(doGet(teacher1, "/api/v1/ext/teachers/prescriptions?state=PENDING_REVIEW"));
        assertThat(t1List.toString()).contains("\"id\":" + lowId);

        JsonNode approved = expectOk(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + lowId + "/review",
                map("action", "APPROVE", "comment", "同意按草案执行，注意安全")));
        assertThat(approved.path("state").asText()).isEqualTo("APPROVED");
        assertThat(approved.path("executable").asBoolean()).isTrue();
        assertThat(approved.path("reviewerName").asText()).isEqualTo("王老师");
        assertThat(approved.path("reviewedAt").isNull()).isFalse();

        Integer manualAudits = jdbc.queryForObject("SELECT COUNT(*) FROM ext_ai_audit_log WHERE event_type='MANUAL_REVIEW'", Integer.class);
        assertThat(manualAudits).isGreaterThanOrEqualTo(1);
        Map<String, Object> highRow = jdbc.queryForMap("SELECT state, fitt_vp_draft, referral_advice FROM ext_training_prescription WHERE id=?",
                high.path("id").asLong());
        assertThat(highRow.get("state")).isEqualTo("REFERRAL_ONLY");
        assertThat(highRow.get("fitt_vp_draft")).isNull();
        assertThat(highRow.get("referral_advice")).isNotNull();

        Map<String, Object> mediumScreen = screeningLow();
        mediumScreen.put("recentSedentaryOrFatigue", true);
        JsonNode medium = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", mediumScreen)));
        long mediumId = medium.path("id").asLong();
        assertThat(medium.path("screeningLevel").asText()).isEqualTo("MEDIUM");
        expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions/" + mediumId + "/submit", null));
        expectError(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + mediumId + "/review",
                map("action", "REJECT", "comment", "")), 422, "INVALID_REVIEW");
        JsonNode rejected = expectOk(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + mediumId + "/review",
                map("action", "REJECT", "comment", "请补充近期疲劳恢复情况后再申请")));
        assertThat(rejected.path("state").asText()).isEqualTo("REJECTED");
        assertThat(rejected.path("executable").asBoolean()).isFalse();
        expectError(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + mediumId + "/review",
                map("action", "APPROVE", "comment", "重复复核")), 409, "INVALID_STATE");
    }

    @Test
    @Order(8)
    @DisplayName("F3：确定性计算层给出能量与宏量目标区间，模型组合被校验在区间内；双模型不可用时回退规则模板")
    void nutritionCalculationAndFallback() throws Exception {
        Map<String, Object> req = map("testId", 201, "heightCm", 175, "weightKg", 70, "bodyFatPercent", 18,
                "sex", "MALE", "age", 20, "trainingLoad", "MODERATE");
        JsonNode ok = expectOk(doPost(studentA, "/api/v1/ext/students/me/nutrition", req));
        assertThat(ok.path("status").asText()).isEqualTo("SUCCESS");
        assertThat(ok.path("aiGenerated").asBoolean()).isTrue();
        assertThat(ok.path("providerCode").asText()).isEqualTo("deepseek");
        assertThat(ok.path("disclaimerText").asText()).isEqualTo("参考建议，特殊健康状况以医嘱为准");
        JsonNode target = ok.path("calcTargetRange");
        assertThat(target.path("bmr").asDouble()).isEqualTo(1698.8);
        assertThat(target.path("tdee").asDouble()).isEqualTo(2336.0);
        assertThat(target.path("inputs").path("bmi").asDouble()).isEqualTo(22.9);
        assertThat(target.path("energyKcal").path("low").asInt()).isEqualTo(2219);
        assertThat(target.path("energyKcal").path("high").asInt()).isEqualTo(2453);
        assertThat(target.path("rationale").size()).isGreaterThanOrEqualTo(5);
        JsonNode total = ok.path("foodCombos").path("total");
        assertInRange(total.path("energyKcal").asDouble(), target.path("energyKcal"));
        assertInRange(total.path("proteinG").asDouble(), target.path("proteinG"));
        assertInRange(total.path("fatG").asDouble(), target.path("fatG"));
        assertInRange(total.path("carbG").asDouble(), target.path("carbG"));
        assertThat(ok.path("foodCombos").path("meals").size()).isEqualTo(3);

        JsonNode latest = expectOk(doGet(studentA, "/api/v1/ext/students/me/nutrition?testId=201"));
        assertThat(latest.path("advice").path("id").asLong()).isEqualTo(ok.path("id").asLong());

        deepseekMode = "FAIL503";
        zhipuMode = "FAIL503";
        JsonNode fallback;
        try {
            fallback = expectOk(doPost(studentA, "/api/v1/ext/students/me/nutrition", req));
        } finally {
            deepseekMode = "NORMAL";
            zhipuMode = "NORMAL";
            expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + deepseekId + "/probe", null));
            expectOk(doPost(admin, "/api/v1/ext/admin/providers/" + zhipuId + "/probe", null));
        }
        assertThat(fallback.path("status").asText()).isEqualTo("FALLBACK_RULE");
        assertThat(fallback.path("aiGenerated").asBoolean()).isFalse();
        assertThat(fallback.path("providerCode").isNull()).isTrue();
        assertThat(fallback.path("disclaimerLabel").asText()).contains("规则模板").contains("无 AI 生成");
        JsonNode fbTotal = fallback.path("foodCombos").path("total");
        JsonNode fbTarget = fallback.path("calcTargetRange");
        assertInRange(fbTotal.path("energyKcal").asDouble(), fbTarget.path("energyKcal"));
        assertInRange(fbTotal.path("proteinG").asDouble(), fbTarget.path("proteinG"));
        assertInRange(fbTotal.path("fatG").asDouble(), fbTarget.path("fatG"));
        assertInRange(fbTotal.path("carbG").asDouble(), fbTarget.path("carbG"));
    }

    private static void assertInRange(double value, JsonNode range) {
        assertThat(value).isBetween(range.path("low").asDouble(), range.path("high").asDouble());
    }

    @Test
    @Order(9)
    @DisplayName("F4/F5（Task A）：LOCATION 授权门控、高德 v5 参数、WGS-84→GCJ-02、缓存降级与占位图")
    void amapVenuesCacheAndPlaceholder() throws Exception {
        // 未授权 LOCATION 时必须 403 门控，且不触发高德调用
        lastAmapQuery = "";
        expectError(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000&limit=10"), 403, "CONSENT_REQUIRED");
        assertThat(lastAmapQuery).isEmpty();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns " +
                "WHERE table_schema = DATABASE() AND table_name = 'ext_venue_cache' " +
                "AND column_name IN ('query_longitude', 'query_latitude', 'center_longitude', 'center_latitude')", Integer.class))
                .isZero();

        jdbc.update("INSERT INTO growth_consents(student_id, purpose, version, status, granted_at) " +
                "SELECT id, 'LOCATION', 'v1', 'ACTIVE', NOW(3) FROM users WHERE login = 'student_a' " +
                "ON DUPLICATE KEY UPDATE status = 'ACTIVE', withdrawn_at = NULL");

        JsonNode result = expectOk(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000&limit=10"));
        assertThat(result.path("amapConfigured").asBoolean()).isTrue();
        assertThat(result.path("degraded").asBoolean()).isFalse();
        assertThat(result.path("dataSource").asText()).isEqualTo("AMAP_V5");
        assertThat(result.path("coordinateSystem").asText()).isEqualTo("GCJ02");
        String decodedQuery = URLDecoder.decode(lastAmapQuery, StandardCharsets.UTF_8);
        assertThat(decodedQuery).contains("show_fields=photos,business")
                .contains("page_size=10").contains("page_num=1")
                .doesNotContain("extensions=").doesNotContain("offset=");
        JsonNode venues = result.path("venues");
        assertThat(venues.size()).isEqualTo(2);
        int d0 = venues.get(0).path("distanceM").asInt();
        int d1 = venues.get(1).path("distanceM").asInt();
        assertThat(d0).isLessThan(d1);
        assertThat(venues.get(0).path("poiId").asText()).isEqualTo("B0TEST001");
        assertThat(venues.get(0).path("address").asText()).isEqualTo("福建省福州市仓山区测试路1号");
        assertThat(venues.get(1).path("address").asText()).isEqualTo("福建省福州市仓山区测试路2号");
        assertThat(venues.get(0).path("photoStatus").asText()).isEqualTo("VALID");
        assertThat(venues.get(0).path("photoUrl").asText()).startsWith("https://img.example.com/");
        assertThat(venues.get(0).path("placeholderPath").asText()).isEqualTo("/static/placeholders/basketball.png");
        assertThat(venues.get(1).path("photoStatus").asText()).isEqualTo("MISSING");
        assertThat(venues.get(1).path("photoUrl").isNull()).isTrue();
        assertThat(venues.get(1).path("placeholderPath").asText()).isEqualTo("/static/placeholders/sports_center.png");
        JsonNode page = result.path("page");
        assertThat(page.path("page").asInt()).isEqualTo(1);
        assertThat(page.path("pageSize").asInt()).isEqualTo(10);
        assertThat(page.path("total").asInt()).isEqualTo(2);
        assertThat(page.path("totalPages").asInt()).isEqualTo(1);
        assertThat(page.path("hasNext").asBoolean()).isFalse();
        assertThat(page.path("hasPrev").asBoolean()).isFalse();
        Integer cached = jdbc.queryForObject("SELECT COUNT(*) FROM ext_venue_cache WHERE ttl_expire_at > NOW(3)", Integer.class);
        assertThat(cached).isEqualTo(2);

        // 浏览器定位输入为 WGS-84：后端转换为 GCJ-02 后再请求高德，返回中心点为 GCJ-02
        JsonNode wgsResult = expectOk(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.4005&latitude=26.0805&radius=2000&limit=10&coordinateSystem=WGS84"));
        assertThat(wgsResult.path("coordinateSystem").asText()).isEqualTo("GCJ02");
        assertThat(wgsResult.path("longitude").asDouble()).isCloseTo(119.405443, org.assertj.core.data.Offset.offset(0.000001));
        assertThat(wgsResult.path("latitude").asDouble()).isCloseTo(26.077542, org.assertj.core.data.Offset.offset(0.000001));
        assertThat(wgsResult.path("message").asText()).contains("WGS-84 已转换为 GCJ-02");
        String wgsQuery = URLDecoder.decode(lastAmapQuery, StandardCharsets.UTF_8);
        assertThat(wgsQuery).contains("location=119.405443,26.077542");
        expectError(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&coordinateSystem=BD09"), 422, "INVALID_COORDINATE_SYSTEM");

        // 分页缺省值与非法值：缺省 limit 时 pageSize 回落到默认 20；page/offset 越界返回 422
        JsonNode defaultSize = expectOk(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000"));
        assertThat(defaultSize.path("page").path("page").asInt()).isEqualTo(1);
        assertThat(defaultSize.path("page").path("pageSize").asInt()).isEqualTo(20);
        expectError(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000&page=0"), 422, "INVALID_PAGE");
        expectError(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000&offset=-1"), 422, "INVALID_OFFSET");

        amapMode = "FAIL";
        JsonNode degraded;
        try {
            degraded = expectOk(doGet(studentA,
                    "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000&limit=10"));
        } finally {
            amapMode = "NORMAL";
        }
        assertThat(degraded.path("degraded").asBoolean()).isTrue();
        assertThat(degraded.path("cacheUsed").asBoolean()).isTrue();
        assertThat(degraded.path("dataSource").asText()).isEqualTo("AMAP_V5_FAILED_CACHE");
        assertThat(degraded.path("message").asText()).contains("降级使用本地缓存").contains("非实时高德数据");
        assertThat(degraded.path("venues").size()).isEqualTo(2);
        assertThat(degraded.path("venues").get(0).path("fromCache").asBoolean()).isTrue();

        // 无真实 Key：显式标注为本地缓存降级（非实时高德数据），仍可利用缓存返回结果
        String originalKey = appProperties.getExtV2().getAmap().getApiKey();
        JsonNode noKey;
        try {
            appProperties.getExtV2().getAmap().setApiKey("");
            noKey = expectOk(doGet(studentA,
                    "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000&limit=10"));
        } finally {
            appProperties.getExtV2().getAmap().setApiKey(originalKey);
        }
        assertThat(noKey.path("amapConfigured").asBoolean()).isFalse();
        assertThat(noKey.path("degraded").asBoolean()).isTrue();
        assertThat(noKey.path("dataSource").asText()).isEqualTo("LOCAL_CACHE_NO_KEY");
        assertThat(noKey.path("message").asText()).contains("未配置高德 Web 服务 Key").contains("非实时高德数据");
        assertThat(noKey.path("venues").size()).isEqualTo(2);

        JsonNode updated = expectOk(doPut(admin, "/api/v1/ext/admin/placeholders/080104",
                map("poiTypeName", "篮球场", "localImagePath", "/static/placeholders/basketball.png",
                        "labelText", "示意图/暂无篮球场实景", "isEnabled", true)));
        assertThat(updated.toString()).contains("示意图/暂无篮球场实景");
        JsonNode after = expectOk(doGet(studentA,
                "/api/v1/ext/venues/search?longitude=119.40&latitude=26.08&radius=2000&limit=10"));
        assertThat(after.path("venues").get(0).path("placeholderLabel").asText()).isEqualTo("示意图/暂无篮球场实景");
    }

    @Test
    @Order(10)
    @DisplayName("Task C：V8 灰度开关动态读取（TTL 内回退纯规则并可恢复）、筛查结果持久化与高风险联动撤回")
    void featureFlagFallbackAndScreeningPersistence() throws Exception {
        // 1. 筛查记录已随前序训练处方持久化，字段与有效期符合 PAR-Q+/ACSM 约定
        List<String> levels = jdbc.queryForList(
                "SELECT screening_level FROM ext_health_screening WHERE student_id = 4 ORDER BY id", String.class);
        assertThat(levels).contains("HIGH", "LOW", "MEDIUM");
        Integer highClearance = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_health_screening WHERE student_id = 4 AND screening_level = 'HIGH' " +
                        "AND clearance_required = 1 AND questionnaire_version = 'PARQ-PLUS-ACSM-v1'", Integer.class);
        assertThat(highClearance).isGreaterThanOrEqualTo(1);
        Integer activeValid = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_health_screening WHERE student_id = 4 AND status = 'ACTIVE' AND valid_until > NOW(3)",
                Integer.class);
        assertThat(activeValid).isGreaterThanOrEqualTo(1);

        // 2. 管理端开关仅超管可操作；关闭 V2_REPORT_AI 后报告自动回退纯规则（非直连报错）
        expectError(doGet(studentA, "/api/v1/ext/admin/flags"), 403, "FORBIDDEN");
        JsonNode flagOff = expectOk(doPut(admin, "/api/v1/ext/admin/flags/V2_REPORT_AI",
                map("scopeType", "GLOBAL", "scopeKey", "*", "enabled", false, "description", "Task C 回退测试")));
        assertThat(flagOff.path("enabled").asBoolean()).isFalse();
        assertThat(expectOk(doGet(admin, "/api/v1/ext/admin/flags")).toString()).contains("V2_REPORT_AI");
        Integer flagAudits = jdbc.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'FEATURE_FLAG_CHANGE'", Integer.class);
        assertThat(flagAudits).isGreaterThanOrEqualTo(1);

        JsonNode fallback = expectOk(doPost(studentA, "/api/v1/ext/students/me/reports/explain",
                map("testId", 201, "refresh", true)));
        assertThat(fallback.path("ai").path("status").asText()).isEqualTo("FALLBACK_RULE");
        assertThat(fallback.path("ai").path("aiGenerated").asBoolean()).isFalse();
        assertThat(fallback.path("ai").path("providerCode").isNull()).isTrue();
        assertThat(fallback.path("ai").path("contentDigest").asText()).matches("[0-9a-f]{64}");
        Integer flagFallbackAudits = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_ai_audit_log WHERE event_type = 'FALLBACK_RULE' " +
                        "AND conflict_detail LIKE '%V2_REPORT_AI%'", Integer.class);
        assertThat(flagFallbackAudits).isGreaterThanOrEqualTo(1);

        // 3. 直接改库（不经失效接口）后等待 TTL，10 秒内自动恢复模型生成
        jdbc.update("UPDATE ext_feature_flag SET enabled = 1 WHERE flag_key = 'V2_REPORT_AI' " +
                "AND scope_type = 'GLOBAL' AND scope_key = '*'");
        Thread.sleep(200);
        JsonNode recovered = expectOk(doPost(studentA, "/api/v1/ext/students/me/reports/explain",
                map("testId", 201, "refresh", true)));
        assertThat(recovered.path("ai").path("status").asText()).isEqualTo("SUCCESS");
        assertThat(recovered.path("ai").path("providerCode").asText()).isEqualTo("deepseek");
        assertThat(recovered.path("ai").path("aiGenerated").asBoolean()).isTrue();

        // 4. 新筛查为 HIGH 时联动撤回既有活跃/已通过处方，仅保留转诊建议
        Map<String, Object> approvedQuery = jdbc.queryForMap(
                "SELECT p.id FROM ext_training_prescription p JOIN tests t ON t.id = p.test_record_id " +
                        "WHERE t.student_id = 4 AND p.state = 'APPROVED' ORDER BY p.id DESC LIMIT 1");
        long approvedId = ((Number) approvedQuery.get("id")).longValue();
        Map<String, Object> highAgain = screeningLow();
        highAgain.put("chestPainOrDizziness", true);
        highAgain.put("desiredIntensity", "VIGOROUS");
        highAgain.put("isRegularlyActive", false);
        JsonNode high = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", highAgain)));
        assertThat(high.path("screeningLevel").asText()).isEqualTo("HIGH");
        assertThat(high.path("state").asText()).isEqualTo("REFERRAL_ONLY");
        assertThat(high.path("fittVpDraft").isNull()).isTrue();

        Map<String, Object> oldRow = jdbc.queryForMap(
                "SELECT state, fitt_vp_draft, referral_advice, lock_version FROM ext_training_prescription WHERE id = ?",
                approvedId);
        assertThat(oldRow.get("state")).isEqualTo("REFERRAL_ONLY");
        assertThat(oldRow.get("fitt_vp_draft")).isNull();
        assertThat(String.valueOf(oldRow.get("referral_advice"))).contains("高风险").contains("原训练方案已停止执行");
        Integer stillActive = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_training_prescription p JOIN tests t ON t.id = p.test_record_id " +
                        "WHERE t.student_id = 4 AND p.state IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED')", Integer.class);
        assertThat(stillActive).isZero();

        Map<String, Object> latestScreening = jdbc.queryForMap(
                "SELECT * FROM ext_health_screening WHERE student_id = 4 ORDER BY id DESC LIMIT 1");
        long screeningId = ((Number) latestScreening.get("id")).longValue();
        assertThat(latestScreening.get("screening_level")).isEqualTo("HIGH");
        assertThat(latestScreening.get("desired_intensity")).isEqualTo("VIGOROUS");
        assertThat(String.valueOf(latestScreening.get("answers_json"))).contains("desiredIntensity").contains("VIGOROUS");
        Integer latestGuards = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_health_screening WHERE id = ? AND clearance_required = 1 " +
                        "AND has_warning_symptoms = 1 AND status = 'ACTIVE' AND valid_until > NOW(3)", Integer.class, screeningId);
        assertThat(latestGuards).isEqualTo(1);
    }

    // ==================== 处方审批流：时间轴 / 通知 / 驳回重提 / 升级转诊 / 并发锁 ====================

    private JsonNode findTimelineEvent(JsonNode timeline, String action) {
        for (JsonNode event : timeline) {
            if (action.equals(event.path("action").asText())) {
                return event;
            }
        }
        throw new AssertionError("时间轴缺少动作 " + action + "，实际=" + timeline);
    }

    private List<Integer> runConcurrently(Callable<MvcResult> first, Callable<MvcResult> second) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try {
            Callable<Integer> task1 = () -> {
                ready.countDown();
                start.await(5, TimeUnit.SECONDS);
                return first.call().getResponse().getStatus();
            };
            Callable<Integer> task2 = () -> {
                ready.countDown();
                start.await(5, TimeUnit.SECONDS);
                return second.call().getResponse().getStatus();
            };
            Future<Integer> f1 = pool.submit(task1);
            Future<Integer> f2 = pool.submit(task2);
            assertThat(ready.await(5, TimeUnit.SECONDS)).as("并发线程就绪").isTrue();
            start.countDown();
            return List.of(f1.get(20, TimeUnit.SECONDS), f2.get(20, TimeUnit.SECONDS));
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    @Order(11)
    @DisplayName("F2 审批时间轴与通知闭环：提交/通过/驳回/升级转诊聚合、站内通知直达详情、驳回后重建新草案、HIGH 禁审批")
    void prescriptionApprovalTimelineAndNotifications() throws Exception {
        Map<String, Object> lowScreen = screeningLow();
        JsonNode low = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", lowScreen)));
        long lowId = low.path("id").asLong();
        // 提交前时间轴仅有生成节点
        JsonNode beforeSubmit = expectOk(doGet(studentA,
                "/api/v1/ext/students/me/prescriptions/" + lowId + "/timeline"));
        assertThat(beforeSubmit).hasSize(1);
        assertThat(beforeSubmit.get(0).path("action").asText()).isEqualTo("GENERATE");

        JsonNode submitted = expectOk(doPost(studentA,
                "/api/v1/ext/students/me/prescriptions/" + lowId + "/submit", null));
        assertThat(submitted.path("state").asText()).isEqualTo("PENDING_REVIEW");

        JsonNode teacherTimeline = expectOk(doGet(teacher1,
                "/api/v1/ext/teachers/prescriptions/" + lowId + "/timeline"));
        JsonNode submitEvent = findTimelineEvent(teacherTimeline, "SUBMIT");
        assertThat(submitEvent.path("actionLabel").asText()).isEqualTo("提交复核");
        assertThat(submitEvent.path("actorName").asText()).isEqualTo("学生甲");
        assertThat(submitEvent.path("actorRole").asText()).isEqualTo("STUDENT");
        assertThat(submitEvent.path("actorRoleLabel").asText()).isEqualTo("学生");
        assertThat(submitEvent.path("fromState").asText()).isEqualTo("DRAFT");
        assertThat(submitEvent.path("toState").asText()).isEqualTo("PENDING_REVIEW");
        // 未授权教师不可读取时间轴
        expectError(doGet(teacher2, "/api/v1/ext/teachers/prescriptions/" + lowId + "/timeline"), 403, "CLASS_FORBIDDEN");

        JsonNode approved = expectOk(doPost(teacher1,
                "/api/v1/ext/teachers/prescriptions/" + lowId + "/review",
                map("action", "APPROVE", "comment", "同意按草案执行，注意安全")));
        assertThat(approved.path("state").asText()).isEqualTo("APPROVED");
        JsonNode approvedTimeline = expectOk(doGet(studentA,
                "/api/v1/ext/students/me/prescriptions/" + lowId + "/timeline"));
        JsonNode approveEvent = findTimelineEvent(approvedTimeline, "APPROVE");
        assertThat(approveEvent.path("actorName").asText()).isEqualTo("王老师");
        assertThat(approveEvent.path("actorRole").asText()).isEqualTo("TEACHER");
        assertThat(approveEvent.path("actorRoleLabel").asText()).isEqualTo("教师");
        assertThat(approveEvent.path("comment").asText()).contains("同意按草案执行");
        assertThat(approveEvent.path("fromState").asText()).isEqualTo("PENDING_REVIEW");
        assertThat(approveEvent.path("toState").asText()).isEqualTo("APPROVED");
        assertThat(approveEvent.path("time").asText()).isNotBlank();
        Map<String, Object> approvedNotice = jdbc.queryForMap(
                "SELECT type, title, content, link FROM notifications WHERE user_id = 4 AND type = ? ORDER BY id DESC LIMIT 1",
                "PRESCRIPTION_APPROVED");
        String expectedLink = "/student/ext/training?prescriptionId=" + lowId;
        assertThat(approvedNotice.get("link")).isEqualTo(expectedLink);
        assertThat(String.valueOf(approvedNotice.get("content"))).contains("训练处方 #" + lowId);

        // 驳回：必填意见、时间轴与通知保留意见，驳回记录不可原地改回
        JsonNode medium = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", lowScreen)));
        long mediumId = medium.path("id").asLong();
        expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions/" + mediumId + "/submit", null));
        JsonNode rejected = expectOk(doPost(teacher1,
                "/api/v1/ext/teachers/prescriptions/" + mediumId + "/review",
                map("action", "REJECT", "comment", "请补充近期疲劳恢复情况后再申请")));
        assertThat(rejected.path("state").asText()).isEqualTo("REJECTED");
        assertThat(rejected.path("reviewComment").asText()).contains("请补充近期疲劳恢复情况");
        JsonNode rejectedTimeline = expectOk(doGet(teacher1,
                "/api/v1/ext/teachers/prescriptions/" + mediumId + "/timeline"));
        JsonNode rejectEvent = findTimelineEvent(rejectedTimeline, "REJECT");
        assertThat(rejectEvent.path("comment").asText()).contains("请补充近期疲劳恢复情况");
        assertThat(rejectEvent.path("toState").asText()).isEqualTo("REJECTED");
        assertThat(rejectEvent.path("actorRoleLabel").asText()).isEqualTo("教师");
        Map<String, Object> rejectedNotice = jdbc.queryForMap(
                "SELECT type, content, link FROM notifications WHERE user_id = 4 AND type = ? ORDER BY id DESC LIMIT 1",
                "PRESCRIPTION_REJECTED");
        assertThat(rejectedNotice.get("link")).isEqualTo("/student/ext/training?prescriptionId=" + mediumId);
        assertThat(String.valueOf(rejectedNotice.get("content"))).contains("请补充近期疲劳恢复情况");
        // 重新生成新草案：新记录为 DRAFT，原 REJECTED 记录与意见保持不变
        JsonNode regenerated = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", lowScreen)));
        long regeneratedId = regenerated.path("id").asLong();
        assertThat(regeneratedId).isNotEqualTo(mediumId);
        assertThat(regenerated.path("state").asText()).isEqualTo("DRAFT");
        Map<String, Object> rejectedRow = jdbc.queryForMap(
                "SELECT state, review_comment FROM ext_training_prescription WHERE id = ?", mediumId);
        assertThat(rejectedRow.get("state")).isEqualTo("REJECTED");
        assertThat(String.valueOf(rejectedRow.get("review_comment"))).contains("请补充近期疲劳恢复情况");
        expectError(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + mediumId + "/review",
                map("action", "APPROVE", "comment", "尝试原地改回")), 409, "INVALID_STATE");

        // 升级转诊：教师必须填写意见，草案清空、转诊建议落库并通知学生
        JsonNode toEscalate = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", lowScreen)));
        long escalateId = toEscalate.path("id").asLong();
        expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions/" + escalateId + "/submit", null));
        expectError(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + escalateId + "/review",
                map("action", "ESCALATE", "comment", "")), 422, "INVALID_REVIEW");
        JsonNode escalated = expectOk(doPost(teacher1,
                "/api/v1/ext/teachers/prescriptions/" + escalateId + "/review",
                map("action", "ESCALATE", "comment", "筛查与现场情况需先转诊评估")));
        assertThat(escalated.path("state").asText()).isEqualTo("REFERRAL_ONLY");
        assertThat(escalated.path("executable").asBoolean()).isFalse();
        assertThat(escalated.path("fittVpDraft").isNull()).isTrue();
        assertThat(escalated.path("referralAdvice").asText()).contains("先转诊评估");
        assertThat(escalated.path("reviewerName").asText()).isEqualTo("王老师");
        JsonNode escalatedTimeline = expectOk(doGet(studentA,
                "/api/v1/ext/students/me/prescriptions/" + escalateId + "/timeline"));
        JsonNode escalateEvent = findTimelineEvent(escalatedTimeline, "ESCALATE");
        assertThat(escalateEvent.path("actionLabel").asText()).isEqualTo("升级转诊");
        assertThat(escalateEvent.path("actorRole").asText()).isEqualTo("TEACHER");
        assertThat(escalateEvent.path("comment").asText()).contains("先转诊评估");
        assertThat(escalateEvent.path("fromState").asText()).isEqualTo("PENDING_REVIEW");
        assertThat(escalateEvent.path("toState").asText()).isEqualTo("REFERRAL_ONLY");
        Map<String, Object> referralNotice = jdbc.queryForMap(
                "SELECT type, content, link FROM notifications WHERE user_id = 4 AND type = ? ORDER BY id DESC LIMIT 1",
                "PRESCRIPTION_REFERRAL");
        assertThat(referralNotice.get("link")).isEqualTo("/student/ext/training?prescriptionId=" + escalateId);
        assertThat(String.valueOf(referralNotice.get("content"))).contains("先转诊评估");
        expectError(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + escalateId + "/review",
                map("action", "APPROVE", "comment", "终态后再次通过")), 409, "INVALID_STATE");

        // HIGH 异常数据（state 被改为 PENDING_REVIEW）也必须禁止审批，不写通知
        Map<String, Object> highScreen = screeningLow();
        highScreen.put("chestPainOrDizziness", true);
        JsonNode high = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", highScreen)));
        long highId = high.path("id").asLong();
        assertThat(high.path("state").asText()).isEqualTo("REFERRAL_ONLY");
        // 数据库约束本身禁止 HIGH 非转诊态；为验证服务层兜底，临时移除约束构造异常数据并在 finally 恢复。
        jdbc.execute("ALTER TABLE ext_training_prescription DROP CHECK chk_ext_train_high_risk");
        try {
            jdbc.update("UPDATE ext_training_prescription SET state = 'PENDING_REVIEW' WHERE id = ?", highId);
            expectError(doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + highId + "/review",
                    map("action", "APPROVE", "comment", "异常高风险尝试通过")), 422, "HIGH_RISK_REFERRAL_ONLY");
        } finally {
            jdbc.update("UPDATE ext_training_prescription SET state = 'REFERRAL_ONLY' WHERE id = ?", highId);
            jdbc.execute("ALTER TABLE ext_training_prescription ADD CONSTRAINT chk_ext_train_high_risk CHECK " +
                    "(screening_level <> 'HIGH' OR (state = 'REFERRAL_ONLY' AND fitt_vp_draft IS NULL AND referral_advice IS NOT NULL))");
        }
        Integer highApprovedNotices = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = 4 AND type = 'PRESCRIPTION_APPROVED' AND link = ?",
                Integer.class, "/student/ext/training?prescriptionId=" + highId);
        assertThat(highApprovedNotices).isZero();
        // 高风险筛查联动撤回旧活跃处方：旧处方时间轴应补写系统升级转诊节点
        JsonNode regeneratedTimeline = expectOk(doGet(teacher1,
                "/api/v1/ext/teachers/prescriptions/" + regeneratedId + "/timeline"));
        JsonNode autoEscalated = findTimelineEvent(regeneratedTimeline, "ESCALATE");
        assertThat(autoEscalated.path("actorRole").asText()).isEqualTo("SYSTEM");
        assertThat(autoEscalated.path("toState").asText()).isEqualTo("REFERRAL_ONLY");
        assertThat(autoEscalated.path("comment").asText()).contains("高风险");
    }

    @Test
    @Order(12)
    @DisplayName("F2 并发保护：提交复核与教师审批并发时仅一个成功，其余 409，锁版本与审计/通知各只增一次")
    void prescriptionConcurrentLocking() throws Exception {
        JsonNode created = expectOk(doPost(studentA, "/api/v1/ext/students/me/prescriptions",
                map("testId", 201, "screening", screeningLow())));
        long id = created.path("id").asLong();
        Session studentA2 = login("student_a");
        List<Integer> submitStatuses = runConcurrently(
                () -> doPost(studentA, "/api/v1/ext/students/me/prescriptions/" + id + "/submit", null),
                () -> doPost(studentA2, "/api/v1/ext/students/me/prescriptions/" + id + "/submit", null));
        assertThat(submitStatuses).containsExactlyInAnyOrder(200, 409);
        Map<String, Object> submitRow = jdbc.queryForMap(
                "SELECT state, lock_version FROM ext_training_prescription WHERE id = ?", id);
        assertThat(submitRow.get("state")).isEqualTo("PENDING_REVIEW");
        assertThat(((Number) submitRow.get("lock_version")).intValue()).isEqualTo(1);
        Integer submitAudits = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_ai_audit_log WHERE event_type = 'PRESCRIPTION_SUBMIT' " +
                        "AND JSON_UNQUOTE(JSON_EXTRACT(conflict_detail, '$.prescriptionId')) = CAST(? AS CHAR)",
                Integer.class, id);
        assertThat(submitAudits).isEqualTo(1);

        Session teacher1b = login("teacher1");
        List<Integer> reviewStatuses = runConcurrently(
                () -> doPost(teacher1, "/api/v1/ext/teachers/prescriptions/" + id + "/review",
                        map("action", "APPROVE", "comment", "并发通过 A")),
                () -> doPost(teacher1b, "/api/v1/ext/teachers/prescriptions/" + id + "/review",
                        map("action", "APPROVE", "comment", "并发通过 B")));
        assertThat(reviewStatuses).containsExactlyInAnyOrder(200, 409);
        Map<String, Object> reviewRow = jdbc.queryForMap(
                "SELECT state, lock_version FROM ext_training_prescription WHERE id = ?", id);
        assertThat(reviewRow.get("state")).isEqualTo("APPROVED");
        assertThat(((Number) reviewRow.get("lock_version")).intValue()).isEqualTo(2);
        Integer approveAudits = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_ai_audit_log WHERE event_type = 'MANUAL_REVIEW' AND review_action = 'APPROVE' " +
                        "AND JSON_UNQUOTE(JSON_EXTRACT(conflict_detail, '$.prescriptionId')) = CAST(? AS CHAR)",
                Integer.class, id);
        assertThat(approveAudits).isEqualTo(1);
        Integer approvedNotices = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = 4 AND type = 'PRESCRIPTION_APPROVED' AND link = ?",
                Integer.class, "/student/ext/training?prescriptionId=" + id);
        assertThat(approvedNotices).isEqualTo(1);
        JsonNode timeline = expectOk(doGet(studentA,
                "/api/v1/ext/students/me/prescriptions/" + id + "/timeline"));
        assertThat(timeline.toString()).contains("提交复核").contains("审批通过");
    }
}