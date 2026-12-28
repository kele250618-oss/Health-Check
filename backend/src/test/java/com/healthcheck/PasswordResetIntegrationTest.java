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

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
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
 * 管理员重置密码 + 强制首次改密的真实 MySQL 测试库集成测试。
 * 每个用例只操作独立临时账号，结束后清理临时账号及其审计记录，不触碰 seed_demo 账号与开发库。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PasswordResetIntegrationTest {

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

    private final List<Long> temporaryUserIds = new ArrayList<>();
    private String adminLogin;
    private String teacherLogin;
    private String targetLogin;
    private Long adminId;
    private Long teacherId;
    private Long targetId;

    private record Session(MockHttpSession session, String csrf) {
    }

    private record LoginResult(JsonNode body, Session session) {
    }

    @BeforeEach
    void createTemporaryAccounts() {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        adminLogin = "rst_admin_" + suffix;
        teacherLogin = "rst_teacher_" + suffix;
        targetLogin = "rst_target_" + suffix;
        adminId = createUser(adminLogin, "ADMIN");
        teacherId = createUser(teacherLogin, "TEACHER");
        targetId = createUser(targetLogin, "STUDENT");
    }

    @AfterEach
    void cleanTemporaryAccounts() {
        for (Long id : temporaryUserIds) {
            jdbcTemplate.update("DELETE FROM audit_logs WHERE actor_id = ? OR target_id = ?", id, id);
        }
        for (Long id : temporaryUserIds) {
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", id);
        }
        temporaryUserIds.clear();
    }

    @Test
    @DisplayName("ADMIN 重置启用用户：一次性临时密码、BCrypt/标记/凭据版本/审计无明文，且不能通过 GET 查询")
    void adminResetsEnabledUserAndAuditsWithoutPlaintext() throws Exception {
        Session admin = login(adminLogin, INITIAL_PASSWORD);
        Session teacher = login(teacherLogin, INITIAL_PASSWORD);
        String oldHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, targetId);

        // 非 ADMIN 403
        MvcResult teacherAttempt = doPost(teacher, "/api/v1/admin/users/" + targetId + "/reset-password");
        assertThat(teacherAttempt.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(teacherAttempt).path("code").asText()).isEqualTo("FORBIDDEN");

        // 目标学生自己（STUDENT）调用同样 403
        Session targetStudent = login(targetLogin, INITIAL_PASSWORD);
        MvcResult studentAttempt = doPost(targetStudent, "/api/v1/admin/users/" + adminId + "/reset-password");
        assertThat(studentAttempt.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(studentAttempt).path("code").asText()).isEqualTo("FORBIDDEN");

        // 管理员重置成功
        MvcResult result = doPost(admin, "/api/v1/admin/users/" + targetId + "/reset-password");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode payload = body(result);
        String temporaryPassword = payload.path("temporaryPassword").asText();
        assertThat(payload.path("userId").asLong()).isEqualTo(targetId);
        assertThat(payload.path("login").asText()).isEqualTo(targetLogin);
        assertThat(payload.path("displayName").asText()).isEqualTo("临时账号");
        assertThat(payload.path("mustChangePassword").asBoolean()).isTrue();
        assertThat(temporaryPassword).hasSize(16);
        assertThat(temporaryPassword).matches(".*[A-Z].*");
        assertThat(temporaryPassword).matches(".*[a-z].*");
        assertThat(temporaryPassword).matches(".*[0-9].*");
        assertThat(temporaryPassword).matches(".*[!@#$%^&*\\-_=+].*");
        assertThat(temporaryPassword).isNotEqualTo(INITIAL_PASSWORD);
        assertThat(temporaryPassword).isNotEqualTo(targetLogin);

        String newHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, targetId);
        assertThat(newHash).isNotEqualTo(oldHash).startsWith("$2");
        assertThat(passwordEncoder.matches(temporaryPassword, newHash)).isTrue();
        assertThat(passwordEncoder.matches(INITIAL_PASSWORD, newHash)).isFalse();
        Map<String, Object> state = jdbcTemplate.queryForMap(
                "SELECT credential_version, must_change_password FROM users WHERE id = ?", targetId);
        assertThat(((Number) state.get("credential_version")).intValue()).isEqualTo(1);
        assertThat((Boolean) state.get("must_change_password")).isTrue();

        // 审计存在、记录操作者/目标，且不包含临时密码/旧密码/哈希
        List<Map<String, Object>> audits = jdbcTemplate.queryForList(
                "SELECT actor_id, target_type, target_id, reason FROM audit_logs " +
                        "WHERE action = 'USER_PASSWORD_RESET' AND target_id = ? ORDER BY id DESC", targetId);
        assertThat(audits).hasSize(1);
        assertThat(((Number) audits.get(0).get("actor_id")).longValue()).isEqualTo(adminId);
        assertThat(audits.get(0).get("target_type")).isEqualTo("USER");
        assertThat(((Number) audits.get(0).get("target_id")).longValue()).isEqualTo(targetId);
        String reason = String.valueOf(audits.get(0).get("reason"));
        assertThat(reason).contains(targetLogin);
        assertThat(reason).doesNotContain(temporaryPassword, INITIAL_PASSWORD, NEW_PASSWORD, "$2", "password");
        List<String> allReasons = jdbcTemplate.queryForList(
                "SELECT reason FROM audit_logs WHERE actor_id IN (?, ?, ?) OR target_id IN (?, ?, ?)",
                String.class, adminId, teacherId, targetId, adminId, teacherId, targetId);
        assertThat(allReasons).allSatisfy(item -> assertThat(String.valueOf(item)).doesNotContain(temporaryPassword));

        // 不可再次查询：GET 同路径不提供查询
        MvcResult getAttempt = mockMvc.perform(get("/api/v1/admin/users/" + targetId + "/reset-password")
                .session(admin.session())).andReturn();
        assertThat(getAttempt.getResponse().getStatus()).isEqualTo(405);
    }

    @Test
    @DisplayName("管理员重置自己 422、停用账号 422、不存在 404、非法 id 422、缺少 CSRF 403，均不修改目标")
    void rejectsSelfDisabledMissingAndInvalidRequests() throws Exception {
        Session admin = login(adminLogin, INITIAL_PASSWORD);
        String adminHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, adminId);
        String targetHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, targetId);

        // 不能重置自己
        MvcResult self = doPost(admin, "/api/v1/admin/users/" + adminId + "/reset-password");
        assertThat(self.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(self).path("code").asText()).isEqualTo("CANNOT_RESET_SELF");
        assertThat(jdbcTemplate.queryForObject("SELECT password_hash FROM users WHERE id = ?", String.class, adminId))
                .isEqualTo(adminHash);

        // 停用账号不可重置
        jdbcTemplate.update("UPDATE users SET enabled = 0 WHERE id = ?", targetId);
        MvcResult disabled = doPost(admin, "/api/v1/admin/users/" + targetId + "/reset-password");
        assertThat(disabled.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(disabled).path("code").asText()).isEqualTo("USER_DISABLED");
        assertThat(jdbcTemplate.queryForObject("SELECT password_hash FROM users WHERE id = ?", String.class, targetId))
                .isEqualTo(targetHash);
        assertThat(auditsForTarget()).isEmpty();

        // 不存在
        MvcResult missing = doPost(admin, "/api/v1/admin/users/999999999/reset-password");
        assertThat(missing.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(missing).path("code").asText()).isEqualTo("USER_NOT_FOUND");

        // 非法路径参数
        MvcResult invalidId = doPost(admin, "/api/v1/admin/users/not-a-number/reset-password");
        assertThat(invalidId.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(invalidId).path("code").asText()).isEqualTo("INVALID_PARAMETER");

        // 缺少 CSRF
        MvcResult noCsrf = mockMvc.perform(post("/api/v1/admin/users/" + targetId + "/reset-password")
                .session(admin.session())).andReturn();
        assertThat(noCsrf.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(noCsrf).path("code").asText()).isEqualTo("CSRF_INVALID");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT must_change_password FROM users WHERE id = ?", Boolean.class, targetId)).isFalse();
    }

    @Test
    @DisplayName("重置后目标旧会话失效；临时密码首次登录只能访问改密/退出/身份接口，改密成功后恢复正常")
    void resetRevokesOldSessionAndEnforcesFirstLoginPasswordChange() throws Exception {
        Session oldTargetSession = login(targetLogin, INITIAL_PASSWORD);
        Session admin = login(adminLogin, INITIAL_PASSWORD);

        MvcResult reset = doPost(admin, "/api/v1/admin/users/" + targetId + "/reset-password");
        assertThat(reset.getResponse().getStatus()).isEqualTo(200);
        String temporaryPassword = body(reset).path("temporaryPassword").asText();

        // 旧会话下一次请求失效
        MvcResult oldSessionMe = mockMvc.perform(get("/api/v1/me").session(oldTargetSession.session())).andReturn();
        assertThat(oldSessionMe.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(oldSessionMe).path("code").asText()).isEqualTo("SESSION_REVOKED");

        // 旧密码不可登录；临时密码可登录并带回 mustChangePassword=true
        MvcResult oldLogin = attemptLogin(targetLogin, INITIAL_PASSWORD);
        assertThat(oldLogin.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(oldLogin).path("code").asText()).isEqualTo("INVALID_CREDENTIALS");

        LoginResult firstLogin = loginWithBody(targetLogin, temporaryPassword);
        assertThat(firstLogin.body().path("mustChangePassword").asBoolean()).isTrue();
        Session forced = firstLogin.session();
        // 第二个临时密码会话：用于验证改密成功后所有旧会话（含当前会话）都因凭据版本变化失效
        Session forcedSecond = loginWithBody(targetLogin, temporaryPassword).session();

        // 必要身份/CSRF 接口可访问，业务接口被后端强制拦截
        MvcResult me = doGet(forced, "/api/v1/me");
        assertThat(me.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(me).path("mustChangePassword").asBoolean()).isTrue();

        for (String path : List.of(
                "/api/v1/me/tests",
                "/api/v1/notifications/unread-count",
                "/api/v1/batches",
                "/api/v1/me/consents")) {
            MvcResult blocked = doGet(forced, path);
            assertThat(blocked.getResponse().getStatus()).as("blocked GET %s", path).isEqualTo(403);
            assertThat(body(blocked).path("code").asText()).as("blocked GET %s", path)
                    .isEqualTo("PASSWORD_CHANGE_REQUIRED");
        }

        // 资料修改等写接口同样在强制改密期间被拦截
        MvcResult blockedPatch = mockMvc.perform(patch("/api/v1/me/profile")
                .session(forced.session()).header(CSRF_HEADER, forced.csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("displayName", "不应生效")))).andReturn();
        assertThat(blockedPatch.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(blockedPatch).path("code").asText()).isEqualTo("PASSWORD_CHANGE_REQUIRED");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT display_name FROM users WHERE id = ?", String.class, targetId)).isEqualTo("临时账号");

        // CSRF 令牌接口在强制改密期间仍可用
        MvcResult csrf = mockMvc.perform(get("/api/v1/auth/csrf").session(forced.session())).andReturn();
        assertThat(csrf.getResponse().getStatus()).isEqualTo(200);

        // 新密码长度校验失败时返回 422，且仍保持强制改密
        MvcResult tooShort = doPut(forced, "/api/v1/me/password",
                passwordPayload(temporaryPassword, "short", "short"));
        assertThat(tooShort.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(tooShort).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        MvcResult tooLong = doPut(forced, "/api/v1/me/password",
                passwordPayload(temporaryPassword, "x".repeat(73), "x".repeat(73)));
        assertThat(tooLong.getResponse().getStatus()).isEqualTo(422);
        MvcResult mismatch = doPut(forced, "/api/v1/me/password",
                passwordPayload(temporaryPassword, NEW_PASSWORD, "NewPass!457"));
        assertThat(mismatch.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(mismatch).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT must_change_password FROM users WHERE id = ?", Boolean.class, targetId)).isTrue();

        // 改密成功：清除标记、凭据版本递增、退出后新密码可登录并恢复正常访问
        MvcResult changed = doPut(forced, "/api/v1/me/password",
                passwordPayload(temporaryPassword, NEW_PASSWORD, NEW_PASSWORD));
        assertThat(changed.getResponse().getStatus()).isEqualTo(204);
        Map<String, Object> state = jdbcTemplate.queryForMap(
                "SELECT credential_version, must_change_password FROM users WHERE id = ?", targetId);
        assertThat(((Number) state.get("credential_version")).intValue()).isEqualTo(2);
        assertThat((Boolean) state.get("must_change_password")).isFalse();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT credential_version FROM users WHERE id = ?", Integer.class, targetId)).isEqualTo(2);

        // 改密成功后另一临时密码会话因凭据版本变化失效；当前会话仍可按既有改密口径直接退出
        MvcResult staleMe = doGet(forcedSecond, "/api/v1/me");
        assertThat(staleMe.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(staleMe).path("code").asText()).isEqualTo("SESSION_REVOKED");
        MvcResult logout = mockMvc.perform(delete("/api/v1/sessions/current")
                .session(forced.session()).header(CSRF_HEADER, forced.csrf())).andReturn();
        assertThat(logout.getResponse().getStatus()).isEqualTo(204);
        assertThat(doGet(forced, "/api/v1/me").getResponse().getStatus()).isEqualTo(401);

        // 临时密码失效；新密码登录恢复正常访问
        MvcResult tempLogin = attemptLogin(targetLogin, temporaryPassword);
        assertThat(tempLogin.getResponse().getStatus()).isEqualTo(401);
        LoginResult relogin = loginWithBody(targetLogin, NEW_PASSWORD);
        assertThat(relogin.body().path("mustChangePassword").asBoolean()).isFalse();
        assertThat(doGet(relogin.session(), "/api/v1/me/tests").getResponse().getStatus()).isEqualTo(200);
        assertThat(doGet(relogin.session(), "/api/v1/me").getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    @DisplayName("未登录调用重置返回 401 UNAUTHORIZED，且不修改目标账号")
    void unauthenticatedResetReturns401() throws Exception {
        String originalHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, targetId);
        MockHttpSession anonymous = new MockHttpSession();
        String token = fetchCsrf(anonymous);

        MvcResult result = mockMvc.perform(post("/api/v1/admin/users/" + targetId + "/reset-password")
                .session(anonymous).header(CSRF_HEADER, token)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(result).path("code").asText()).isEqualTo("UNAUTHORIZED");
        assertThat(jdbcTemplate.queryForObject("SELECT password_hash FROM users WHERE id = ?", String.class, targetId))
                .isEqualTo(originalHash);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT must_change_password FROM users WHERE id = ?", Boolean.class, targetId)).isFalse();
        assertThat(auditsForTarget()).isEmpty();
    }

    @Test
    @DisplayName("重复重置：旧临时密码与旧临时会话立即失效，新临时密码仍强制改密；审计仅两次且不含临时密码")
    void repeatedResetInvalidatesPreviousTemporaryPassword() throws Exception {
        Session admin = login(adminLogin, INITIAL_PASSWORD);
        MvcResult firstReset = doPost(admin, "/api/v1/admin/users/" + targetId + "/reset-password");
        assertThat(firstReset.getResponse().getStatus()).isEqualTo(200);
        String firstTemporaryPassword = body(firstReset).path("temporaryPassword").asText();

        LoginResult firstTempLogin = loginWithBody(targetLogin, firstTemporaryPassword);
        assertThat(firstTempLogin.body().path("mustChangePassword").asBoolean()).isTrue();
        Session firstTempSession = firstTempLogin.session();

        // 再次重置：旧临时密码被新哈希替换，旧临时会话因凭据版本递增失效
        MvcResult secondReset = doPost(admin, "/api/v1/admin/users/" + targetId + "/reset-password");
        assertThat(secondReset.getResponse().getStatus()).isEqualTo(200);
        String secondTemporaryPassword = body(secondReset).path("temporaryPassword").asText();
        assertThat(secondTemporaryPassword).hasSize(16).isNotEqualTo(firstTemporaryPassword);
        Map<String, Object> state = jdbcTemplate.queryForMap(
                "SELECT credential_version, must_change_password, password_hash FROM users WHERE id = ?", targetId);
        assertThat(((Number) state.get("credential_version")).intValue()).isEqualTo(2);
        assertThat((Boolean) state.get("must_change_password")).isTrue();
        String storedHash = String.valueOf(state.get("password_hash"));
        assertThat(passwordEncoder.matches(secondTemporaryPassword, storedHash)).isTrue();
        assertThat(passwordEncoder.matches(firstTemporaryPassword, storedHash)).isFalse();

        MvcResult firstTempLoginAgain = attemptLogin(targetLogin, firstTemporaryPassword);
        assertThat(firstTempLoginAgain.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(firstTempLoginAgain).path("code").asText()).isEqualTo("INVALID_CREDENTIALS");
        MvcResult firstTempSessionMe = doGet(firstTempSession, "/api/v1/me");
        assertThat(firstTempSessionMe.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(firstTempSessionMe).path("code").asText()).isEqualTo("SESSION_REVOKED");
        assertThat(attemptLogin(targetLogin, INITIAL_PASSWORD).getResponse().getStatus()).isEqualTo(401);

        // 新临时密码可登录，仍被强制改密门禁拦截业务接口
        LoginResult secondTempLogin = loginWithBody(targetLogin, secondTemporaryPassword);
        assertThat(secondTempLogin.body().path("mustChangePassword").asBoolean()).isTrue();
        assertThat(body(doGet(secondTempLogin.session(), "/api/v1/me")).path("mustChangePassword").asBoolean()).isTrue();
        MvcResult blocked = doGet(secondTempLogin.session(), "/api/v1/me/tests");
        assertThat(blocked.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(blocked).path("code").asText()).isEqualTo("PASSWORD_CHANGE_REQUIRED");

        // 两次重置各写一条审计，均不包含任一次临时密码/哈希
        List<Map<String, Object>> audits = auditsForTarget();
        assertThat(audits).hasSize(2);
        for (Map<String, Object> audit : audits) {
            assertThat(((Number) audit.get("actor_id")).longValue()).isEqualTo(adminId);
            assertThat(audit.get("target_type")).isEqualTo("USER");
            String reason = String.valueOf(audit.get("reason"));
            assertThat(reason).doesNotContain(firstTemporaryPassword, secondTemporaryPassword, "$2",
                    INITIAL_PASSWORD, "password");
        }
    }

    // =====================================================================
    // 基础工具
    // =====================================================================

    private Long createUser(String login, String role) {
        User user = new User();
        user.setLogin(login);
        user.setPasswordHash(passwordEncoder.encode(INITIAL_PASSWORD));
        user.setDisplayName("临时账号");
        user.setRole(role);
        user.setEnabled(true);
        userMapper.insert(user);
        temporaryUserIds.add(user.getId());
        return user.getId();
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

    private LoginResult loginWithBody(String loginName, String password) throws Exception {
        MvcResult result = attemptLogin(loginName, password);
        assertThat(result.getResponse().getStatus()).as("login %s", loginName).isEqualTo(200);
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        return new LoginResult(body(result), new Session(session, fetchCsrf(session)));
    }

    private Session login(String loginName, String password) throws Exception {
        return loginWithBody(loginName, password).session();
    }

    private MvcResult doGet(Session session, String path) throws Exception {
        return mockMvc.perform(get(path).session(session.session())).andReturn();
    }

    private MvcResult doPost(Session session, String path) throws Exception {
        return mockMvc.perform(post(path).session(session.session())
                .header(CSRF_HEADER, session.csrf())).andReturn();
    }

    private MvcResult doPut(Session session, String path, Object payload) throws Exception {
        return mockMvc.perform(put(path).session(session.session())
                .header(CSRF_HEADER, session.csrf())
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

    private List<Map<String, Object>> auditsForTarget() {
        return jdbcTemplate.queryForList(
                "SELECT actor_id, target_type, target_id, reason FROM audit_logs " +
                        "WHERE action = 'USER_PASSWORD_RESET' AND target_id = ? ORDER BY id DESC", targetId);
    }
}
