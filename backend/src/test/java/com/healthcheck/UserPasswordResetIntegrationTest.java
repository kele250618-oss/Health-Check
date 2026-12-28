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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * SEC-01c 管理员重置密码与强制首次改密的真实 MySQL 测试库集成测试。
 * 每个用例创建独立临时账号，结束后清理临时账号及其审计，不修改演示账号。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class UserPasswordResetIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String DEMO_PASSWORD = "Demo@1234";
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

    private Long targetId;
    private String targetLogin;
    private Session admin;
    private Session teacher;
    private Long adminId;

    private record Session(MockHttpSession session, String csrf) {
    }

    @BeforeEach
    void setUp() throws Exception {
        admin = login("admin", DEMO_PASSWORD);
        teacher = login("teacher1", DEMO_PASSWORD);
        adminId = jdbcTemplate.queryForObject(
                "SELECT id FROM users WHERE login = 'admin'", Long.class);
        targetLogin = "rst_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        User target = new User();
        target.setLogin(targetLogin);
        target.setPasswordHash(passwordEncoder.encode(INITIAL_PASSWORD));
        target.setDisplayName("重置密码测试账号");
        target.setRole("STUDENT");
        target.setEnabled(true);
        userMapper.insert(target);
        targetId = target.getId();
    }

    @AfterEach
    void cleanUp() {
        if (targetId != null) {
            jdbcTemplate.update("DELETE FROM audit_logs WHERE actor_id = ? OR target_id = ?",
                    targetId, targetId);
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", targetId);
            targetId = null;
        }
    }

    @Test
    @DisplayName("管理员重置密码：返回一次性临时密码、标记首次改密、递增凭据版本并写审计，不回显旧密码")
    void adminResetMarksMustChangeAndAuditsWithoutSecrets() throws Exception {
        int beforeVersion = credentialVersion(targetId);

        MvcResult result = mockMvc.perform(post("/api/v1/admin/users/{id}/reset-password", targetId)
                .session(admin.session).header(CSRF_HEADER, admin.csrf)).andReturn();

        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode response = body(result);
        String temporaryPassword = response.path("temporaryPassword").asText();
        assertThat(response.path("userId").asLong()).isEqualTo(targetId);
        assertThat(response.path("login").asText()).isEqualTo(targetLogin);
        assertThat(response.path("mustChangePassword").asBoolean()).isTrue();
        assertThat(temporaryPassword).hasSize(16);
        assertThat(temporaryPassword)
                .matches(".*[A-Z].*")
                .matches(".*[a-z].*")
                .matches(".*[0-9].*")
                .matches(".*[!@#$%^&*\\-_=+].*");
        assertThat(temporaryPassword).isNotEqualTo(targetLogin);

        assertThat(jdbcTemplate.queryForObject(
                "SELECT must_change_password FROM users WHERE id = ?", Integer.class, targetId)).isEqualTo(1);
        assertThat(credentialVersion(targetId)).isEqualTo(beforeVersion + 1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, targetId))
                .startsWith("$2")
                .doesNotContain(temporaryPassword);

        List<Map<String, Object>> audits = jdbcTemplate.queryForList(
                "SELECT action, target_type, target_id, reason FROM audit_logs " +
                        "WHERE actor_id = ? AND target_id = ? AND action = 'USER_PASSWORD_RESET'",
                adminId, targetId);
        assertThat(audits).hasSize(1);
        assertThat(audits.get(0).get("target_type")).isEqualTo("USER");
        assertThat(String.valueOf(audits.get(0).get("reason")))
                .doesNotContain(temporaryPassword, INITIAL_PASSWORD, "$2", "password");

        assertThat(attemptLogin(targetLogin, INITIAL_PASSWORD).getResponse().getStatus()).isEqualTo(401);
        MvcResult temporaryLogin = attemptLogin(targetLogin, temporaryPassword);
        assertThat(temporaryLogin.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(temporaryLogin).path("mustChangePassword").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("强制改密账号仅可访问本人身份、CSRF 与改密接口；改密成功后标记清除、旧密码失效")
    void forcedPasswordChangeGatesBusinessApis() throws Exception {
        String temporaryPassword = resetPasswordFor(targetId);
        Session target = login(targetLogin, temporaryPassword);

        MvcResult me = doGet(target, "/api/v1/me");
        assertThat(me.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(me).path("mustChangePassword").asBoolean()).isTrue();

        MvcResult blocked = doGet(target, "/api/v1/me/tests");
        assertThat(blocked.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(blocked).path("code").asText()).isEqualTo("PASSWORD_CHANGE_REQUIRED");

        MvcResult missingCsrf = mockMvc.perform(put("/api/v1/me/password")
                .session(target.session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(passwordPayload(temporaryPassword, NEW_PASSWORD, NEW_PASSWORD)))).andReturn();
        assertThat(missingCsrf.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(missingCsrf).path("code").asText()).isEqualTo("CSRF_INVALID");

        MvcResult change = doPut(target, "/api/v1/me/password",
                passwordPayload(temporaryPassword, NEW_PASSWORD, NEW_PASSWORD));
        assertThat(change.getResponse().getStatus()).isEqualTo(204);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT must_change_password FROM users WHERE id = ?", Integer.class, targetId)).isZero();

        assertThat(attemptLogin(targetLogin, temporaryPassword).getResponse().getStatus()).isEqualTo(401);
        MvcResult newLogin = attemptLogin(targetLogin, NEW_PASSWORD);
        assertThat(newLogin.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(newLogin).path("mustChangePassword").asBoolean()).isFalse();

        JsonNode view = body(doGet(login(targetLogin, NEW_PASSWORD), "/api/v1/me"));
        assertThat(view.path("mustChangePassword").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("管理员重置后目标既有的其他会话在下一次请求 401 SESSION_REVOKED")
    void resetRevokesExistingTargetSessions() throws Exception {
        Session oldTargetSession = login(targetLogin, INITIAL_PASSWORD);
        resetPasswordFor(targetId);

        MvcResult oldSessionMe = doGet(oldTargetSession, "/api/v1/me");
        assertThat(oldSessionMe.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(oldSessionMe).path("code").asText()).isEqualTo("SESSION_REVOKED");
    }

    @Test
    @DisplayName("禁止重置自己；停用账号返回 USER_DISABLED；不存在返回 404")
    void rejectsInvalidResetTargets() throws Exception {
        MvcResult self = mockMvc.perform(post("/api/v1/admin/users/{id}/reset-password", adminId)
                .session(admin.session).header(CSRF_HEADER, admin.csrf)).andReturn();
        assertThat(self.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(self).path("code").asText()).isEqualTo("CANNOT_RESET_SELF");

        jdbcTemplate.update("UPDATE users SET enabled = 0 WHERE id = ?", targetId);
        MvcResult disabled = mockMvc.perform(post("/api/v1/admin/users/{id}/reset-password", targetId)
                .session(admin.session).header(CSRF_HEADER, admin.csrf)).andReturn();
        assertThat(disabled.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(disabled).path("code").asText()).isEqualTo("USER_DISABLED");

        MvcResult missing = mockMvc.perform(post("/api/v1/admin/users/{id}/reset-password", 999999L)
                .session(admin.session).header(CSRF_HEADER, admin.csrf)).andReturn();
        assertThat(missing.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(missing).path("code").asText()).isEqualTo("USER_NOT_FOUND");
    }

    @Test
    @DisplayName("仅 ADMIN 可重置密码；教师请求返回 403 且不修改账号")
    void rejectsNonAdminReset() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/users/{id}/reset-password", targetId)
                .session(teacher.session).header(CSRF_HEADER, teacher.csrf)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(403);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT must_change_password FROM users WHERE id = ?", Integer.class, targetId)).isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT credential_version FROM users WHERE id = ?", Integer.class, targetId)).isZero();
    }

    @Test
    @DisplayName("管理员重置密码写请求缺少 CSRF 时返回 403 CSRF_INVALID")
    void resetRequiresCsrf() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/users/{id}/reset-password", targetId)
                .session(admin.session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(result).path("code").asText()).isEqualTo("CSRF_INVALID");
    }

    private String resetPasswordFor(Long id) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/v1/admin/users/{id}/reset-password", id)
                .session(admin.session).header(CSRF_HEADER, admin.csrf)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).path("temporaryPassword").asText();
    }

    private int credentialVersion(Long id) {
        return jdbcTemplate.queryForObject(
                "SELECT credential_version FROM users WHERE id = ?", Integer.class, id);
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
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
}
