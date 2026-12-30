package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 小析桌宠：状态快照（/api/pet/state）与交互日志（/api/pet/interactions）集成测试。
 * <p>真实 MySQL 测试库（health_check_test）+ Flyway；本测试不执行 flyway clean，只清理
 * student_a / student_b 的宠物相关行，避免污染同库其他测试的数据。</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class PetStateIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String PASSWORD = "Demo@1234";
    private static final String STATE_PATH = "/api/pet/state";
    private static final String INTERACTIONS_PATH = "/api/pet/interactions";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    private record Session(MockHttpSession session, String csrf) {
    }

    private Session studentA;
    private Session studentB;
    private long studentAId;
    private long studentBId;

    @Test
    @Order(10)
    @DisplayName("v5 全部动画子阶段与旧版快照均可回读，拒绝非状态的链路名")
    void timelineStatesRoundTrip() throws Exception {
        Map<String, Object> payload = validStateBody();
        for (String phase : List.of("idle", "walk", "run", "seek_blanket", "grab_blanket",
                "cover_blanket", "sleeping_loop", "wake_up", "grabbed", "falling", "impact_fall",
                "recover", "greet_chat", "think_analyze", "emotions_happy", "emotions_negative",
                "exhausted_hydrate", "thinking", "happy")) {
            payload.put("state", phase);
            payload.put("sleeping", "sleeping_loop".equals(phase));
            MvcResult saved = doPost(studentA, STATE_PATH, payload);
            assertThat(saved.getResponse().getStatus()).as(phase).isEqualTo(200);
            assertThat(body(doGet(studentA, STATE_PATH)).path("state").asText()).isEqualTo(phase);
        }
        payload.put("state", "sleep_with_blanket");
        assertValidationError(doPost(studentA, STATE_PATH, payload), "state");
        assertThat(body(doGet(studentA, STATE_PATH)).path("state").asText()).isEqualTo("happy");
    }

    @BeforeAll
    void prepare() throws Exception {
        studentAId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE login = 'student_a'", Long.class);
        studentBId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE login = 'student_b'", Long.class);
        cleanPetData();
        studentA = login("student_a");
        studentB = login("student_b");
    }

    @AfterAll
    void cleanUp() {
        // 仅清理 student_a/student_b 的宠物相关行，保持共享测试库干净
        cleanPetData();
    }

    // =====================================================================
    // 基础工具（沿用仓库 Session/CSRF 模式）
    // =====================================================================

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private String raw(MvcResult result) throws Exception {
        return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session))
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).get("token").asText();
    }

    private Session login(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", PASSWORD)))).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s: %s", login, raw(result)).isEqualTo(200);
        MockHttpSession established = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(established, fetchCsrf(established));
    }

    private MvcResult doGet(Session session, String path) throws Exception {
        return mockMvc.perform(get(path).session(session.session)).andReturn();
    }

    private MvcResult doPost(Session session, String path, Object payload) throws Exception {
        return postRaw(session.session, session.csrf, path, payload == null ? null : json(payload));
    }

    private MvcResult postRaw(MockHttpSession session, String csrf, String path, String content) throws Exception {
        MockHttpServletRequestBuilder builder = post(path).session(session);
        if (csrf != null) {
            builder.header(CSRF_HEADER, csrf);
        }
        if (content != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(content);
        }
        return mockMvc.perform(builder).andReturn();
    }

    // =====================================================================
    // 请求体与断言工具
    // =====================================================================

    /** 一组合法状态快照：x/y 合法、state/facing 合法、blanket 为合法但非默认的值。 */
    private Map<String, Object> validStateBody() {
        Map<String, Object> blanket = new LinkedHashMap<>();
        blanket.put("x", 1000);
        blanket.put("y", 650);
        blanket.put("unlocked", false);
        blanket.put("visible", false);
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("x", 1120);
        m.put("y", 620);
        m.put("state", "sleeping_loop");
        m.put("facing", "left");
        m.put("sleeping", true);
        m.put("scale", 1.25);
        m.put("blanket", blanket);
        m.put("viewportWidth", 1280);
        m.put("viewportHeight", 720);
        return m;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> blanketOf(Map<String, Object> stateBody) {
        return (Map<String, Object>) stateBody.get("blanket");
    }

    private Map<String, Object> interactionBody(String type, String key, Object payload) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (type != null) {
            m.put("type", type);
        }
        if (key != null) {
            m.put("idempotencyKey", key);
        }
        if (payload != null) {
            m.put("payload", payload);
        }
        return m;
    }

    private JsonNode assertValidationError(MvcResult result, String... expectedFields) throws Exception {
        String content = raw(result);
        assertThat(result.getResponse().getStatus()).as("HTTP status for body: %s", content).isEqualTo(422);
        JsonNode error = body(result);
        assertThat(error.path("code").asText()).as("error code for body: %s", content).isEqualTo("VALIDATION_ERROR");
        assertThat(error.path("message").asText()).isNotBlank();
        assertThat(error.path("fieldErrors").isArray()).isTrue();
        List<String> fields = new ArrayList<>();
        for (JsonNode item : error.path("fieldErrors")) {
            assertThat(item.path("field").asText()).isNotBlank();
            assertThat(item.path("message").asText()).isNotBlank();
            fields.add(item.path("field").asText());
        }
        assertThat(fields).as("fieldErrors in %s", content).contains(expectedFields);
        return error;
    }

    private LocalDateTime parseIso(JsonNode node, String field) {
        assertThat(node.path(field).isTextual()).as("%s 应为 ISO 字符串: %s", field, node).isTrue();
        return LocalDateTime.parse(node.path(field).asText());
    }

    private void assertDefaultSnapshot(JsonNode state) {
        assertThat(state.path("x").isNumber()).isTrue();
        assertThat(state.path("x").asDouble()).isEqualTo(1120.0);
        assertThat(state.path("x").isIntegralNumber()).as("契约示例 x 为整数 1120").isTrue();
        assertThat(state.path("y").isNumber()).isTrue();
        assertThat(state.path("y").asDouble()).isEqualTo(620.0);
        assertThat(state.path("y").isIntegralNumber()).as("契约示例 y 为整数 620").isTrue();
        assertThat(state.path("state").asText()).isEqualTo("idle");
        assertThat(state.path("facing").asText()).isEqualTo("right");
        assertThat(state.path("sleeping").isBoolean()).isTrue();
        assertThat(state.path("sleeping").asBoolean()).isFalse();
        assertThat(state.path("scale").asDouble()).isEqualTo(1.0);
        assertThat(state.path("scale").isIntegralNumber()).as("默认 scale 应为 1").isTrue();
        JsonNode blanket = state.path("blanket");
        assertThat(blanket.isObject()).isTrue();
        assertThat(blanket.path("x").asDouble()).isEqualTo(1040.0);
        assertThat(blanket.path("y").asDouble()).isEqualTo(620.0);
        assertThat(blanket.path("x").isIntegralNumber()).isTrue();
        assertThat(blanket.path("y").isIntegralNumber()).isTrue();
        assertThat(blanket.path("unlocked").asBoolean()).isTrue();
        assertThat(blanket.path("visible").asBoolean()).isTrue();
        assertThat(state.path("intimacy").asInt()).isZero();
        assertThat(state.path("persisted").isBoolean()).isTrue();
        assertThat(state.path("persisted").asBoolean()).isFalse();
        assertThat(state.has("updatedAt")).as("默认快照应显式返回 updatedAt:null").isTrue();
        assertThat(state.get("updatedAt").isNull()).isTrue();
        assertThat(state.path("recentInteractions").isArray()).isTrue();
        assertThat(state.path("recentInteractions").size()).isZero();
        assertThat(state.path("interactionCount").asInt()).isZero();
    }

    private void assertRecentEntryShape(JsonNode entry) {
        assertThat(entry.has("id")).isTrue();
        assertThat(entry.has("type")).isTrue();
        assertThat(entry.has("idempotencyKey")).isTrue();
        assertThat(entry.has("intimacyDelta")).isTrue();
        assertThat(entry.has("intimacyTotal")).isTrue();
        assertThat(entry.has("payload")).isTrue();
        assertThat(entry.has("createdAt")).isTrue();
        assertThat(entry.path("payload").isObject()).as("payload 应为 JSON 对象").isTrue();
        assertThat(entry.has("duplicate")).as("recentInteractions 元素不应携带 duplicate 字段").isFalse();
        parseIso(entry, "createdAt");
    }

    // =====================================================================
    // 数据库断言工具
    // =====================================================================

    private void cleanPetData() {
        cleanPetDataFor(studentAId, studentBId);
    }

    private void cleanPetDataFor(long... userIds) {
        for (long userId : userIds) {
            jdbcTemplate.update("DELETE FROM pet_interactions WHERE user_id = ?", userId);
            jdbcTemplate.update("DELETE FROM pet_states WHERE user_id = ?", userId);
        }
    }

    private int petStateCount(long userId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pet_states WHERE user_id = ?", Integer.class, userId);
        return count == null ? 0 : count;
    }

    private int interactionCount(long userId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pet_interactions WHERE user_id = ?", Integer.class, userId);
        return count == null ? 0 : count;
    }

    private int interactionCountByKey(long userId, String key) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pet_interactions WHERE user_id = ? AND idempotency_key = ?",
                Integer.class, userId, key);
        return count == null ? 0 : count;
    }

    private Map<String, Object> petStateRow(long userId) {
        if (petStateCount(userId) == 0) {
            return null;
        }
        return jdbcTemplate.queryForMap("SELECT * FROM pet_states WHERE user_id = ?", userId);
    }

    private Map<String, Object> interactionRow(long userId, String key) {
        return jdbcTemplate.queryForMap(
                "SELECT * FROM pet_interactions WHERE user_id = ? AND idempotency_key = ?", userId, key);
    }

    private int stateIntimacy(long userId) {
        if (petStateCount(userId) == 0) {
            return 0;
        }
        Integer value = jdbcTemplate.queryForObject(
                "SELECT intimacy FROM pet_states WHERE user_id = ?", Integer.class, userId);
        return value == null ? 0 : value;
    }

    private LocalDateTime lastInteractionAt(long userId) {
        if (petStateCount(userId) == 0) {
            return null;
        }
        return jdbcTemplate.queryForObject(
                "SELECT last_interaction_at FROM pet_states WHERE user_id = ?", LocalDateTime.class, userId);
    }

    private double number(Map<String, Object> row, String column) {
        return ((Number) row.get(column)).doubleValue();
    }

    private int integer(Map<String, Object> row, String column) {
        Object value = row.get(column);
        // MySQL Connector/J 默认把 TINYINT(1) 映射为 Boolean，这里统一转成 0/1 便于断言。
        if (value instanceof Boolean flag) {
            return flag ? 1 : 0;
        }
        return ((Number) value).intValue();
    }

    // =====================================================================
    // 1. 鉴权与 CSRF
    // =====================================================================

    @Test
    @Order(1)
    @DisplayName("未登录 GET/POST 返回 401；已登录缺 CSRF POST 返回 403；均不落库")
    void authenticationAndCsrf() throws Exception {
        cleanPetData();

        // 未登录 GET -> 401 UNAUTHORIZED
        MvcResult anonymousGet = mockMvc.perform(get(STATE_PATH)).andReturn();
        assertThat(anonymousGet.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(anonymousGet).path("code").asText()).isEqualTo("UNAUTHORIZED");

        // 未登录 POST：匿名会话先取 CSRF 以越过 CSRF 过滤，随后被鉴权拦截 -> 401
        MockHttpSession anonymousSession = new MockHttpSession();
        String anonymousCsrf = fetchCsrf(anonymousSession);
        MvcResult anonymousPostState = postRaw(anonymousSession, anonymousCsrf, STATE_PATH, json(validStateBody()));
        assertThat(anonymousPostState.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(anonymousPostState).path("code").asText()).isEqualTo("UNAUTHORIZED");
        MvcResult anonymousPostInteraction = postRaw(anonymousSession, anonymousCsrf, INTERACTIONS_PATH,
                json(interactionBody("sleep_with_blanket", "sleep-20261230-abc123", null)));
        assertThat(anonymousPostInteraction.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(anonymousPostInteraction).path("code").asText()).isEqualTo("UNAUTHORIZED");

        // 已登录但缺 CSRF -> 403 CSRF_INVALID
        MvcResult noCsrfState = postRaw(studentA.session, null, STATE_PATH, json(validStateBody()));
        assertThat(noCsrfState.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(noCsrfState).path("code").asText()).isEqualTo("CSRF_INVALID");
        MvcResult noCsrfInteraction = postRaw(studentA.session, null, INTERACTIONS_PATH,
                json(interactionBody("sleep_with_blanket", "sleep-20261230-abc123", null)));
        assertThat(noCsrfInteraction.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(noCsrfInteraction).path("code").asText()).isEqualTo("CSRF_INVALID");

        // 所有被拒绝的请求均未落库
        assertThat(petStateCount(studentAId)).isZero();
        assertThat(petStateCount(studentBId)).isZero();
        assertThat(interactionCount(studentAId)).isZero();
        assertThat(interactionCount(studentBId)).isZero();
    }

    // =====================================================================
    // 2. 首次 GET 默认快照
    // =====================================================================

    @Test
    @Order(2)
    @DisplayName("首次 GET 返回默认快照：persisted=false、updatedAt=null、默认 blanket/intimacy，且不落库")
    void firstGetReturnsDefaultSnapshot() throws Exception {
        cleanPetData();

        MvcResult result = doGet(studentA, STATE_PATH);
        assertThat(result.getResponse().getStatus()).as(raw(result)).isEqualTo(200);
        JsonNode state = body(result);
        assertDefaultSnapshot(state);
        assertThat(state.path("blanket").has("x")).isTrue();
        assertThat(state.path("blanket").has("y")).isTrue();
        assertThat(state.path("blanket").has("unlocked")).isTrue();
        assertThat(state.path("blanket").has("visible")).isTrue();

        // 默认快照不落库
        assertThat(petStateCount(studentAId)).isZero();
        assertThat(petStateCount(studentBId)).isZero();
    }

    // =====================================================================
    // 3. POST 状态：持久化、回读、隔离、省略 blanket、未知字段忽略
    // =====================================================================

    @Test
    @Order(3)
    @DisplayName("POST 合法状态 -> 200 持久化；GET 回读一致；student_b 不受影响；省略 blanket 保留现有；scale 默认 1；未知字段忽略")
    void saveStatePersistsAndReloads() throws Exception {
        cleanPetData();

        Map<String, Object> payload = validStateBody();
        payload.put("zoom", 1.5);              // 未知字段：应被忽略，不得当作 scale
        payload.put("unknownField", "ignored"); // 未知字段：应被忽略

        MvcResult postResult = doPost(studentA, STATE_PATH, payload);
        assertThat(postResult.getResponse().getStatus()).as(raw(postResult)).isEqualTo(200);
        JsonNode saved = body(postResult);
        assertThat(saved.path("persisted").asBoolean()).isTrue();
        assertThat(saved.path("x").asDouble()).isEqualTo(1120.0);
        assertThat(saved.path("x").isIntegralNumber()).isTrue();
        assertThat(saved.path("y").asDouble()).isEqualTo(620.0);
        assertThat(saved.path("state").asText()).isEqualTo("sleeping_loop");
        assertThat(saved.path("facing").asText()).isEqualTo("left");
        assertThat(saved.path("sleeping").asBoolean()).isTrue();
        assertThat(saved.path("scale").asDouble()).isEqualTo(1.25);
        JsonNode savedBlanket = saved.path("blanket");
        assertThat(savedBlanket.path("x").asDouble()).isEqualTo(1000.0);
        assertThat(savedBlanket.path("y").asDouble()).isEqualTo(650.0);
        assertThat(savedBlanket.path("unlocked").asBoolean()).isFalse();
        assertThat(savedBlanket.path("visible").asBoolean()).isFalse();
        assertThat(saved.path("intimacy").asInt()).isZero();
        assertThat(saved.path("recentInteractions").isArray()).isTrue();
        assertThat(saved.path("recentInteractions").size()).isZero();
        assertThat(saved.path("interactionCount").asInt()).isZero();
        LocalDateTime savedUpdatedAt = parseIso(saved, "updatedAt");

        // 落库校验
        assertThat(petStateCount(studentAId)).isEqualTo(1);
        Map<String, Object> row = petStateRow(studentAId);
        assertThat(number(row, "x")).isEqualTo(1120.0);
        assertThat(number(row, "y")).isEqualTo(620.0);
        assertThat(row.get("state")).isEqualTo("sleeping_loop");
        assertThat(row.get("facing")).isEqualTo("left");
        assertThat(integer(row, "sleeping")).isEqualTo(1);
        assertThat(number(row, "scale")).isEqualTo(1.25);
        assertThat(number(row, "blanket_x")).isEqualTo(1000.0);
        assertThat(number(row, "blanket_y")).isEqualTo(650.0);
        assertThat(integer(row, "blanket_unlocked")).isZero();
        assertThat(integer(row, "blanket_visible")).isZero();
        assertThat(integer(row, "intimacy")).isZero();

        // GET 回读与 POST 响应一致
        MvcResult getResult = doGet(studentA, STATE_PATH);
        assertThat(getResult.getResponse().getStatus()).as(raw(getResult)).isEqualTo(200);
        JsonNode loaded = body(getResult);
        assertThat(loaded.path("persisted").asBoolean()).isTrue();
        assertThat(loaded.path("x").asDouble()).isEqualTo(1120.0);
        assertThat(loaded.path("y").asDouble()).isEqualTo(620.0);
        assertThat(loaded.path("state").asText()).isEqualTo("sleeping_loop");
        assertThat(loaded.path("facing").asText()).isEqualTo("left");
        assertThat(loaded.path("sleeping").asBoolean()).isTrue();
        assertThat(loaded.path("scale").asDouble()).isEqualTo(1.25);
        assertThat(loaded.path("blanket").path("x").asDouble()).isEqualTo(1000.0);
        assertThat(loaded.path("blanket").path("y").asDouble()).isEqualTo(650.0);
        assertThat(loaded.path("blanket").path("unlocked").asBoolean()).isFalse();
        assertThat(loaded.path("blanket").path("visible").asBoolean()).isFalse();
        assertThat(loaded.path("intimacy").asInt()).isZero();
        assertThat(parseIso(loaded, "updatedAt")).isEqualTo(savedUpdatedAt);

        // student_b 完全隔离：仍是默认快照且不落库
        MvcResult bResult = doGet(studentB, STATE_PATH);
        assertThat(bResult.getResponse().getStatus()).as(raw(bResult)).isEqualTo(200);
        assertDefaultSnapshot(body(bResult));
        assertThat(petStateCount(studentBId)).isZero();

        // 第二次 POST：省略 blanket 应保留现有 blanket；省略 scale 应回到默认 1
        Map<String, Object> second = new LinkedHashMap<>();
        second.put("x", 900);
        second.put("y", 500);
        second.put("state", "idle");
        second.put("facing", "right");
        second.put("sleeping", false);
        second.put("viewportWidth", 1280);
        second.put("viewportHeight", 720);
        MvcResult secondResult = doPost(studentA, STATE_PATH, second);
        assertThat(secondResult.getResponse().getStatus()).as(raw(secondResult)).isEqualTo(200);
        JsonNode secondSaved = body(secondResult);
        assertThat(secondSaved.path("persisted").asBoolean()).isTrue();
        assertThat(secondSaved.path("x").asDouble()).isEqualTo(900.0);
        assertThat(secondSaved.path("y").asDouble()).isEqualTo(500.0);
        assertThat(secondSaved.path("state").asText()).isEqualTo("idle");
        assertThat(secondSaved.path("facing").asText()).isEqualTo("right");
        assertThat(secondSaved.path("sleeping").asBoolean()).isFalse();
        assertThat(secondSaved.path("scale").asDouble()).isEqualTo(1.0);
        assertThat(secondSaved.path("scale").isIntegralNumber()).as("默认 scale 输出为 1").isTrue();
        assertThat(secondSaved.path("blanket").path("x").asDouble()).isEqualTo(1000.0);
        assertThat(secondSaved.path("blanket").path("y").asDouble()).isEqualTo(650.0);
        assertThat(secondSaved.path("blanket").path("unlocked").asBoolean()).isFalse();
        assertThat(secondSaved.path("blanket").path("visible").asBoolean()).isFalse();
        assertThat(secondSaved.path("intimacy").asInt()).isZero();

        // 仍只有一行状态；blanket 值在 DB 中保留
        assertThat(petStateCount(studentAId)).isEqualTo(1);
        Map<String, Object> secondRow = petStateRow(studentAId);
        assertThat(number(secondRow, "x")).isEqualTo(900.0);
        assertThat(number(secondRow, "blanket_x")).isEqualTo(1000.0);
        assertThat(number(secondRow, "blanket_y")).isEqualTo(650.0);
        assertThat(integer(secondRow, "blanket_unlocked")).isZero();
        assertThat(integer(secondRow, "blanket_visible")).isZero();
        assertThat(number(secondRow, "scale")).isEqualTo(1.0);

        // GET 再次确认保留
        JsonNode secondLoaded = body(doGet(studentA, STATE_PATH));
        assertThat(secondLoaded.path("blanket").path("x").asDouble()).isEqualTo(1000.0);
        assertThat(secondLoaded.path("blanket").path("y").asDouble()).isEqualTo(650.0);
        assertThat(secondLoaded.path("blanket").path("unlocked").asBoolean()).isFalse();
        assertThat(secondLoaded.path("blanket").path("visible").asBoolean()).isFalse();
    }

    // =====================================================================
    // 4. POST 状态非法参数：全部 422 且不落库
    // =====================================================================

    @Test
    @Order(4)
    @DisplayName("POST 状态非法参数全部 422 VALIDATION_ERROR 且不落库（x/y/state/facing/sleeping/scale/blanket/viewport）")
    void invalidStatePayloadsAreRejected() throws Exception {
        // 只清 student_b，保留 student_a 的现有行用于验证非法请求不会改动已有数据
        cleanPetDataFor(studentBId);
        Map<String, Object> aBefore = petStateRow(studentAId);
        assertThat(petStateCount(studentBId)).isZero();

        // x 越界
        Map<String, Object> body = validStateBody();
        body.put("x", -1);
        expectStateInvalid(body, "x");

        body = validStateBody();
        body.put("x", 99999);
        expectStateInvalid(body, "x");

        body = validStateBody();
        body.put("x", "not-a-number");
        expectStateInvalid(body, "x");

        // x > viewportWidth / y > viewportHeight
        body = validStateBody();
        body.put("x", 1120);
        body.put("viewportWidth", 1000);
        expectStateInvalid(body, "x");

        body = validStateBody();
        body.put("y", 620);
        body.put("viewportHeight", 600);
        blanketOf(body).put("y", 590);
        expectStateInvalid(body, "y");

        // 缺少必填 x/y
        body = validStateBody();
        body.remove("x");
        body.remove("y");
        expectStateInvalid(body, "x", "y");

        // state / facing
        body = validStateBody();
        body.put("state", "unknown");
        expectStateInvalid(body, "state");

        body = validStateBody();
        body.remove("state");
        expectStateInvalid(body, "state");

        body = validStateBody();
        body.put("facing", "up");
        expectStateInvalid(body, "facing");

        body = validStateBody();
        body.remove("facing");
        expectStateInvalid(body, "facing");

        // sleeping 缺失 / 非布尔值（字符串、数字均拒绝）
        body = validStateBody();
        body.remove("sleeping");
        expectStateInvalid(body, "sleeping");

        body = validStateBody();
        body.put("sleeping", "yes");
        expectStateInvalid(body, "sleeping");

        body = validStateBody();
        body.put("sleeping", 1);
        expectStateInvalid(body, "sleeping");

        // scale 越界 / 非数值
        body = validStateBody();
        body.put("scale", 9);
        expectStateInvalid(body, "scale");

        body = validStateBody();
        body.put("scale", 0.4);
        expectStateInvalid(body, "scale");

        body = validStateBody();
        body.put("scale", "big");
        expectStateInvalid(body, "scale");

        // blanket 越界 / 类型错误
        body = validStateBody();
        blanketOf(body).put("x", -1);
        expectStateInvalid(body, "blanket.x");

        body = validStateBody();
        blanketOf(body).put("y", 99999);
        expectStateInvalid(body, "blanket.y");

        body = validStateBody();
        blanketOf(body).put("x", 1300); // viewportWidth = 1280
        expectStateInvalid(body, "blanket.x");

        body = validStateBody();
        blanketOf(body).put("x", "left");
        expectStateInvalid(body, "blanket.x");

        body = validStateBody();
        blanketOf(body).put("unlocked", "yes");
        expectStateInvalid(body, "blanket.unlocked");

        body = validStateBody();
        blanketOf(body).remove("visible");
        expectStateInvalid(body, "blanket.visible");

        body = validStateBody();
        body.put("blanket", "not-an-object");
        expectStateInvalid(body, "blanket");

        // viewport 非正整数 / 超上限 / 非整数
        body = validStateBody();
        body.put("viewportWidth", 0);
        expectStateInvalid(body, "viewportWidth");

        body = validStateBody();
        body.put("viewportWidth", 9000);
        expectStateInvalid(body, "viewportWidth");

        body = validStateBody();
        body.put("viewportWidth", 12.5);
        expectStateInvalid(body, "viewportWidth");

        body = validStateBody();
        body.put("viewportHeight", -5);
        expectStateInvalid(body, "viewportHeight");

        // 同时缺少多个必填字段时，应汇总字段错误
        body = validStateBody();
        body.remove("x");
        body.remove("state");
        expectStateInvalid(body, "x", "state");

        // 以 student_a 身份提交非法状态：同样 422，且不覆盖已有快照
        Map<String, Object> invalidForA = validStateBody();
        invalidForA.put("x", -1);
        MvcResult aInvalid = doPost(studentA, STATE_PATH, invalidForA);
        assertValidationError(aInvalid, "x");
        Map<String, Object> aAfter = petStateRow(studentAId);
        if (aBefore == null) {
            assertThat(aAfter).isNull();
        } else {
            assertThat(aAfter.get("x")).isEqualTo(aBefore.get("x"));
            assertThat(aAfter.get("y")).isEqualTo(aBefore.get("y"));
            assertThat(aAfter.get("state")).isEqualTo(aBefore.get("state"));
            assertThat(aAfter.get("intimacy")).isEqualTo(aBefore.get("intimacy"));
            assertThat(aAfter.get("updated_at")).isEqualTo(aBefore.get("updated_at"));
        }

        // student_b 始终没有落库，也没有交互记录
        assertThat(petStateCount(studentBId)).isZero();
        assertThat(interactionCount(studentBId)).isZero();
    }

    private void expectStateInvalid(Map<String, Object> payload, String... fields) throws Exception {
        MvcResult result = doPost(studentB, STATE_PATH, payload);
        assertValidationError(result, fields);
        assertThat(petStateCount(studentBId)).as("非法状态请求不得落库（student_b）").isZero();
        assertThat(interactionCount(studentBId)).as("非法状态请求不得写入交互（student_b）").isZero();
    }

    // =====================================================================
    // 5. 交互：幂等、权威增量、聚合、隔离
    // =====================================================================

    @Test
    @Order(5)
    @DisplayName("交互：首次 +5/重放幂等/新 key 结算；状态行缺失时自动建默认快照；GET 最近 10 条倒序与总数；student_b 独立")
    void interactionsSettlementAndIdempotency() throws Exception {
        cleanPetData();
        assertThat(petStateCount(studentAId)).isZero();
        assertThat(petStateCount(studentBId)).isZero();

        // ---- 首次 sleep_with_blanket：状态行不存在时先建默认快照，再 +5 ----
        String sleepKey = "sleep-20261230-abc123";
        MvcResult firstResult = doPost(studentA, INTERACTIONS_PATH,
                interactionBody("sleep_with_blanket", sleepKey, map("blanketX", 1040, "blanketY", 620)));
        assertThat(firstResult.getResponse().getStatus()).as(raw(firstResult)).isEqualTo(200);
        JsonNode first = body(firstResult);
        long firstId = first.path("id").asLong();
        assertThat(firstId).isPositive();
        assertThat(first.path("type").asText()).isEqualTo("sleep_with_blanket");
        assertThat(first.path("idempotencyKey").asText()).isEqualTo(sleepKey);
        assertThat(first.path("intimacyDelta").asInt()).isEqualTo(5);
        assertThat(first.path("intimacyTotal").asInt()).isEqualTo(5);
        assertThat(first.path("duplicate").isBoolean()).isTrue();
        assertThat(first.path("duplicate").asBoolean()).isFalse();
        assertThat(first.path("payload").path("blanketX").asInt()).isEqualTo(1040);
        assertThat(first.path("payload").path("blanketY").asInt()).isEqualTo(620);
        LocalDateTime firstCreatedAt = parseIso(first, "createdAt");

        // 状态行被创建为默认快照并累计亲密度
        assertThat(petStateCount(studentAId)).isEqualTo(1);
        Map<String, Object> autoState = petStateRow(studentAId);
        assertThat(number(autoState, "x")).isEqualTo(1120.0);
        assertThat(number(autoState, "y")).isEqualTo(620.0);
        assertThat(autoState.get("state")).isEqualTo("idle");
        assertThat(autoState.get("facing")).isEqualTo("right");
        assertThat(integer(autoState, "sleeping")).isZero();
        assertThat(number(autoState, "scale")).isEqualTo(1.0);
        assertThat(number(autoState, "blanket_x")).isEqualTo(1040.0);
        assertThat(number(autoState, "blanket_y")).isEqualTo(620.0);
        assertThat(integer(autoState, "blanket_unlocked")).isEqualTo(1);
        assertThat(integer(autoState, "blanket_visible")).isEqualTo(1);
        assertThat(integer(autoState, "intimacy")).isEqualTo(5);
        LocalDateTime lastAfterFirst = lastInteractionAt(studentAId);
        assertThat(lastAfterFirst).isNotNull();

        assertThat(interactionCount(studentAId)).isEqualTo(1);
        Map<String, Object> firstRow = interactionRow(studentAId, sleepKey);
        assertThat(integer(firstRow, "intimacy_delta")).isEqualTo(5);
        assertThat(integer(firstRow, "intimacy_total")).isEqualTo(5);
        assertThat(firstRow.get("type")).isEqualTo("sleep_with_blanket");
        assertThat(integer(firstRow, "id")).isEqualTo((int) firstId);
        assertThat(objectMapper.readTree(String.valueOf(firstRow.get("payload"))).path("blanketX").asInt())
                .isEqualTo(1040);

        // ---- 同 key 同 payload 重放：同 id、duplicate=true、不新增行/不累加 ----
        MvcResult replayResult = doPost(studentA, INTERACTIONS_PATH,
                interactionBody("sleep_with_blanket", sleepKey, map("blanketX", 1040, "blanketY", 620)));
        assertThat(replayResult.getResponse().getStatus()).as(raw(replayResult)).isEqualTo(200);
        JsonNode replay = body(replayResult);
        assertThat(replay.path("id").asLong()).isEqualTo(firstId);
        assertThat(replay.path("idempotencyKey").asText()).isEqualTo(sleepKey);
        assertThat(replay.path("type").asText()).isEqualTo("sleep_with_blanket");
        assertThat(replay.path("intimacyDelta").asInt()).isEqualTo(5);
        assertThat(replay.path("intimacyTotal").asInt()).isEqualTo(5);
        assertThat(replay.path("duplicate").asBoolean()).isTrue();
        assertThat(replay.path("payload").path("blanketX").asInt()).isEqualTo(1040);
        assertThat(parseIso(replay, "createdAt")).isEqualTo(firstCreatedAt);
        assertThat(interactionCount(studentAId)).isEqualTo(1);
        assertThat(stateIntimacy(studentAId)).isEqualTo(5);
        assertThat(lastInteractionAt(studentAId)).isEqualTo(lastAfterFirst);

        // ---- 同 key 但换 type/payload 重放：仍返回原始记录，不改变任何状态 ----
        MvcResult replayDifferent = doPost(studentA, INTERACTIONS_PATH,
                interactionBody("wake_up", sleepKey, map("different", true)));
        assertThat(replayDifferent.getResponse().getStatus()).as(raw(replayDifferent)).isEqualTo(200);
        JsonNode replayDiff = body(replayDifferent);
        assertThat(replayDiff.path("id").asLong()).isEqualTo(firstId);
        assertThat(replayDiff.path("type").asText()).isEqualTo("sleep_with_blanket");
        assertThat(replayDiff.path("intimacyDelta").asInt()).isEqualTo(5);
        assertThat(replayDiff.path("intimacyTotal").asInt()).isEqualTo(5);
        assertThat(replayDiff.path("duplicate").asBoolean()).isTrue();
        assertThat(replayDiff.path("payload").path("blanketX").asInt()).isEqualTo(1040);
        assertThat(replayDiff.path("payload").has("different")).isFalse();
        assertThat(interactionCount(studentAId)).isEqualTo(1);
        assertThat(stateIntimacy(studentAId)).isEqualTo(5);
        assertThat(lastInteractionAt(studentAId)).isEqualTo(lastAfterFirst);

        // ---- 新 key：wake_up +2 -> 7（key 长度恰为 8，payload 省略 => {}） ----
        MvcResult wakeResult = doPost(studentA, INTERACTIONS_PATH,
                interactionBody("wake_up", "wake0001", null));
        assertThat(wakeResult.getResponse().getStatus()).as(raw(wakeResult)).isEqualTo(200);
        JsonNode wake = body(wakeResult);
        long wakeId = wake.path("id").asLong();
        assertThat(wakeId).isGreaterThan(firstId);
        assertThat(wake.path("duplicate").asBoolean()).isFalse();
        assertThat(wake.path("type").asText()).isEqualTo("wake_up");
        assertThat(wake.path("intimacyDelta").asInt()).isEqualTo(2);
        assertThat(wake.path("intimacyTotal").asInt()).isEqualTo(7);
        assertThat(wake.path("payload").isObject()).isTrue();
        assertThat(wake.path("payload").size()).isZero();
        parseIso(wake, "createdAt");
        assertThat(interactionCount(studentAId)).isEqualTo(2);
        assertThat(stateIntimacy(studentAId)).isEqualTo(7);
        String omittedPayloadJson = jdbcTemplate.queryForObject(
                "SELECT payload FROM pet_interactions WHERE user_id = ? AND idempotency_key = ?",
                String.class, studentAId, "wake0001");
        assertThat(objectMapper.readTree(omittedPayloadJson).size()).isZero();

        // ---- 其余类型：comfort +4, fall_recover +3, drag_drop +1, reset_position 0 ----
        assertInteraction(studentA, "comfort", "comfort-01", Map.of("mood", "calm"), 4, 11, false);
        assertInteraction(studentA, "fall_recover", "fall-0001", null, 3, 14, false);
        assertInteraction(studentA, "drag_drop", "drag-0001", null, 1, 15, false);
        assertInteraction(studentA, "reset_position", "reset-001", null, 0, 15, false);
        assertThat(interactionCount(studentAId)).isEqualTo(6);
        assertThat(stateIntimacy(studentAId)).isEqualTo(15);

        // ---- 连续再记 6 条 wake_up，使总数达到 12；第 12 条 payload 恰为 2000 字符（边界值应接受） ----
        Map<String, Object> boundaryPayload = map("blob", "x".repeat(1989)); // 序列化后恰 2000 字符
        int expectedTotal = 15;
        for (int i = 2; i <= 7; i++) {
            String key = i == 7 ? "wake-" + "0".repeat(75) : "wake000" + i; // 最后一条 key 恰为 80 字符
            expectedTotal += 2;
            Object payload = i == 7 ? boundaryPayload : null;
            JsonNode result = assertInteraction(studentA, "wake_up", key, payload, 2, expectedTotal, false);
            if (i == 7) {
                assertThat(result.path("payload").path("blob").asText()).hasSize(1989);
            }
        }
        assertThat(interactionCount(studentAId)).isEqualTo(12);
        assertThat(stateIntimacy(studentAId)).isEqualTo(27);
        assertThat(lastInteractionAt(studentAId)).isAfter(lastAfterFirst);

        // ---- GET 聚合：interactionCount=12、intimacy=27、最近 10 条按 created_at DESC,id DESC ----
        MvcResult getResult = doGet(studentA, STATE_PATH);
        assertThat(getResult.getResponse().getStatus()).as(raw(getResult)).isEqualTo(200);
        JsonNode state = body(getResult);
        assertThat(state.path("persisted").asBoolean()).isTrue();
        assertThat(state.path("intimacy").asInt()).isEqualTo(27);
        assertThat(state.path("interactionCount").asInt()).isEqualTo(12);
        JsonNode recent = state.path("recentInteractions");
        assertThat(recent.isArray()).isTrue();
        assertThat(recent.size()).isEqualTo(10);
        List<String> expectedTypes = List.of(
                "wake_up", "wake_up", "wake_up", "wake_up", "wake_up", "wake_up",
                "reset_position", "drag_drop", "fall_recover", "comfort");
        List<Integer> expectedDeltas = List.of(2, 2, 2, 2, 2, 2, 0, 1, 3, 4);
        List<Integer> expectedTotals = List.of(27, 25, 23, 21, 19, 17, 15, 15, 14, 11);
        long previousId = Long.MAX_VALUE;
        for (int i = 0; i < recent.size(); i++) {
            JsonNode entry = recent.get(i);
            assertRecentEntryShape(entry);
            assertThat(entry.path("type").asText()).as("recent[%d].type", i).isEqualTo(expectedTypes.get(i));
            assertThat(entry.path("intimacyDelta").asInt()).as("recent[%d].intimacyDelta", i)
                    .isEqualTo(expectedDeltas.get(i));
            assertThat(entry.path("intimacyTotal").asInt()).as("recent[%d].intimacyTotal", i)
                    .isEqualTo(expectedTotals.get(i));
            long id = entry.path("id").asLong();
            assertThat(id).as("recent 应按 id 倒序").isLessThan(previousId);
            previousId = id;
        }
        // 最近 10 条不包含最早的两条（sleep_with_blanket 与 wake0001）
        assertThat(recent.findValuesAsText("idempotencyKey"))
                .doesNotContain(sleepKey, "wake0001")
                .contains("wake-" + "0".repeat(75), "reset-001", "comfort-01");
        assertThat(recent.get(0).path("payload").path("blob").asText()).hasSize(1989);
        assertThat(recent.get(9).path("idempotencyKey").asText()).isEqualTo("comfort-01");

        // ---- POST 状态不应重置亲密度/交互记录 ----
        Map<String, Object> statePayload = new LinkedHashMap<>();
        statePayload.put("x", 800);
        statePayload.put("y", 450);
        statePayload.put("state", "thinking");
        statePayload.put("facing", "left");
        statePayload.put("sleeping", false);
        statePayload.put("scale", 1.1);
        statePayload.put("viewportWidth", 1280);
        statePayload.put("viewportHeight", 720);
        MvcResult stateSave = doPost(studentA, STATE_PATH, statePayload);
        assertThat(stateSave.getResponse().getStatus()).as(raw(stateSave)).isEqualTo(200);
        JsonNode stateSaved = body(stateSave);
        assertThat(stateSaved.path("persisted").asBoolean()).isTrue();
        assertThat(stateSaved.path("x").asDouble()).isEqualTo(800.0);
        assertThat(stateSaved.path("y").asDouble()).isEqualTo(450.0);
        assertThat(stateSaved.path("state").asText()).isEqualTo("thinking");
        assertThat(stateSaved.path("facing").asText()).isEqualTo("left");
        assertThat(stateSaved.path("scale").asDouble()).isEqualTo(1.1);
        assertThat(stateSaved.path("blanket").path("x").asDouble()).isEqualTo(1040.0);
        assertThat(stateSaved.path("intimacy").asInt()).isEqualTo(27);
        assertThat(stateSaved.path("interactionCount").asInt()).isEqualTo(12);
        assertThat(stateSaved.path("recentInteractions").size()).isEqualTo(10);
        assertThat(stateIntimacy(studentAId)).isEqualTo(27);
        assertThat(interactionCount(studentAId)).isEqualTo(12);

        // ---- student_b 独立：默认快照；同 key 可独立生效；不影响 student_a ----
        MvcResult bGetBefore = doGet(studentB, STATE_PATH);
        assertThat(bGetBefore.getResponse().getStatus()).as(raw(bGetBefore)).isEqualTo(200);
        assertDefaultSnapshot(body(bGetBefore));
        assertThat(petStateCount(studentBId)).isZero();

        MvcResult bFirst = doPost(studentB, INTERACTIONS_PATH,
                interactionBody("sleep_with_blanket", sleepKey, map("blanketX", 910, "blanketY", 600)));
        assertThat(bFirst.getResponse().getStatus()).as(raw(bFirst)).isEqualTo(200);
        JsonNode bFirstNode = body(bFirst);
        assertThat(bFirstNode.path("duplicate").asBoolean()).isFalse();
        assertThat(bFirstNode.path("id").asLong()).isNotEqualTo(firstId);
        assertThat(bFirstNode.path("intimacyDelta").asInt()).isEqualTo(5);
        assertThat(bFirstNode.path("intimacyTotal").asInt()).isEqualTo(5);
        assertThat(interactionCount(studentBId)).isEqualTo(1);
        assertThat(stateIntimacy(studentBId)).isEqualTo(5);
        assertThat(petStateCount(studentBId)).isEqualTo(1);
        // A 不受 B 影响
        assertThat(interactionCount(studentAId)).isEqualTo(12);
        assertThat(stateIntimacy(studentAId)).isEqualTo(27);
        assertThat(interactionCountByKey(studentAId, sleepKey)).isEqualTo(1);
        JsonNode aAfterB = body(doGet(studentA, STATE_PATH));
        assertThat(aAfterB.path("intimacy").asInt()).isEqualTo(27);
        assertThat(aAfterB.path("interactionCount").asInt()).isEqualTo(12);
        assertThat(aAfterB.path("x").asDouble()).isEqualTo(800.0);
        assertThat(aAfterB.path("state").asText()).isEqualTo("thinking");
        JsonNode bAfter = body(doGet(studentB, STATE_PATH));
        assertThat(bAfter.path("persisted").asBoolean()).isTrue();
        assertThat(bAfter.path("intimacy").asInt()).isEqualTo(5);
        assertThat(bAfter.path("interactionCount").asInt()).isEqualTo(1);
        assertThat(bAfter.path("recentInteractions").size()).isEqualTo(1);
        assertThat(bAfter.path("recentInteractions").get(0).path("idempotencyKey").asText()).isEqualTo(sleepKey);
    }

    private JsonNode assertInteraction(Session session, String type, String key, Object payload,
                                       int expectedDelta, int expectedTotal, boolean expectedDuplicate) throws Exception {
        MvcResult result = doPost(session, INTERACTIONS_PATH, interactionBody(type, key, payload));
        assertThat(result.getResponse().getStatus()).as("interaction %s/%s -> %s", type, key, raw(result))
                .isEqualTo(200);
        JsonNode node = body(result);
        assertThat(node.path("type").asText()).isEqualTo(type);
        assertThat(node.path("idempotencyKey").asText()).isEqualTo(key);
        assertThat(node.path("intimacyDelta").asInt()).as("delta %s", type).isEqualTo(expectedDelta);
        assertThat(node.path("intimacyTotal").asInt()).as("total %s", type).isEqualTo(expectedTotal);
        assertThat(node.path("duplicate").asBoolean()).isEqualTo(expectedDuplicate);
        assertThat(node.path("payload").isObject()).isTrue();
        parseIso(node, "createdAt");
        return node;
    }

    // =====================================================================
    // 6. 交互非法参数：全部 422 且不落库
    // =====================================================================

    @Test
    @Order(6)
    @DisplayName("交互非法参数全部 422 VALIDATION_ERROR 且不落库（type/idempotencyKey/payload）")
    void invalidInteractionPayloadsAreRejected() throws Exception {
        int bInteractionsBefore = interactionCount(studentBId);
        int bIntimacyBefore = stateIntimacy(studentBId);
        LocalDateTime bLastBefore = lastInteractionAt(studentBId);
        int aInteractionsBefore = interactionCount(studentAId);
        int aIntimacyBefore = stateIntimacy(studentAId);

        // 缺 type
        expectInteractionInvalid(studentB, interactionBody(null, "valid-key-01", null), "type");
        // 非法 type
        expectInteractionInvalid(studentB, interactionBody("unknown", "valid-key-01", null), "type");
        expectInteractionInvalid(studentB, interactionBody("sleep", "valid-key-01", null), "type");
        // 非字符串 type
        expectInteractionInvalid(studentB, map("type", 123, "idempotencyKey", "valid-key-01"), "type");
        // 缺 idempotencyKey
        expectInteractionInvalid(studentB, interactionBody("wake_up", null, null), "idempotencyKey");
        // key 过短（7 字符）
        expectInteractionInvalid(studentB, interactionBody("wake_up", "abc1234", null), "idempotencyKey");
        // key 过长（81 字符）
        expectInteractionInvalid(studentB, interactionBody("wake_up", "k".repeat(81), null), "idempotencyKey");
        // key 含空格
        expectInteractionInvalid(studentB, interactionBody("wake_up", "sleep 20261230", null), "idempotencyKey");
        // key 含非法字符
        expectInteractionInvalid(studentB, interactionBody("wake_up", "sleep@20261230", null), "idempotencyKey");
        expectInteractionInvalid(studentB, interactionBody("wake_up", "sleep/20261230", null), "idempotencyKey");
        // 非字符串 key
        expectInteractionInvalid(studentB, map("type", "wake_up", "idempotencyKey", 12345678), "idempotencyKey");
        // payload 序列化后 2001 字符（超 2000 上限 1 字符）
        expectInteractionInvalid(studentB,
                interactionBody("wake_up", "valid-key-02", map("blob", "x".repeat(1990))), "payload");
        // payload 非 JSON 对象
        expectInteractionInvalid(studentB,
                interactionBody("wake_up", "valid-key-02", List.of("a", "b")), "payload");
        expectInteractionInvalid(studentB,
                interactionBody("wake_up", "valid-key-02", "just-a-string"), "payload");
        // 多个字段同时非法：应全部汇总
        expectInteractionInvalid(studentB, map("payload", map("blob", "x".repeat(1990))),
                "type", "idempotencyKey", "payload");
        // 缺 type 且缺 key
        expectInteractionInvalid(studentB, map("payload", map("a", 1)), "type", "idempotencyKey");

        // 以 student_a 身份发送非法交互：同样 422 且无新增
        MvcResult aInvalid = doPost(studentA, INTERACTIONS_PATH,
                interactionBody("bogus", "a-invalid-01", null));
        assertValidationError(aInvalid, "type");
        assertThat(interactionCountByKey(studentAId, "a-invalid-01")).isZero();

        // 所有非法请求均未落库、未改亲密度/时间
        assertThat(interactionCount(studentBId)).isEqualTo(bInteractionsBefore);
        assertThat(stateIntimacy(studentBId)).isEqualTo(bIntimacyBefore);
        assertThat(lastInteractionAt(studentBId)).isEqualTo(bLastBefore);
        assertThat(interactionCount(studentAId)).isEqualTo(aInteractionsBefore);
        assertThat(stateIntimacy(studentAId)).isEqualTo(aIntimacyBefore);
        assertThat(interactionCountByKey(studentBId, "valid-key-01")).isZero();
        assertThat(interactionCountByKey(studentBId, "valid-key-02")).isZero();
    }

    private void expectInteractionInvalid(Session session, Object payload, String... fields) throws Exception {
        MvcResult result = doPost(session, INTERACTIONS_PATH, payload);
        assertValidationError(result, fields);
    }

    // =====================================================================
    // 7. 并发同 key：唯一键兜底，只生效一次
    // =====================================================================

    @Test
    @Order(7)
    @DisplayName("并发重复提交同 key：全部 200，仅一次 duplicate=false、同 id，DB 仅 1 行且亲密度只加一次")
    void concurrentDuplicateInteractionIsIdempotent() throws Exception {
        String key = "concurrent-key-01";
        int beforeInteractions = interactionCount(studentBId);
        int beforeIntimacy = stateIntimacy(studentBId);
        assertThat(interactionCountByKey(studentBId, key)).isZero();

        // 每个线程使用独立的登录会话，模拟并发客户端
        List<Session> sessions = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            sessions.add(login("student_b"));
        }
        Map<String, Object> payload = interactionBody("comfort", key, map("source", "concurrent"));

        ExecutorService pool = Executors.newFixedThreadPool(4);
        List<JsonNode> results = new ArrayList<>();
        try {
            CountDownLatch ready = new CountDownLatch(4);
            CountDownLatch start = new CountDownLatch(1);
            List<Future<MvcResult>> futures = new ArrayList<>();
            for (Session session : sessions) {
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    start.await(15, TimeUnit.SECONDS);
                    return doPost(session, INTERACTIONS_PATH, payload);
                }));
            }
            assertThat(ready.await(20, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            for (Future<MvcResult> future : futures) {
                MvcResult result = future.get(40, TimeUnit.SECONDS);
                assertThat(result.getResponse().getStatus()).as(raw(result)).isEqualTo(200);
                results.add(body(result));
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(results).hasSize(4);
        long duplicateFalse = results.stream().filter(n -> !n.path("duplicate").asBoolean()).count();
        long duplicateTrue = results.stream().filter(n -> n.path("duplicate").asBoolean()).count();
        assertThat(duplicateFalse).as("恰有一次首次生效").isEqualTo(1);
        assertThat(duplicateTrue).as("其余为幂等重放").isEqualTo(3);
        long commonId = results.get(0).path("id").asLong();
        for (JsonNode node : results) {
            assertThat(node.path("id").asLong()).isEqualTo(commonId);
            assertThat(node.path("type").asText()).isEqualTo("comfort");
            assertThat(node.path("idempotencyKey").asText()).isEqualTo(key);
            assertThat(node.path("intimacyDelta").asInt()).isEqualTo(4);
            assertThat(node.path("intimacyTotal").asInt()).isEqualTo(beforeIntimacy + 4);
            assertThat(node.path("payload").path("source").asText()).isEqualTo("concurrent");
            parseIso(node, "createdAt");
        }

        // 唯一键兜底：只有一行、亲密度只增加一次
        assertThat(interactionCountByKey(studentBId, key)).isEqualTo(1);
        assertThat(interactionCount(studentBId)).isEqualTo(beforeInteractions + 1);
        assertThat(stateIntimacy(studentBId)).isEqualTo(beforeIntimacy + 4);
        assertThat(lastInteractionAt(studentBId)).isNotNull();
    }

    // =====================================================================
    // 8. 错误响应结构 + 未知字段忽略
    // =====================================================================

    @Test
    @Order(8)
    @DisplayName("校验错误统一 422 {code:VALIDATION_ERROR,message,fieldErrors}；未知字段被忽略")
    void validationErrorShapeAndUnknownFields() throws Exception {
        Map<String, Object> aRowBefore = petStateRow(studentAId);

        // 缺少 y/facing/sleeping，且 x 越界、state 非法：fieldErrors 应逐字段列出
        MvcResult stateInvalid = postRaw(studentA.session, studentA.csrf, STATE_PATH,
                "{\"x\":-1,\"state\":\"unknown\"}");
        JsonNode error = assertValidationError(stateInvalid, "x", "y", "state", "facing", "sleeping");
        assertThat(error.has("code")).isTrue();
        assertThat(error.has("message")).isTrue();
        assertThat(error.has("fieldErrors")).isTrue();
        assertThat(error.path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(error.path("message").asText()).isNotBlank();
        for (JsonNode item : error.path("fieldErrors")) {
            assertThat(item.has("field")).isTrue();
            assertThat(item.has("message")).isTrue();
        }

        // 交互缺少 type 与 idempotencyKey：fieldErrors 应包含两者
        MvcResult interactionInvalid = postRaw(studentA.session, studentA.csrf, INTERACTIONS_PATH,
                "{\"payload\":{\"a\":1}}");
        assertValidationError(interactionInvalid, "type", "idempotencyKey");

        // 校验失败后现有状态完全不变
        Map<String, Object> aRowAfter = petStateRow(studentAId);
        if (aRowBefore == null) {
            assertThat(aRowAfter).isNull();
        } else {
            assertThat(aRowAfter.get("x")).isEqualTo(aRowBefore.get("x"));
            assertThat(aRowAfter.get("y")).isEqualTo(aRowBefore.get("y"));
            assertThat(aRowAfter.get("state")).isEqualTo(aRowBefore.get("state"));
            assertThat(aRowAfter.get("intimacy")).isEqualTo(aRowBefore.get("intimacy"));
            assertThat(aRowAfter.get("updated_at")).isEqualTo(aRowBefore.get("updated_at"));
        }

        // 交互请求携带未知字段：忽略未知字段并正常结算（reset_position 增量 0）
        int aInteractionsBefore = interactionCount(studentAId);
        int aIntimacyBefore = stateIntimacy(studentAId);
        Map<String, Object> withUnknown = interactionBody("reset_position", "extra-field-01", map("note", "ok"));
        withUnknown.put("unknownField", "should-be-ignored");
        withUnknown.put("anotherUnknown", map("nested", true));
        MvcResult accepted = doPost(studentA, INTERACTIONS_PATH, withUnknown);
        assertThat(accepted.getResponse().getStatus()).as(raw(accepted)).isEqualTo(200);
        JsonNode acceptedNode = body(accepted);
        assertThat(acceptedNode.path("duplicate").asBoolean()).isFalse();
        assertThat(acceptedNode.path("type").asText()).isEqualTo("reset_position");
        assertThat(acceptedNode.path("intimacyDelta").asInt()).isZero();
        assertThat(acceptedNode.path("intimacyTotal").asInt()).isEqualTo(aIntimacyBefore);
        assertThat(acceptedNode.path("payload").path("note").asText()).isEqualTo("ok");
        assertThat(interactionCount(studentAId)).isEqualTo(aInteractionsBefore + 1);
        assertThat(stateIntimacy(studentAId)).isEqualTo(aIntimacyBefore);
    }

    // =====================================================================
    // 9. 边界值：首次 POST 省略 blanket 使用默认 blanket；坐标/视口/缩放边界
    // =====================================================================

    @Test
    @Order(9)
    @DisplayName("边界：首次 POST 省略 blanket 使用默认 blanket；x/y=0/4096、viewport=8192、scale=0.5/2.0 均可接受")
    void boundaryValuesAndDefaultBlanketOnFirstSave() throws Exception {
        cleanPetDataFor(studentBId);
        assertThat(petStateCount(studentBId)).isZero();

        // 1) 首次 POST 省略 blanket、省略 scale、无 viewport：x/y 取上限 4096，使用默认 blanket，scale 默认 1
        Map<String, Object> maxBody = new LinkedHashMap<>();
        maxBody.put("x", 4096);
        maxBody.put("y", 4096);
        maxBody.put("state", "walk");
        maxBody.put("facing", "right");
        maxBody.put("sleeping", false);
        MvcResult maxResult = doPost(studentB, STATE_PATH, maxBody);
        assertThat(maxResult.getResponse().getStatus()).as(raw(maxResult)).isEqualTo(200);
        JsonNode maxState = body(maxResult);
        assertThat(maxState.path("persisted").asBoolean()).isTrue();
        assertThat(maxState.path("x").asInt()).isEqualTo(4096);
        assertThat(maxState.path("y").asInt()).isEqualTo(4096);
        assertThat(maxState.path("state").asText()).isEqualTo("walk");
        assertThat(maxState.path("scale").asDouble()).isEqualTo(1.0);
        assertThat(maxState.path("blanket").path("x").asDouble()).isEqualTo(1040.0);
        assertThat(maxState.path("blanket").path("y").asDouble()).isEqualTo(620.0);
        assertThat(maxState.path("blanket").path("unlocked").asBoolean()).isTrue();
        assertThat(maxState.path("blanket").path("visible").asBoolean()).isTrue();
        Map<String, Object> maxRow = petStateRow(studentBId);
        assertThat(number(maxRow, "x")).isEqualTo(4096.0);
        assertThat(number(maxRow, "y")).isEqualTo(4096.0);
        assertThat(number(maxRow, "blanket_x")).isEqualTo(1040.0);
        assertThat(number(maxRow, "blanket_y")).isEqualTo(620.0);
        assertThat(integer(maxRow, "blanket_unlocked")).isEqualTo(1);
        assertThat(integer(maxRow, "blanket_visible")).isEqualTo(1);
        assertThat(number(maxRow, "scale")).isEqualTo(1.0);

        // 2) 下限/上限：x=y=0、viewport=8192、scale=2.0、显式 blanket 覆盖默认值
        Map<String, Object> minBody = new LinkedHashMap<>();
        minBody.put("x", 0);
        minBody.put("y", 0);
        minBody.put("state", "idle");
        minBody.put("facing", "left");
        minBody.put("sleeping", true);
        minBody.put("scale", 2.0);
        minBody.put("blanket", map("x", 0, "y", 0, "unlocked", true, "visible", false));
        minBody.put("viewportWidth", 8192);
        minBody.put("viewportHeight", 8192);
        MvcResult minResult = doPost(studentB, STATE_PATH, minBody);
        assertThat(minResult.getResponse().getStatus()).as(raw(minResult)).isEqualTo(200);
        JsonNode minState = body(minResult);
        assertThat(minState.path("x").asDouble()).isZero();
        assertThat(minState.path("y").asDouble()).isZero();
        assertThat(minState.path("scale").asDouble()).isEqualTo(2.0);
        assertThat(minState.path("blanket").path("x").asDouble()).isZero();
        assertThat(minState.path("blanket").path("y").asDouble()).isZero();
        assertThat(minState.path("blanket").path("unlocked").asBoolean()).isTrue();
        assertThat(minState.path("blanket").path("visible").asBoolean()).isFalse();
        assertThat(minState.path("blanket").path("x").isIntegralNumber()).isTrue();
        assertThat(minState.path("scale").isIntegralNumber()).as("2.0 输出为 2").isTrue();

        // 3) 坐标恰等于 viewport（x=viewportWidth, y=viewportHeight）应可接受
        Map<String, Object> edgeBody = new LinkedHashMap<>();
        edgeBody.put("x", 1280);
        edgeBody.put("y", 720);
        edgeBody.put("state", "idle");
        edgeBody.put("facing", "right");
        edgeBody.put("sleeping", false);
        edgeBody.put("blanket", map("x", 1280, "y", 720, "unlocked", true, "visible", true));
        edgeBody.put("viewportWidth", 1280);
        edgeBody.put("viewportHeight", 720);
        MvcResult edgeResult = doPost(studentB, STATE_PATH, edgeBody);
        assertThat(edgeResult.getResponse().getStatus()).as(raw(edgeResult)).isEqualTo(200);
        JsonNode edgeState = body(edgeResult);
        assertThat(edgeState.path("x").asInt()).isEqualTo(1280);
        assertThat(edgeState.path("y").asInt()).isEqualTo(720);
        assertThat(edgeState.path("blanket").path("x").asInt()).isEqualTo(1280);
        assertThat(edgeState.path("blanket").path("y").asInt()).isEqualTo(720);
        assertThat(edgeState.path("scale").asDouble()).isEqualTo(1.0);
    }
}
