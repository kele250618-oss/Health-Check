package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.service.VerificationCodeDeliveryService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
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
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 公开自助注册 + 邮箱/短信验证码找回密码 + 普通用户/院系教务角色的真实 MySQL 测试库集成测试。
 * 验证码发送使用 Mock 捕获，不访问真实 SMTP 或短信网关；不修改开发库与 seed 演示账号。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PublicAuthIntegrationTest {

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
    private PasswordEncoder passwordEncoder;

    @MockBean
    private VerificationCodeDeliveryService deliveryService;

    private final List<Long> temporaryUserIds = new ArrayList<>();
    private final AtomicReference<String> lastEmailCode = new AtomicReference<>();
    private final AtomicReference<String> lastEmailTarget = new AtomicReference<>();
    private final AtomicReference<String> lastSmsCode = new AtomicReference<>();
    private final AtomicReference<String> lastSmsTarget = new AtomicReference<>();

    private record AnonSession(MockHttpSession session, String csrf) {
    }

    private record LoginResult(JsonNode body, MockHttpSession session) {
    }

    @BeforeEach
    void setUpDeliveryMock() {
        reset(deliveryService);
        lastEmailCode.set(null);
        lastEmailTarget.set(null);
        lastSmsCode.set(null);
        lastSmsTarget.set(null);
        when(deliveryService.emailAvailable()).thenReturn(true);
        when(deliveryService.smsAvailable()).thenReturn(true);
        when(deliveryService.devLogDelivery()).thenReturn(false);
        doAnswer(invocation -> {
            lastEmailTarget.set(invocation.getArgument(0));
            lastEmailCode.set(invocation.getArgument(1));
            return null;
        }).when(deliveryService).sendEmail(anyString(), anyString(), anyInt());
        doAnswer(invocation -> {
            lastSmsTarget.set(invocation.getArgument(0));
            lastSmsCode.set(invocation.getArgument(1));
            return null;
        }).when(deliveryService).sendSms(anyString(), anyString(), anyInt());
    }

    @AfterEach
    void cleanTemporaryAccounts() {
        for (Long id : temporaryUserIds) {
            jdbcTemplate.update("DELETE FROM audit_logs WHERE actor_id = ? OR target_id = ?", id, id);
            jdbcTemplate.update("DELETE FROM auth_verification_codes WHERE user_id = ?", id);
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", id);
        }
        temporaryUserIds.clear();
    }

    @Test
    @DisplayName("公开配置可匿名读取；注册需 CSRF，开放四个非管理员角色并拒绝 ADMIN/缺字段/重复账号")
    void publicConfigAndPublicRegistrationRules() throws Exception {
        MvcResult configResult = mockMvc.perform(get("/api/v1/auth/public-config")).andReturn();
        assertThat(configResult.getResponse().getStatus()).isEqualTo(200);
        JsonNode config = body(configResult);
        assertThat(config.path("registrationEnabled").asBoolean()).isTrue();
        assertThat(config.path("emailAvailable").asBoolean()).isTrue();
        assertThat(config.path("smsAvailable").asBoolean()).isTrue();
        assertThat(config.path("registrationRoles").toString())
                .contains("STUDENT", "TEACHER", "ACADEMIC_AFFAIRS", "GENERAL_USER")
                .doesNotContain("ADMIN");

        // 无 CSRF 的匿名 POST 被拒绝
        MvcResult noCsrf = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(registerPayload("pubtest_nocsrf", "ADMIN", "nocsrf@example.com", null, null, null)))).andReturn();
        assertThat(noCsrf.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(noCsrf).path("code").asText()).isEqualTo("CSRF_INVALID");

        AnonSession anon = anonymousSession();

        // ADMIN 不可公开注册
        MvcResult adminAttempt = postJson(anon, "/api/v1/auth/register",
                registerPayload("pubtest_admin", "ADMIN", "pubtest_admin@example.com", null, null, null));
        assertThat(adminAttempt.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(adminAttempt).path("code").asText()).isEqualTo("VALIDATION_ERROR");

        // 学生缺性别/年级/联系方式
        MvcResult missingFields = postJson(anon, "/api/v1/auth/register",
                registerPayload("pubtest_missing", "STUDENT", "", "", null, null));
        assertThat(missingFields.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(missingFields).path("fieldErrors").toString())
                .contains("email", "sex", "grade");

        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String generalLogin = "pubtest_general_" + suffix;
        Map<String, Object> generalPayload = registerPayload(generalLogin, "GENERAL_USER",
                "PUBTEST_" + suffix + "@EXAMPLE.COM", "演示普通用户", null, null);
        MvcResult created = postJson(anon, "/api/v1/auth/register", generalPayload);
        assertThat(created.getResponse().getStatus()).isEqualTo(201);
        JsonNode createdBody = body(created);
        long generalId = createdBody.path("id").asLong();
        temporaryUserIds.add(generalId);
        assertThat(createdBody.path("role").asText()).isEqualTo("GENERAL_USER");
        assertThat(createdBody.path("login").asText()).isEqualTo(generalLogin);

        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT login, email, phone, role, password_hash, enabled FROM users WHERE id = ?", generalId);
        assertThat(row.get("role")).isEqualTo("GENERAL_USER");
        assertThat(row.get("email")).isEqualTo("pubtest_" + suffix + "@example.com");
        assertThat(row.get("phone")).isNull();
        assertThat(String.valueOf(row.get("password_hash"))).startsWith("$2");
        assertThat(passwordEncoder.matches(INITIAL_PASSWORD, String.valueOf(row.get("password_hash")))).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'USER_REGISTER' AND target_id = ?",
                Integer.class, generalId)).isEqualTo(1);

        // 重复登录名/邮箱
        MvcResult dupLogin = postJson(anon, "/api/v1/auth/register",
                registerPayload(generalLogin, "GENERAL_USER", "other_" + suffix + "@example.com", "重复", null, null));
        assertThat(dupLogin.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(dupLogin).path("fieldErrors").toString()).contains("login");

        MvcResult dupEmail = postJson(anon, "/api/v1/auth/register",
                registerPayload("pubtest_other_" + suffix, "TEACHER", "pubtest_" + suffix + "@example.com", "重复邮箱", null, null));
        assertThat(dupEmail.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(dupEmail).path("fieldErrors").toString()).contains("email");

        // 院系教务与教师可公开注册，手机号唯一
        MvcResult academic = postJson(anon, "/api/v1/auth/register",
                registerPayload("pubtest_academic_" + suffix, "ACADEMIC_AFFAIRS", "", "院系教务", null, randomPhone()));
        assertThat(academic.getResponse().getStatus()).isEqualTo(201);
        long academicId = body(academic).path("id").asLong();
        temporaryUserIds.add(academicId);
        assertThat(body(academic).path("role").asText()).isEqualTo("ACADEMIC_AFFAIRS");

        // 学生注册成功且写入性别/年级
        String studentLogin = "pubtest_student_" + suffix;
        MvcResult student = postJson(anon, "/api/v1/auth/register",
                registerPayload(studentLogin, "STUDENT", "pubtest_student_" + suffix + "@example.com",
                        "公开注册学生", "FEMALE", "UG2"));
        assertThat(student.getResponse().getStatus()).isEqualTo(201);
        long studentId = body(student).path("id").asLong();
        temporaryUserIds.add(studentId);
        Map<String, Object> studentRow = jdbcTemplate.queryForMap(
                "SELECT sex, grade, role FROM users WHERE id = ?", studentId);
        assertThat(studentRow.get("role")).isEqualTo("STUDENT");
        assertThat(studentRow.get("sex")).isEqualTo("FEMALE");
        assertThat(studentRow.get("grade")).isEqualTo("UG2");
    }

    @Test
    @DisplayName("邮箱验证码找回：通用防枚举响应、冷却不重发、错误码计次、正确码重置并使旧会话与旧密码失效")
    void emailSelfServiceResetFlow() throws Exception {
        AnonSession anon = anonymousSession();
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String login = "pubtest_email_" + suffix;
        String email = "pubtest_email_" + suffix + "@example.com";
        MvcResult registered = postJson(anon, "/api/v1/auth/register",
                registerPayload(login, "GENERAL_USER", email, "邮箱找回用户", null, null));
        assertThat(registered.getResponse().getStatus()).isEqualTo(201);
        long userId = body(registered).path("id").asLong();
        temporaryUserIds.add(userId);

        // 旧会话（重置后应失效）
        LoginResult oldLogin = login(login, INITIAL_PASSWORD);
        int oldCredentialVersion = jdbcTemplate.queryForObject(
                "SELECT credential_version FROM users WHERE id = ?", Integer.class, userId);

        // 不存在账号返回同样通用文案且不发送
        MvcResult missing = postJson(anon, "/api/v1/auth/password-reset/request",
                map("identifier", "public_no_such_" + suffix, "channel", "EMAIL"));
        assertThat(missing.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(missing).path("message").asText()).contains("如果账号存在且已绑定该联系方式");
        verify(deliveryService, times(0)).sendEmail(anyString(), anyString(), anyInt());

        // 发送验证码
        MvcResult requested = postJson(anon, "/api/v1/auth/password-reset/request",
                map("identifier", login, "channel", "EMAIL"));
        assertThat(requested.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(requested).path("message").asText()).isEqualTo(body(missing).path("message").asText());
        assertThat(lastEmailTarget.get()).isEqualTo(email);
        String code = lastEmailCode.get();
        assertThat(code).matches("\\d{6}");
        verify(deliveryService, times(1)).sendEmail(anyString(), anyString(), anyInt());

        // 60 秒冷却内重复请求不重发
        MvcResult again = postJson(anon, "/api/v1/auth/password-reset/request",
                map("identifier", email, "channel", "EMAIL"));
        assertThat(again.getResponse().getStatus()).isEqualTo(200);
        verify(deliveryService, times(1)).sendEmail(anyString(), anyString(), anyInt());

        // 数据库仅存 BCrypt 哈希与目标，不存明文验证码
        Map<String, Object> codeRow = jdbcTemplate.queryForMap(
                "SELECT target, code_hash, used_at, attempts, expires_at FROM auth_verification_codes " +
                        "WHERE user_id = ? ORDER BY id DESC LIMIT 1", userId);
        assertThat(codeRow.get("target")).isEqualTo(email);
        String codeHash = String.valueOf(codeRow.get("code_hash"));
        assertThat(codeHash).startsWith("$2").isNotEqualTo(code);
        assertThat(codeRow.get("used_at")).isNull();

        // 错误验证码 -> 422 并计次
        MvcResult wrongCode = postJson(anon, "/api/v1/auth/password-reset/confirm",
                map("identifier", login, "channel", "EMAIL", "code", "000000",
                        "newPassword", NEW_PASSWORD, "confirmPassword", NEW_PASSWORD));
        assertThat(wrongCode.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(wrongCode).path("code").asText()).isEqualTo("CODE_INVALID");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT attempts FROM auth_verification_codes WHERE user_id = ? ORDER BY id DESC LIMIT 1",
                Integer.class, userId)).isEqualTo(1);

        // 正确验证码重置成功
        MvcResult confirmed = postJson(anon, "/api/v1/auth/password-reset/confirm",
                map("identifier", login, "channel", "EMAIL", "code", code,
                        "newPassword", NEW_PASSWORD, "confirmPassword", NEW_PASSWORD));
        assertThat(confirmed.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(confirmed).path("message").asText()).contains("密码重置成功");

        String hashAfter = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, userId);
        assertThat(passwordEncoder.matches(NEW_PASSWORD, hashAfter)).isTrue();
        assertThat(passwordEncoder.matches(INITIAL_PASSWORD, hashAfter)).isFalse();
        int newCredentialVersion = jdbcTemplate.queryForObject(
                "SELECT credential_version FROM users WHERE id = ?", Integer.class, userId);
        assertThat(newCredentialVersion).isEqualTo(oldCredentialVersion + 1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT used_at FROM auth_verification_codes WHERE user_id = ? ORDER BY id DESC LIMIT 1",
                Object.class, userId)).isNotNull();

        // 验证码不可复用
        MvcResult reuse = postJson(anon, "/api/v1/auth/password-reset/confirm",
                map("identifier", login, "channel", "EMAIL", "code", code,
                        "newPassword", "Another!789", "confirmPassword", "Another!789"));
        assertThat(reuse.getResponse().getStatus()).isEqualTo(422);

        // 旧会话立即失效
        MvcResult meAfter = mockMvc.perform(get("/api/v1/me").session(oldLogin.session())).andReturn();
        assertThat(meAfter.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(meAfter).path("code").asText()).isEqualTo("SESSION_REVOKED");

        // 旧密码不可登录，新密码可登录
        assertThat(attemptLogin(login, INITIAL_PASSWORD).getResponse().getStatus()).isEqualTo(401);
        assertThat(attemptLogin(login, NEW_PASSWORD).getResponse().getStatus()).isEqualTo(200);

        // 审计存在且不含验证码/明文密码
        List<Map<String, Object>> audits = jdbcTemplate.queryForList(
                "SELECT actor_id, reason FROM audit_logs WHERE action = 'PASSWORD_RESET_SELF' AND target_id = ?",
                userId);
        assertThat(audits).hasSize(1);
        assertThat(((Number) audits.get(0).get("actor_id")).longValue()).isEqualTo(userId);
        assertThat(String.valueOf(audits.get(0).get("reason")))
                .contains("邮箱")
                .doesNotContain(code, INITIAL_PASSWORD, NEW_PASSWORD, "$2");
    }

    @Test
    @DisplayName("短信验证码找回可用；短信通道不可用时返回 503 CHANNEL_UNAVAILABLE")
    void smsSelfServiceResetAndUnavailableChannel() throws Exception {
        AnonSession anon = anonymousSession();
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        String login = "pubtest_sms_" + suffix;
        String phone = randomPhone();
        MvcResult registered = postJson(anon, "/api/v1/auth/register",
                registerPayload(login, "GENERAL_USER", "", "短信找回用户", null, phone));
        assertThat(registered.getResponse().getStatus()).isEqualTo(201);
        long userId = body(registered).path("id").asLong();
        temporaryUserIds.add(userId);

        MvcResult requested = postJson(anon, "/api/v1/auth/password-reset/request",
                map("identifier", phone, "channel", "SMS"));
        assertThat(requested.getResponse().getStatus()).isEqualTo(200);
        assertThat(lastSmsTarget.get()).isEqualTo(phone);
        String code = lastSmsCode.get();
        assertThat(code).matches("\\d{6}");

        MvcResult confirmed = postJson(anon, "/api/v1/auth/password-reset/confirm",
                map("identifier", login, "channel", "SMS", "code", code,
                        "newPassword", NEW_PASSWORD, "confirmPassword", NEW_PASSWORD));
        assertThat(confirmed.getResponse().getStatus()).isEqualTo(200);
        assertThat(passwordEncoder.matches(NEW_PASSWORD, jdbcTemplate.queryForObject(
                "SELECT password_hash FROM users WHERE id = ?", String.class, userId))).isTrue();
        List<Map<String, Object>> audits = jdbcTemplate.queryForList(
                "SELECT reason FROM audit_logs WHERE action = 'PASSWORD_RESET_SELF' AND target_id = ?", userId);
        assertThat(String.valueOf(audits.get(0).get("reason"))).contains("短信").doesNotContain(code);

        // 通道不可用 -> 503
        when(deliveryService.smsAvailable()).thenReturn(false);
        MvcResult unavailable = postJson(anon, "/api/v1/auth/password-reset/request",
                map("identifier", phone, "channel", "SMS"));
        assertThat(unavailable.getResponse().getStatus()).isEqualTo(503);
        assertThat(body(unavailable).path("code").asText()).isEqualTo("CHANNEL_UNAVAILABLE");
    }

    // =====================================================================
    // 辅助方法
    // =====================================================================

    private Map<String, Object> registerPayload(String login, String role, String email, String displayName,
                                                String sex, String gradeOrPhone) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("login", login);
        payload.put("password", INITIAL_PASSWORD);
        payload.put("confirmPassword", INITIAL_PASSWORD);
        payload.put("displayName", displayName == null || displayName.isBlank() ? "临时账号" : displayName);
        payload.put("role", role);
        payload.put("email", email);
        if ("GENERAL_USER".equals(role) || "TEACHER".equals(role) || "ACADEMIC_AFFAIRS".equals(role)) {
            payload.put("phone", gradeOrPhone);
        } else {
            payload.put("sex", sex);
            payload.put("grade", gradeOrPhone);
        }
        return payload;
    }

    private AnonSession anonymousSession() throws Exception {
        MockHttpSession session = new MockHttpSession();
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return new AnonSession(session, body(result).path("token").asText());
    }

    private MvcResult postJson(AnonSession session, String path, Object payload) throws Exception {
        return mockMvc.perform(post(path).session(session.session())
                .header(CSRF_HEADER, session.csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(payload))).andReturn();
    }

    private MvcResult attemptLogin(String loginName, String password) throws Exception {
        AnonSession anon = anonymousSession();
        return postJson(anon, "/api/v1/sessions", map("login", loginName, "password", password));
    }

    private LoginResult login(String loginName, String password) throws Exception {
        AnonSession anon = anonymousSession();
        MvcResult result = postJson(anon, "/api/v1/sessions", map("login", loginName, "password", password));
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        return new LoginResult(body(result), session);
    }

    private String randomPhone() {
        int tail = (int) (System.nanoTime() % 100_000_000L);
        if (tail < 0) tail = -tail;
        return "139" + String.format("%08d", tail);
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