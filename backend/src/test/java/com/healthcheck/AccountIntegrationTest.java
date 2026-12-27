package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.UserMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * 个人中心与自助改密的真实 MySQL 测试库集成测试。
 * 每个用例创建独立临时账号，结束后删除临时账号及其审计记录，不修改 seed_demo 账号。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String INITIAL_PASSWORD = "OldPass!123";
    private static final String NEW_PASSWORD = "NewPass!456";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private UserMapper userMapper;
    @Autowired
    private PasswordEncoder passwordEncoder;

    private Long userId;
    private String login;

    private record Session(MockHttpSession session, String csrf) {
    }

    @BeforeEach
    void createTemporaryAccount() {
        login = "acct_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        User user = new User();
        user.setLogin(login);
        user.setPasswordHash(passwordEncoder.encode(INITIAL_PASSWORD));
        user.setDisplayName("临时账号");
        user.setRole("STUDENT");
        user.setEnabled(true);
        userMapper.insert(user);
        userId = user.getId();
    }

    @AfterEach
    void cleanTemporaryAccount() {
        if (userId == null) {
            return;
        }
        jdbcTemplate.update("DELETE FROM audit_logs WHERE actor_id = ? OR target_id = ?", userId, userId);
        jdbcTemplate.update("DELETE FROM users WHERE id = ?", userId);
        userId = null;
    }

    @Test
    @DisplayName("未登录访问 GET/PATCH/PUT 返回 401")
    void unauthenticatedRequestsReturn401() throws Exception {
        MvcResult getMe = mockMvc.perform(get("/api/v1/me")).andReturn();
        assertThat(getMe.getResponse().getStatus()).isEqualTo(401);

        MockHttpSession anonymous = new MockHttpSession();
        String token = fetchCsrf(anonymous);
        MvcResult patchProfile = mockMvc.perform(patch("/api/v1/me/profile")
                .session(anonymous).header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("displayName", "未登录修改")))).andReturn();
        assertThat(patchProfile.getResponse().getStatus()).isEqualTo(401);

        MvcResult putPassword = mockMvc.perform(put("/api/v1/me/password")
                .session(anonymous).header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(passwordPayload(INITIAL_PASSWORD, NEW_PASSWORD, NEW_PASSWORD)))).andReturn();
        assertThat(putPassword.getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    @DisplayName("已登录但缺少 CSRF 的 PATCH/PUT 被拒绝")
    void writeRequestsWithoutCsrfAreRejected() throws Exception {
        Session session = login(login, INITIAL_PASSWORD);

        MvcResult patchWithoutCsrf = mockMvc.perform(patch("/api/v1/me/profile")
                .session(session.session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("displayName", "无令牌修改")))).andReturn();
        assertThat(patchWithoutCsrf.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(patchWithoutCsrf).path("code").asText()).isEqualTo("CSRF_INVALID");

        MvcResult putWithoutCsrf = mockMvc.perform(put("/api/v1/me/password")
                .session(session.session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(passwordPayload(INITIAL_PASSWORD, NEW_PASSWORD, NEW_PASSWORD)))).andReturn();
        assertThat(putWithoutCsrf.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(putWithoutCsrf).path("code").asText()).isEqualTo("CSRF_INVALID");
    }

    @Test
    @DisplayName("修改显示名成功：trim、返回新用户、GET /me 同步并写审计，请求体 userId 不生效")
    void updatesDisplayNameAndAudits() throws Exception {
        Session session = login(login, INITIAL_PASSWORD);

        MvcResult result = doPatch(session, "/api/v1/me/profile",
                map("displayName", "  新显示名  ", "userId", 999999L));
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode updated = body(result);
        assertThat(updated.path("id").asLong()).isEqualTo(userId);
        assertThat(updated.path("login").asText()).isEqualTo(login);
        assertThat(updated.path("displayName").asText()).isEqualTo("新显示名");
        assertThat(updated.path("role").asText()).isEqualTo("STUDENT");

        JsonNode me = body(doGet(session, "/api/v1/me"));
        assertThat(me.path("displayName").asText()).isEqualTo("新显示名");
        assertThat(me.path("id").asLong()).isEqualTo(userId);

        List<Map<String, Object>> audits = auditsFor("USER_DISPLAY_NAME_UPDATE");
        assertThat(audits).hasSize(1);
        assertThat(audits.get(0).get("target_type")).isEqualTo("USER");
        assertThat(((Number) audits.get(0).get("target_id")).longValue()).isEqualTo(userId);
        assertThat(String.valueOf(audits.get(0).get("reason"))).isEqualTo("用户自助修改显示名");
    }

    @Test
    @DisplayName("显示名为空、仅空格或超过 50 个字符返回 422 且不更新")
    void rejectsInvalidDisplayName() throws Exception {
        Session session = login(login, INITIAL_PASSWORD);

        for (String invalid : List.of("", "   ", "显".repeat(51))) {
            MvcResult result = doPatch(session, "/api/v1/me/profile", map("displayName", invalid));
            assertThat(result.getResponse().getStatus()).isEqualTo(422);
            JsonNode error = body(result);
            assertThat(error.path("code").asText()).isEqualTo("VALIDATION_ERROR");
            assertThat(fieldErrors(error)).anySatisfy(field -> {
                assertThat(field.path("field").asText()).isEqualTo("displayName");
                assertThat(field.path("message").asText()).isNotBlank();
            });
        }
        assertThat(body(doGet(session, "/api/v1/me")).path("displayName").asText()).isEqualTo("临时账号");
        assertThat(auditsFor("USER_DISPLAY_NAME_UPDATE")).isEmpty();
    }

    @Test
    @DisplayName("新密码长度、确认密码不一致及必填校验失败返回 422 VALIDATION_ERROR")
    void rejectsInvalidNewPasswordAndConfirmation() throws Exception {
        Session session = login(login, INITIAL_PASSWORD);

        MvcResult tooShort = doPut(session, "/api/v1/me/password",
                passwordPayload(INITIAL_PASSWORD, "short", "short"));
        assertThat(tooShort.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(tooShort).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(fieldErrors(body(tooShort)))
                .anySatisfy(field -> assertThat(field.path("field").asText()).isEqualTo("newPassword"));

        MvcResult tooLong = doPut(session, "/api/v1/me/password",
                passwordPayload(INITIAL_PASSWORD, "x".repeat(73), "x".repeat(73)));
        assertThat(tooLong.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(tooLong).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(fieldErrors(body(tooLong)))
                .anySatisfy(field -> assertThat(field.path("field").asText()).isEqualTo("newPassword"));

        MvcResult mismatch = doPut(session, "/api/v1/me/password",
                passwordPayload(INITIAL_PASSWORD, NEW_PASSWORD, "NewPass!457"));
        assertThat(mismatch.getResponse().getStatus()).isEqualTo(422);
        JsonNode mismatchBody = body(mismatch);
        assertThat(mismatchBody.path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(fieldErrors(mismatchBody)).anySatisfy(field -> {
            assertThat(field.path("field").asText()).isEqualTo("confirmPassword");
            assertThat(field.path("message").asText()).contains("不一致");
        });

        MvcResult blank = doPut(session, "/api/v1/me/password",
                passwordPayload("", "", ""));
        assertThat(blank.getResponse().getStatus()).isEqualTo(422);
        JsonNode blankBody = body(blank);
        assertThat(blankBody.path("code").asText()).isEqualTo("VALIDATION_ERROR");
        List<String> blankFields = fieldErrors(blankBody).stream().map(f -> f.path("field").asText()).toList();
        assertThat(blankFields).contains("currentPassword", "newPassword", "confirmPassword");

        assertThat(auditsFor("USER_PASSWORD_CHANGE")).isEmpty();
    }

    @Test
    @DisplayName("当前密码错误返回 422 INVALID_CURRENT_PASSWORD")
    void rejectsWrongCurrentPassword() throws Exception {
        Session session = login(login, INITIAL_PASSWORD);

        MvcResult result = doPut(session, "/api/v1/me/password",
                passwordPayload("WrongPass!999", NEW_PASSWORD, NEW_PASSWORD));
        assertThat(result.getResponse().getStatus()).isEqualTo(422);
        JsonNode error = body(result);
        assertThat(error.path("code").asText()).isEqualTo("INVALID_CURRENT_PASSWORD");
        assertThat(error.path("message").asText()).isEqualTo("当前密码不正确");
        assertThat(fieldErrors(error))
                .anySatisfy(field -> assertThat(field.path("field").asText()).isEqualTo("currentPassword"));
        assertThat(auditsFor("USER_PASSWORD_CHANGE")).isEmpty();
    }

    @Test
    @DisplayName("新密码与当前密码相同返回 422 PASSWORD_UNCHANGED")
    void rejectsUnchangedNewPassword() throws Exception {
        Session session = login(login, INITIAL_PASSWORD);

        MvcResult result = doPut(session, "/api/v1/me/password",
                passwordPayload(INITIAL_PASSWORD, INITIAL_PASSWORD, INITIAL_PASSWORD));
        assertThat(result.getResponse().getStatus()).isEqualTo(422);
        JsonNode error = body(result);
        assertThat(error.path("code").asText()).isEqualTo("PASSWORD_UNCHANGED");
        assertThat(error.path("message").asText()).isEqualTo("新密码不能与当前密码相同");
        assertThat(fieldErrors(error))
                .anySatisfy(field -> assertThat(field.path("field").asText()).isEqualTo("newPassword"));
        assertThat(auditsFor("USER_PASSWORD_CHANGE")).isEmpty();
    }

    @Test
    @DisplayName("修改密码成功 204：旧密码失效、新密码可登录、既有会话失效、审计不含密码")
    void changesPasswordAndAuditsWithoutSensitiveData() throws Exception {
        Session firstSession = login(login, INITIAL_PASSWORD);
        Session otherSession = login(login, INITIAL_PASSWORD);
        String oldHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, userId);

        MvcResult result = doPut(firstSession, "/api/v1/me/password",
                passwordPayload(INITIAL_PASSWORD, NEW_PASSWORD, NEW_PASSWORD));
        assertThat(result.getResponse().getStatus()).isEqualTo(204);
        assertThat(result.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEmpty();

        String newHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, userId);
        assertThat(newHash).isNotEqualTo(oldHash);
        assertThat(newHash).startsWith("$2");
        Integer credentialVersion = jdbcTemplate.queryForObject(
                "SELECT credential_version FROM users WHERE id = ?", Integer.class, userId);
        assertThat(credentialVersion).isEqualTo(1);

        // 另一既有会话在下一次请求即被凭据版本门禁拒绝
        MvcResult otherSessionMe = doGet(otherSession, "/api/v1/me");
        assertThat(otherSessionMe.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(otherSessionMe).path("code").asText()).isEqualTo("SESSION_REVOKED");

        // 当前会话仍可走退出通道清理服务端会话，随后同样不可继续使用
        MvcResult logout = mockMvc.perform(delete("/api/v1/sessions/current")
                .session(firstSession.session).header(CSRF_HEADER, firstSession.csrf)).andReturn();
        assertThat(logout.getResponse().getStatus()).isEqualTo(204);
        assertThat(doGet(firstSession, "/api/v1/me").getResponse().getStatus()).isEqualTo(401);

        MvcResult oldLogin = attemptLogin(login, INITIAL_PASSWORD);
        assertThat(oldLogin.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(oldLogin).path("code").asText()).isEqualTo("INVALID_CREDENTIALS");

        MvcResult newLogin = attemptLogin(login, NEW_PASSWORD);
        assertThat(newLogin.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(newLogin).path("login").asText()).isEqualTo(login);

        List<Map<String, Object>> audits = auditsFor("USER_PASSWORD_CHANGE");
        assertThat(audits).hasSize(1);
        assertThat(audits.get(0).get("target_type")).isEqualTo("USER");
        assertThat(((Number) audits.get(0).get("target_id")).longValue()).isEqualTo(userId);
        String reason = String.valueOf(audits.get(0).get("reason"));
        assertThat(reason).isEqualTo("用户自助修改登录密码");
        assertThat(reason).doesNotContain(INITIAL_PASSWORD, NEW_PASSWORD, "$2", "password");
    }

    // =====================================================================
    // 基础工具
    // =====================================================================

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session))
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).path("token").asText();
    }

    private MvcResult attemptLogin(String loginName, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        return mockMvc.perform(post("/api/v1/sessions").session(session)
                .header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", loginName, "password", password)))).andReturn();
    }

    private Session login(String loginName, String password) throws Exception {
        MvcResult result = attemptLogin(loginName, password);
        assertThat(result.getResponse().getStatus()).as("login %s", loginName).isEqualTo(200);
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(session, fetchCsrf(session));
    }

    private MvcResult doGet(Session session, String path) throws Exception {
        return mockMvc.perform(get(path).session(session.session)).andReturn();
    }

    private MvcResult doPatch(Session session, String path, Object payload) throws Exception {
        return mockMvc.perform(patch(path).session(session.session)
                .header(CSRF_HEADER, session.csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(payload))).andReturn();
    }

    private MvcResult doPut(Session session, String path, Object payload) throws Exception {
        return mockMvc.perform(put(path).session(session.session)
                .header(CSRF_HEADER, session.csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(payload))).andReturn();
    }

    private Map<String, Object> passwordPayload(String current, String next, String confirm) {
        return map("currentPassword", current, "newPassword", next, "confirmPassword", confirm);
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private List<JsonNode> fieldErrors(JsonNode error) {
        JsonNode fields = error.path("fieldErrors");
        assertThat(fields.isArray()).isTrue();
        List<JsonNode> result = new java.util.ArrayList<>();
        fields.forEach(result::add);
        return result;
    }

    private List<Map<String, Object>> auditsFor(String action) {
        return jdbcTemplate.queryForList(
                "SELECT action, target_type, target_id, reason FROM audit_logs " +
                        "WHERE actor_id = ? AND action = ? ORDER BY id DESC",
                userId, action);
    }
}
