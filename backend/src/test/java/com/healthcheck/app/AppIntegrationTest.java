package com.healthcheck.app;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * APP-01 一期：校内学生小程序（/api/v1/app/**）集成验收。
 * 使用独立测试库 health_check_test + Flyway clean/migrate + MockMvc；不触碰开发库，不改动演示账号。
 * 覆盖：学生登录与角色边界、限流、Token 刷新轮换/过期/退出、管理员重置与强制改密门禁、停用失效、
 * 训练授权/计划/日历/打卡/记录与 PC 端数据一致、越权、以及 PC Session+CSRF 链不回归。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {"app.growth.enabled=true"})
@Import(AppIntegrationTest.ClockConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AppIntegrationTest {

    private static final String CSRF = "X-XSRF-TOKEN";
    private static final String APP = "/api/v1/app";
    private static final String DEMO_PASSWORD = "Demo@1234";
    private static final String TEMP_PASSWORD = "Temp@12345";
    private static final String NEW_PASSWORD = "NewPass@12345";
    private static final String WEEK = "2026-12-21";

    static class MutableClock extends Clock {
        private Instant instant;
        private final ZoneId zone;

        MutableClock(Instant instant, ZoneId zone) {
            this.instant = instant;
            this.zone = zone;
        }

        void advance(Duration duration) {
            this.instant = this.instant.plus(duration);
        }

        @Override
        public ZoneId getZone() {
            return zone;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return new MutableClock(instant, zone);
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }

    @TestConfiguration
    static class ClockConfig {
        @Bean
        @Primary
        MutableClock appTestClock() {
            return new MutableClock(Instant.parse("2026-12-25T04:00:00Z"), ZoneId.of("Asia/Shanghai"));
        }
    }

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private MutableClock clock;

    private PcSession admin;
    private PcSession studentA;
    private PcSession studentB;

    private long planAId;
    private long sessionA1;
    private long sessionA2;
    private long sessionA3;

    private long resetUserId;
    private long disabledUserId;
    private long rateLimitUserId;

    // =====================================================================
    // 工具
    // =====================================================================

    private record PcSession(MockHttpSession session, String csrf) {
    }

    private record AppTokens(String accessToken, String refreshToken, JsonNode user) {
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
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
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).get("token").asText();
    }

    private PcSession pcLogin(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", DEMO_PASSWORD)))).andReturn();
        assertThat(result.getResponse().getStatus()).as("pc login %s: %s", login,
                result.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);
        MockHttpSession authed = (MockHttpSession) result.getRequest().getSession(false);
        return new PcSession(authed, fetchCsrf(authed));
    }

    private MvcResult pcGet(PcSession s, String path) throws Exception {
        return mockMvc.perform(get(path).session(s.session)).andReturn();
    }

    private MvcResult pcPost(PcSession s, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder b = post(path).session(s.session).header(CSRF, s.csrf);
        if (payload != null) {
            b.contentType(MediaType.APPLICATION_JSON).content(json(payload));
        }
        return mockMvc.perform(b).andReturn();
    }

    private MvcResult pcPatch(PcSession s, String path, Object payload) throws Exception {
        return mockMvc.perform(patch(path).session(s.session).header(CSRF, s.csrf)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload))).andReturn();
    }

    private JsonNode expectOk(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus()).as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .isEqualTo(200);
        return body(r);
    }

    private JsonNode expectStatus(MvcResult r, int status) throws Exception {
        assertThat(r.getResponse().getStatus()).as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .isEqualTo(status);
        String text = r.getResponse().getContentAsString(StandardCharsets.UTF_8);
        return text == null || text.isBlank() ? null : body(r);
    }

    private JsonNode expectError(MvcResult r, int status, String code) throws Exception {
        JsonNode node = expectStatus(r, status);
        assertThat(node).as("error body").isNotNull();
        assertThat(node.path("code").asText()).as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .isEqualTo(code);
        return node;
    }

    private MvcResult appLoginRaw(String login, String password) throws Exception {
        return mockMvc.perform(post(APP + "/auth/student/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", password, "clientType", "H5", "deviceId", "test-device"))))
                .andReturn();
    }

    private AppTokens appLogin(String login, String password) throws Exception {
        JsonNode node = expectOk(appLoginRaw(login, password));
        return new AppTokens(node.path("accessToken").asText(), node.path("refreshToken").asText(), node.path("user"));
    }

    private MvcResult appGet(String accessToken, String path) throws Exception {
        MockHttpServletRequestBuilder b = get(APP + path);
        if (accessToken != null) {
            b.header("Authorization", "Bearer " + accessToken);
        }
        return mockMvc.perform(b).andReturn();
    }

    private MvcResult appPost(String accessToken, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder b = post(APP + path);
        if (accessToken != null) {
            b.header("Authorization", "Bearer " + accessToken);
        }
        if (payload != null) {
            b.contentType(MediaType.APPLICATION_JSON).content(json(payload));
        }
        return mockMvc.perform(b).andReturn();
    }

    private MvcResult appPut(String accessToken, String path, Object payload) throws Exception {
        return mockMvc.perform(put(APP + path)
                .header("Authorization", "Bearer " + accessToken)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload))).andReturn();
    }

    private MvcResult appRefresh(String refreshToken) throws Exception {
        return mockMvc.perform(post(APP + "/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("refreshToken", refreshToken)))).andReturn();
    }

    private MvcResult appLogout(String refreshToken) throws Exception {
        return mockMvc.perform(post(APP + "/auth/logout")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("refreshToken", refreshToken)))).andReturn();
    }

    private long createTempStudent(String login, String displayName) throws Exception {
        MvcResult r = pcPost(admin, "/api/v1/admin/users", map("login", login, "password", TEMP_PASSWORD,
                "displayName", displayName, "role", "STUDENT", "sex", "MALE", "grade", "UG1"));
        return expectOk(r).path("id").asLong();
    }

    private Map<String, Object> previewReq(int targetSessions) {
        return map("focus", "run50", "days", List.of(2, 4, 6), "slot", "EVENING", "maxMinutes", 20,
                "equipment", List.of(), "venue", "TRACK", "targetSessions", targetSessions);
    }

    private void publishTest(long id, long batchId, long studentId, int revision, String group, String run50,
                             String jump, String publishedAt) {
        BigDecimal r50 = new BigDecimal(run50);
        BigDecimal jp = new BigDecimal(jump);
        int r50Rule = r50.compareTo(new BigDecimal("8.00")) < 0 ? 1 : (r50.compareTo(new BigDecimal("9.00")) < 0 ? 2 : 3);
        BigDecimal r50Pts = r50Rule == 1 ? new BigDecimal("90.00") : (r50Rule == 2 ? new BigDecimal("80.00") : new BigDecimal("70.00"));
        int jpRule = jp.compareTo(new BigDecimal("180")) < 0 ? 4 : (jp.compareTo(new BigDecimal("200")) < 0 ? 5 : 6);
        BigDecimal jpPts = jpRule == 4 ? new BigDecimal("70.00") : (jpRule == 5 ? new BigDecimal("80.00") : new BigDecimal("90.00"));
        BigDecimal total = r50Pts.multiply(new BigDecimal("0.40")).add(jpPts.multiply(new BigDecimal("0.60"))).setScale(1, RoundingMode.HALF_UP);
        jdbc.update("INSERT INTO tests (id, batch_id, student_id, revision, group_code, rule_set_id, status, attempt_type, total, " +
                        "bonus_points, grade, is_current, scored_at, published_at) VALUES (?,?,?,?,?,1,'PUBLISHED','REGULAR',?,0,'测试等级',1,?,?)",
                id, batchId, studentId, revision, group, total, publishedAt, publishedAt);
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) VALUES (?,?,?,?,?,?,?)",
                id, "run50", r50, "s", r50Rule, r50Pts, r50Pts.multiply(new BigDecimal("0.40")).setScale(4, RoundingMode.HALF_UP));
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) VALUES (?,?,?,?,?,?,?)",
                id, "jump", jp, "cm", jpRule, jpPts, jpPts.multiply(new BigDecimal("0.6000")).setScale(4, RoundingMode.HALF_UP));
    }

    // =====================================================================
    // 夹具
    // =====================================================================

    @BeforeAll
    void setUp() throws Exception {
        flyway.clean();
        flyway.migrate();
        jdbc.update("INSERT INTO batches (id, class_id, name, term, rule_set_id, mode, status, created_by) VALUES " +
                "(2, 1, '2026 年秋季学期模拟体测（第二次）', '2026-2027 学年第一学期', 1, 'DEMO', 'OPEN', 2), " +
                "(3, 1, '2026 年秋季学期模拟体测（校际对照）', '2026-2027 学年第一学期', 1, 'DEMO', 'OPEN', 2)");
        publishTest(101, 1, 4, 1, "DEMO", "8.40", "190", "2026-11-01 10:00:00");
        publishTest(102, 2, 4, 1, "DEMO", "8.00", "205", "2026-11-15 10:00:00");
        publishTest(103, 3, 4, 1, "GROUP_X", "8.20", "195", "2026-12-01 10:00:00");

        admin = pcLogin("admin");
        studentA = pcLogin("student_a");
        studentB = pcLogin("student_b");

        resetUserId = createTempStudent("app_temp_reset", "小程序改密测试");
        disabledUserId = createTempStudent("app_temp_disabled", "小程序停用测试");
        rateLimitUserId = createTempStudent("app_rl_user", "小程序限流测试");
        assertThat(resetUserId).isPositive();
        assertThat(disabledUserId).isPositive();
        assertThat(rateLimitUserId).isPositive();
    }

    @AfterAll
    void cleanUp() throws Exception {
        // 仅清理本测试创建的临时账号（不触碰演示账号）；Refresh Token 随 FK 级联删除。
        jdbc.update("DELETE FROM app_refresh_tokens WHERE principal_id IN (?,?,?)", resetUserId, disabledUserId, rateLimitUserId);
        jdbc.update("DELETE FROM users WHERE id IN (?,?,?)", resetUserId, disabledUserId, rateLimitUserId);
    }

    // =====================================================================
    // A1 登录与角色边界
    // =====================================================================

    @Test
    @Order(1)
    @DisplayName("A1：学生可登录小程序；教师/管理员被拒；错误口令统一文案；无 Token 401")
    void a1_loginAndRoleBoundary() throws Exception {
        MvcResult r = appLoginRaw("student_a", DEMO_PASSWORD);
        JsonNode node = expectOk(r);
        assertThat(node.path("accessToken").asText()).isNotBlank();
        assertThat(node.path("refreshToken").asText()).isNotBlank();
        assertThat(node.path("expiresIn").asInt()).isEqualTo(1800);
        JsonNode user = node.path("user");
        assertThat(user.path("login").asText()).isEqualTo("student_a");
        assertThat(user.path("role").asText()).isEqualTo("STUDENT");
        assertThat(user.path("principalType").asText()).isEqualTo("CAMPUS_STUDENT");
        assertThat(user.path("mustChangePassword").asBoolean()).isFalse();
        // 响应头不设置会话 Cookie 或把 Token 写入 URL
        assertThat(r.getResponse().getHeader("Set-Cookie")).isNull();

        // 教师/管理员拒绝进入学生端
        expectError(appLoginRaw("teacher1", DEMO_PASSWORD), 403, "STUDENT_ONLY");
        expectError(appLoginRaw("admin", DEMO_PASSWORD), 403, "STUDENT_ONLY");

        // 账号不存在与密码错误统一提示
        JsonNode wrongPwd = expectError(appLoginRaw("student_a", "WrongPass@1"), 401, "INVALID_CREDENTIALS");
        JsonNode noUser = expectError(appLoginRaw("no_such_student", "WrongPass@1"), 401, "INVALID_CREDENTIALS");
        assertThat(wrongPwd.path("message").asText()).isEqualTo("账号或密码错误");
        assertThat(noUser.path("message").asText()).isEqualTo(wrongPwd.path("message").asText());

        // 参数校验
        expectError(appLoginRaw("", ""), 422, "VALIDATION_ERROR");

        // 无 Token / 伪造 Token 访问受保护接口
        expectError(appGet(null, "/me"), 401, "UNAUTHORIZED");
        expectError(appGet("not-a-token", "/me"), 401, "ACCESS_TOKEN_INVALID");
        expectError(appGet("aaa.bbb", "/me"), 401, "ACCESS_TOKEN_INVALID");

        // 登录成功后无法再查询临时明文（仅响应一次）；DB 无明文密码/Token
        AppTokens tokens = appLogin("student_a", DEMO_PASSWORD);
        String hash = jdbc.queryForObject("SELECT token_hash FROM app_refresh_tokens WHERE principal_id = 4 ORDER BY id DESC LIMIT 1", String.class);
        assertThat(hash).isNotEqualTo(tokens.refreshToken);
        assertThat(hash).hasSize(64).matches("[0-9a-f]+");
    }

    @Test
    @Order(2)
    @DisplayName("A2：登录失败限流——连续 5 次失败后第 6 次返回 429")
    void a2_loginRateLimit() throws Exception {
        for (int i = 0; i < 5; i++) {
            expectError(appLoginRaw("app_rl_user", "WrongPass@1"), 401, "INVALID_CREDENTIALS");
        }
        // 达到失败上限后，即使密码正确也先返回 429
        expectError(appLoginRaw("app_rl_user", TEMP_PASSWORD), 429, "TOO_MANY_ATTEMPTS");
    }

    // =====================================================================
    // A3 授权门禁与授权动作（通过小程序接口）
    // =====================================================================

    @Test
    @Order(3)
    @DisplayName("A3：未授权时计划/打卡返回 CONSENT_REQUIRED；小程序授予 TRAINING 后与 PC 共享授权")
    void a3_consentGateAndGrant() throws Exception {
        AppTokens tokens = appLogin("student_a", DEMO_PASSWORD);

        JsonNode status = expectOk(appGet(tokens.accessToken(), "/student/growth/status"));
        assertThat(status.path("enabled").asBoolean()).isTrue();
        assertThat(status.path("consents")).hasSize(4);
        assertThat(status.path("consents")).allMatch(c -> "NOT_GRANTED".equals(c.path("status").asText()));

        expectError(appGet(tokens.accessToken(), "/student/growth/plans/current"), 403, "CONSENT_REQUIRED");
        expectError(appPost(tokens.accessToken(), "/student/growth/sessions/1/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 5)), 403, "CONSENT_REQUIRED");
        expectError(appGet(tokens.accessToken(), "/student/growth/logs"), 403, "CONSENT_REQUIRED");
        expectError(appPost(tokens.accessToken(), "/student/growth/consents/UNKNOWN/grant", map("version", "v1")),
                422, "INVALID_PURPOSE");

        JsonNode granted = expectOk(appPost(tokens.accessToken(), "/student/growth/consents/TRAINING/grant", map("version", "v1")));
        assertThat(granted.path("purpose").asText()).isEqualTo("TRAINING");
        assertThat(granted.path("status").asText()).isEqualTo("ACTIVE");
        assertThat(granted.path("statusLabel").asText()).isEqualTo("已授权");

        // 小程序授权后，PC 端预览可立即使用（同一授权表）
        JsonNode preview = expectOk(pcPost(studentA, "/api/v1/growth/me/plans/preview", previewReq(3)));
        assertThat(preview.path("feasible").asBoolean()).isTrue();
        JsonNode plan = expectOk(pcPost(studentA, "/api/v1/growth/me/plans/confirm",
                map("previewId", preview.path("previewId").asText(), "idempotencyKey", "APP-1")));
        assertThat(plan.path("status").asText()).isEqualTo("ACTIVE");
        assertThat(plan.path("sessions")).hasSize(3);
        planAId = plan.path("id").asLong();
        sessionA1 = plan.path("sessions").get(0).path("id").asLong();
        sessionA2 = plan.path("sessions").get(1).path("id").asLong();
        sessionA3 = plan.path("sessions").get(2).path("id").asLong();

        // 学生乙：授权后无计划 → 204，记录为空
        AppTokens tokensB = appLogin("student_b", DEMO_PASSWORD);
        expectOk(appPost(tokensB.accessToken(), "/student/growth/consents/TRAINING/grant", map("version", "v1")));
        MvcResult noPlan = appGet(tokensB.accessToken(), "/student/growth/plans/current");
        expectStatus(noPlan, 204);
        JsonNode emptyLogs = expectOk(appGet(tokensB.accessToken(), "/student/growth/logs"));
        assertThat(emptyLogs.isArray()).isTrue();
        assertThat(emptyLogs).isEmpty();
    }

    // =====================================================================
    // A4 计划/日历/打卡/记录 与 PC 端一致
    // =====================================================================

    @Test
    @Order(4)
    @DisplayName("A4：小程序读取计划与日历；提交打卡后 PC 端立即看到同一记录与决策；记录接口返回历史")
    void a4_planCalendarAndLogConsistency() throws Exception {
        AppTokens tokens = appLogin("student_a", DEMO_PASSWORD);

        JsonNode current = expectOk(appGet(tokens.accessToken(), "/student/growth/plans/current"));
        assertThat(current.path("id").asLong()).isEqualTo(planAId);
        assertThat(current.path("weekStart").asText()).isEqualTo(WEEK);
        assertThat(current.path("status").asText()).isEqualTo("ACTIVE");
        assertThat(current.path("sessions")).hasSize(3);

        JsonNode calendar = expectOk(appGet(tokens.accessToken(), "/student/growth/plans/calendar?from=2026-12-21&to=2026-12-27"));
        assertThat(calendar).hasSize(3);
        assertThat(calendar.get(0).path("templateCode").asText()).isEqualTo("SPRINT_STARTS");

        // 课次 1：上限 6，15 分钟、RPE 7 → 高于上限 → 较轻替代候选
        JsonNode logged = expectOk(appPost(tokens.accessToken(), "/student/growth/sessions/" + sessionA1 + "/log",
                map("outcome", "DONE", "actualMinutes", 15, "rpe", 7, "discomfort", false)));
        assertThat(logged.path("decisionCode").asText()).isEqualTo("EASE_WITH_ALTERNATIVE");
        assertThat(logged.path("recommendedAction").asText()).isEqualTo("CONFIRM_LIGHTER_OR_REST");
        assertThat(logged.path("loadUnits").asInt()).isEqualTo(105);
        assertThat(logged.path("planLoadUnits").asInt()).isEqualTo(105);
        assertThat(logged.path("planPaused").asBoolean()).isFalse();
        assertThat(logged.path("lighterCandidates").toString()).contains("SPRINT_ARM");

        // PC 端立即看到同一打卡记录与决策字段
        JsonNode pcCurrent = expectOk(pcGet(studentA, "/api/v1/growth/me/plans/current"));
        JsonNode pcSession = null;
        for (JsonNode s : pcCurrent.path("sessions")) {
            if (s.path("id").asLong() == sessionA1) {
                pcSession = s;
            }
        }
        assertThat(pcSession).isNotNull();
        assertThat(pcSession.path("log").path("outcome").asText()).isEqualTo("DONE");
        assertThat(pcSession.path("log").path("actualMinutes").asInt()).isEqualTo(15);
        assertThat(pcSession.path("log").path("rpe").asInt()).isEqualTo(7);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM session_logs WHERE session_id = ?", Integer.class, sessionA1))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT student_id FROM session_logs WHERE session_id = ?", Long.class, sessionA1))
                .isEqualTo(4L);

        // 打卡记录接口：决策文案与结果中文标签
        JsonNode logs = expectOk(appGet(tokens.accessToken(), "/student/growth/logs?limit=10"));
        assertThat(logs).hasSize(1);
        JsonNode item = logs.get(0);
        assertThat(item.path("sessionId").asLong()).isEqualTo(sessionA1);
        assertThat(item.path("outcome").asText()).isEqualTo("DONE");
        assertThat(item.path("outcomeLabel").asText()).isEqualTo("已完成");
        assertThat(item.path("loadUnits").asInt()).isEqualTo(105);
        assertThat(item.path("decisionCode").asText()).isEqualTo("EASE_WITH_ALTERNATIVE");
        assertThat(item.path("decisionMessage").asText()).isNotBlank();
        assertThat(item.path("name").asText()).isNotBlank();
        assertThat(item.path("date").asText()).isEqualTo("2026-12-22");
    }

    @Test
    @Order(5)
    @DisplayName("A5：幂等回放、版本冲突、字段校验（422）与越权（学生 B 打卡学生 A 课次 403）")
    void a5_idempotencyConflictValidationAndOwnership() throws Exception {
        AppTokens tokensA = appLogin("student_a", DEMO_PASSWORD);
        AppTokens tokensB = appLogin("student_b", DEMO_PASSWORD);

        // 相同内容重复提交 → 幂等返回原记录，不重复累计
        JsonNode replay = expectOk(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA1 + "/log",
                map("outcome", "DONE", "actualMinutes", 15, "rpe", 7, "discomfort", false)));
        assertThat(replay.path("decisionMessage").asText()).contains("幂等");
        assertThat(replay.path("loadUnits").asInt()).isEqualTo(105);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM session_logs WHERE session_id = ?", Integer.class, sessionA1))
                .isEqualTo(1);

        // 内容不同且未带版本号 → 409 VERSION_CONFLICT
        expectError(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA1 + "/log",
                map("outcome", "DONE", "actualMinutes", 16, "rpe", 7, "discomfort", false)), 409, "VERSION_CONFLICT");

        // 携带当前版本号更新 → 成功，版本递增
        JsonNode updated = expectOk(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA1 + "/log",
                map("outcome", "DONE", "actualMinutes", 16, "rpe", 7, "discomfort", false, "expectedVersion", 0)));
        assertThat(updated.path("loadUnits").asInt()).isEqualTo(112);
        assertThat(jdbc.queryForObject("SELECT version FROM session_logs WHERE session_id = ?", Integer.class, sessionA1))
                .isEqualTo(1);

        // 字段校验：缺 RPE / 时长越界 / 非法结果 → 422
        JsonNode noRpe = expectError(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA2 + "/log",
                map("outcome", "DONE", "actualMinutes", 10)), 422, "VALIDATION_ERROR");
        assertThat(noRpe.path("fieldErrors").toString()).contains("rpe");
        JsonNode badMinutes = expectError(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA2 + "/log",
                map("outcome", "DONE", "actualMinutes", 0, "rpe", 5)), 422, "VALIDATION_ERROR");
        assertThat(badMinutes.path("fieldErrors").toString()).contains("actualMinutes");
        expectError(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA2 + "/log",
                map("outcome", "WHATEVER", "actualMinutes", 10, "rpe", 5)), 422, "VALIDATION_ERROR");

        // 跳过：不采集时长/RPE；课次 2 正常提交 PARTIAL 12 分钟 RPE 4 → 维持
        JsonNode skipped = expectOk(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA2 + "/log",
                map("outcome", "SKIPPED", "reasonCode", "TIME_CONFLICT")));
        assertThat(skipped.path("log").path("actualMinutes").isNull()).isTrue();
        assertThat(skipped.path("log").path("rpe").isNull()).isTrue();
        assertThat(skipped.path("loadUnits").isNull() || skipped.path("loadUnits").isMissingNode()).isTrue();
        JsonNode partial = expectOk(appPost(tokensA.accessToken(), "/student/growth/sessions/" + sessionA2 + "/log",
                map("outcome", "PARTIAL", "actualMinutes", 12, "rpe", 4, "discomfort", false, "expectedVersion", 0)));
        assertThat(partial.path("decisionCode").asText()).isEqualTo("MAINTAIN");
        assertThat(partial.path("loadUnits").asInt()).isEqualTo(48);
        assertThat(partial.path("planLoadUnits").asInt()).isEqualTo(112 + 48);

        // 越权：学生乙的 Token 打卡学生甲的课次 → 403 FORBIDDEN；不存在课次 → 404
        expectError(appPost(tokensB.accessToken(), "/student/growth/sessions/" + sessionA3 + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 5)), 403, "FORBIDDEN");
        expectError(appPost(tokensA.accessToken(), "/student/growth/sessions/999999/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 5)), 404, "SESSION_NOT_FOUND");
    }

    @Test
    @Order(6)
    @DisplayName("A6：不适打卡触发暂停；暂停后计划状态与再次打卡 409 PLAN_PAUSED")
    void a6_discomfortPausesPlan() throws Exception {
        AppTokens tokens = appLogin("student_a", DEMO_PASSWORD);
        JsonNode paused = expectOk(appPost(tokens.accessToken(), "/student/growth/sessions/" + sessionA3 + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 2, "discomfort", true)));
        assertThat(paused.path("decisionCode").asText()).isEqualTo("PAUSE_DISCOMFORT");
        assertThat(paused.path("planPaused").asBoolean()).isTrue();
        assertThat(paused.path("pausedNow").asBoolean()).isTrue();

        JsonNode current = expectOk(appGet(tokens.accessToken(), "/student/growth/plans/current"));
        assertThat(current.path("status").asText()).isEqualTo("PAUSED");
        assertThat(current.path("pauseReason").asText()).isEqualTo("DISCOMFORT");
        expectError(appPost(tokens.accessToken(), "/student/growth/sessions/" + sessionA3 + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 2, "discomfort", false)), 409, "PLAN_PAUSED");

        // 日志仍可读：3 条记录（A1/A2/A3）
        JsonNode logs = expectOk(appGet(tokens.accessToken(), "/student/growth/logs"));
        assertThat(logs).hasSize(3);
        assertThat(logs.get(0).path("sessionId").asLong()).isEqualTo(sessionA3);
    }

    // =====================================================================
    // A7 Token 生命周期：轮换、重放、过期、退出
    // =====================================================================

    @Test
    @Order(7)
    @DisplayName("A7：Refresh 轮换后旧 Token 失效；Access 过期刷新成功；退出撤销 Refresh；篡改签名 401")
    void a7_tokenLifecycle() throws Exception {
        AppTokens t0 = appLogin("student_a", DEMO_PASSWORD);

        JsonNode rotated = expectOk(appRefresh(t0.refreshToken()));
        String access1 = rotated.path("accessToken").asText();
        String refresh1 = rotated.path("refreshToken").asText();
        assertThat(access1).isNotBlank().isNotEqualTo(t0.accessToken());
        assertThat(refresh1).isNotBlank().isNotEqualTo(t0.refreshToken());

        // 旧 Refresh Token 重放失败
        expectError(appRefresh(t0.refreshToken()), 401, "REFRESH_TOKEN_REVOKED");
        // 新 Access Token 正常
        expectOk(appGet(access1, "/me"));

        // 推进测试时钟 31 分钟：Access Token 过期；Refresh Token 仍可换新
        clock.advance(Duration.ofMinutes(31));
        expectError(appGet(access1, "/me"), 401, "ACCESS_TOKEN_EXPIRED");
        JsonNode refreshed = expectOk(appRefresh(refresh1));
        String access2 = refreshed.path("accessToken").asText();
        String refresh2 = refreshed.path("refreshToken").asText();
        expectOk(appGet(access2, "/me"));

        // 退出：撤销当前 Refresh Token；再次刷新失败
        MvcResult logout = appLogout(refresh2);
        expectStatus(logout, 204);
        expectError(appRefresh(refresh2), 401, "REFRESH_TOKEN_REVOKED");

        // 篡改签名的 Access Token 拒绝
        String tampered = access2.substring(0, access2.length() - 2) + "zz";
        expectError(appGet(tampered, "/me"), 401, "ACCESS_TOKEN_INVALID");
        // 无效 Refresh Token 拒绝
        expectError(appRefresh("random-refresh-token"), 401, "REFRESH_TOKEN_INVALID");
    }

    // =====================================================================
    // A8 管理员重置 + 强制改密闭环
    // =====================================================================

    @Test
    @Order(8)
    @DisplayName("A8：管理员重置→旧 Token 失效→临时密码登录→强制改密门禁→改密成功→新密码恢复业务")
    void a8_adminResetAndForcedPasswordChange() throws Exception {
        AppTokens old = appLogin("app_temp_reset", TEMP_PASSWORD);
        assertThat(old.user().path("mustChangePassword").asBoolean()).isFalse();

        // 管理员 PC 端重置
        MvcResult reset = pcPost(admin, "/api/v1/admin/users/" + resetUserId + "/reset-password", null);
        JsonNode resetBody = expectOk(reset);
        String tempPassword = resetBody.path("temporaryPassword").asText();
        assertThat(tempPassword).isNotBlank().hasSize(16);
        assertThat(resetBody.path("mustChangePassword").asBoolean()).isTrue();

        // 临时密码不写入审计/日志/数据库明文
        List<String> reasons = jdbc.queryForList(
                "SELECT reason FROM audit_logs WHERE action = 'USER_PASSWORD_RESET' AND target_id = ?", String.class, resetUserId);
        assertThat(reasons).isNotEmpty();
        assertThat(reasons).allMatch(r -> r == null || !r.contains(tempPassword));
        String storedHash = jdbc.queryForObject("SELECT password_hash FROM users WHERE id = ?", String.class, resetUserId);
        assertThat(storedHash).startsWith("$2").doesNotContain(tempPassword);
        // 管理员重置接口不返回可再次查询的明文（再次调用会生成新的临时密码）
        MvcResult resetAgain = pcPost(admin, "/api/v1/admin/users/" + resetUserId + "/reset-password", null);
        JsonNode resetAgainBody = expectOk(resetAgain);
        String tempPassword2 = resetAgainBody.path("temporaryPassword").asText();
        assertThat(tempPassword2).isNotBlank().isNotEqualTo(tempPassword);

        // 旧 Access Token / 旧 Refresh Token 立即失效
        expectError(appGet(old.accessToken(), "/me"), 401, "SESSION_REVOKED");
        expectError(appRefresh(old.refreshToken()), 401, "SESSION_REVOKED");

        // 临时密码登录 → mustChangePassword=true
        AppTokens forced = appLogin("app_temp_reset", tempPassword2);
        assertThat(forced.user().path("mustChangePassword").asBoolean()).isTrue();

        // 强制改密期间：仅 /me 与改密可用，其余 403 PASSWORD_CHANGE_REQUIRED
        JsonNode me = expectOk(appGet(forced.accessToken(), "/me"));
        assertThat(me.path("mustChangePassword").asBoolean()).isTrue();
        assertThat(me.path("growthEnabled").asBoolean()).isTrue();
        expectError(appGet(forced.accessToken(), "/student/growth/status"), 403, "PASSWORD_CHANGE_REQUIRED");
        expectError(appGet(forced.accessToken(), "/student/growth/consents"), 403, "PASSWORD_CHANGE_REQUIRED");
        expectError(appGet(forced.accessToken(), "/student/growth/logs"), 403, "PASSWORD_CHANGE_REQUIRED");
        expectError(appPost(forced.accessToken(), "/student/growth/consents/TRAINING/grant", map("version", "v1")),
                403, "PASSWORD_CHANGE_REQUIRED");

        // 当前密码不对 / 新密码过短 / 新旧相同 → 422
        JsonNode wrongCurrent = expectError(appPut(forced.accessToken(), "/me/password",
                map("currentPassword", "NotThe@123", "newPassword", NEW_PASSWORD, "confirmPassword", NEW_PASSWORD)),
                422, "INVALID_CURRENT_PASSWORD");
        assertThat(wrongCurrent.path("fieldErrors").toString()).contains("currentPassword");
        expectError(appPut(forced.accessToken(), "/me/password",
                map("currentPassword", tempPassword2, "newPassword", "short", "confirmPassword", "short")),
                422, "VALIDATION_ERROR");
        expectError(appPut(forced.accessToken(), "/me/password",
                map("currentPassword", tempPassword2, "newPassword", tempPassword2, "confirmPassword", tempPassword2)),
                422, "PASSWORD_UNCHANGED");
        expectError(appPut(forced.accessToken(), "/me/password",
                map("currentPassword", tempPassword2, "newPassword", NEW_PASSWORD, "confirmPassword", "Another@12345")),
                422, "VALIDATION_ERROR");

        // 改密成功 204
        MvcResult changed = appPut(forced.accessToken(), "/me/password",
                map("currentPassword", tempPassword2, "newPassword", NEW_PASSWORD, "confirmPassword", NEW_PASSWORD));
        expectStatus(changed, 204);

        // 改密后旧 Access / 旧 Refresh 立即失效；DB 状态清零
        expectError(appGet(forced.accessToken(), "/me"), 401, "SESSION_REVOKED");
        expectError(appRefresh(forced.refreshToken()), 401, "REFRESH_TOKEN_REVOKED");
        Map<String, Object> row = jdbc.queryForMap(
                "SELECT must_change_password, credential_version FROM users WHERE id = ?", resetUserId);
        assertThat(Boolean.TRUE.equals(row.get("must_change_password"))).isFalse();
        // 两次管理员重置 + 一次本人改密：0 → 1 → 2 → 3
        assertThat(((Number) row.get("credential_version")).intValue()).isEqualTo(3);

        // 新密码登录：mustChangePassword=false，业务接口恢复
        AppTokens fresh = appLogin("app_temp_reset", NEW_PASSWORD);
        assertThat(fresh.user().path("mustChangePassword").asBoolean()).isFalse();
        expectOk(appGet(fresh.accessToken(), "/me"));
        JsonNode status = expectOk(appGet(fresh.accessToken(), "/student/growth/status"));
        assertThat(status.path("enabled").asBoolean()).isTrue();
        expectOk(appGet(fresh.accessToken(), "/student/growth/consents"));
        // 未授权 TRAINING 时计划接口仍按授权口径拦截
        expectError(appGet(fresh.accessToken(), "/student/growth/plans/current"), 403, "CONSENT_REQUIRED");
        // 旧密码不可再登录
        expectError(appLoginRaw("app_temp_reset", tempPassword2), 401, "INVALID_CREDENTIALS");
    }

    // =====================================================================
    // A9 停用后 Token 立即失效
    // =====================================================================

    @Test
    @Order(9)
    @DisplayName("A9：账号停用后 Access Token 401 ACCOUNT_DISABLED、Refresh 被拒")
    void a9_disabledAccountRevokesAccess() throws Exception {
        AppTokens tokens = appLogin("app_temp_disabled", TEMP_PASSWORD);
        expectOk(appGet(tokens.accessToken(), "/me"));

        MvcResult disabled = pcPatch(admin, "/api/v1/admin/users/" + disabledUserId + "/enabled", map("enabled", false));
        expectOk(disabled);
        expectError(appGet(tokens.accessToken(), "/me"), 401, "ACCOUNT_DISABLED");
        // 停用同时撤销该账号全部 Refresh Token，旧 Refresh Token 立即不可用
        expectError(appRefresh(tokens.refreshToken()), 401, "REFRESH_TOKEN_REVOKED");

        // 管理员再次启用后必须重新登录，旧 Token 仍不可用
        expectOk(pcPatch(admin, "/api/v1/admin/users/" + disabledUserId + "/enabled", map("enabled", true)));
        expectError(appGet(tokens.accessToken(), "/me"), 401, "SESSION_REVOKED");
        AppTokens fresh = appLogin("app_temp_disabled", TEMP_PASSWORD);
        expectOk(appGet(fresh.accessToken(), "/me"));
    }

    // =====================================================================
    // A10 PC 端 Session+CSRF 不回归，且两条链互不通用
    // =====================================================================

    @Test
    @Order(10)
    @DisplayName("A10：PC Session+CSRF 保持有效；App Bearer 与 PC Session 互不通用")
    void a10_pcChainUnaffectedAndChainsIsolated() throws Exception {
        // PC 会话仍可访问自身接口
        JsonNode pcMe = expectOk(pcGet(studentA, "/api/v1/me"));
        assertThat(pcMe.path("login").asText()).isEqualTo("student_a");

        // PC 写请求缺 CSRF 仍被拒绝
        MvcResult noCsrf = mockMvc.perform(post("/api/v1/growth/me/consents/NUTRITION/grant")
                .session(studentA.session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("version", "v1")))).andReturn();
        expectError(noCsrf, 403, "CSRF_INVALID");

        // 仅携带 PC Session Cookie 访问小程序接口 → 401（小程序链不读 Session）
        expectError(mockMvc.perform(get(APP + "/me").session(studentA.session)).andReturn(), 401, "UNAUTHORIZED");
        // 小程序 Bearer Token 访问 PC 接口 / 管理端 / 教师端 → 403（PC 链不接受小程序 Token）
        AppTokens tokens = appLogin("student_a", DEMO_PASSWORD);
        expectError(mockMvc.perform(get("/api/v1/me").header("Authorization", "Bearer " + tokens.accessToken())).andReturn(),
                403, "FORBIDDEN");
        expectError(mockMvc.perform(get("/api/v1/admin/users").header("Authorization", "Bearer " + tokens.accessToken())).andReturn(),
                403, "FORBIDDEN");
        expectError(mockMvc.perform(get("/api/v1/growth/teacher/templates").header("Authorization", "Bearer " + tokens.accessToken())).andReturn(),
                403, "FORBIDDEN");
        // 小程序接口不受 PC CSRF 影响（App 链单独关闭 CSRF）
        expectOk(appPost(tokens.accessToken(), "/student/growth/consents/NUTRITION/grant", map("version", "v1")));
        // 未携带 Bearer 访问受保护小程序接口 → 401
        expectError(mockMvc.perform(get(APP + "/student/growth/status")).andReturn(), 401, "UNAUTHORIZED");
    }
}
