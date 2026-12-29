package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.UserMapper;
import org.junit.jupiter.api.AfterEach;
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
import java.util.concurrent.ThreadLocalRandom;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * V24 新增角色（GENERAL_USER / ACADEMIC_AFFAIRS）与公开自注册 TEACHER 的权限边界回归测试。
 *
 * <p>背景：V24 上线记录（progress/test-record 2026-12-29 20:50）声称已覆盖“新角色仅可访问首页/个人中心/通知、
 * 业务/管理接口 403、/classes 返回空列表；公开自注册 TEACHER 无班级数据”，但仓库既有测试未包含这些断言
 * （PublicAuthIntegrationTest 只覆盖注册与找回密码）。本测试在真实 MySQL 测试库补齐：</p>
 * <ul>
 *   <li>普通用户、院系教务登录后：/me、/dashboard（空指标）、/classes（空）、/notifications（空）可用；
 *       管理端、教师端业务接口与班级成员、报告接口返回 403；个人中心改显示名仍可用；</li>
 *   <li>公开自注册的 TEACHER 账号默认没有任何班级授权：/classes、/batches 为空，成员/批次分析/管理端 403。</li>
 * </ul>
 * 不修改 seed 演示账号；临时账号与审计、验证码、通知、刷新令牌在用例结束后清理。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class NewRoleAuthorizationIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String PASSWORD = "OldPass!123";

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

    private record Session(MockHttpSession session, String csrf) {
    }

    @AfterEach
    void cleanTemporaryAccounts() {
        for (Long id : temporaryUserIds) {
            jdbcTemplate.update("DELETE FROM audit_logs WHERE actor_id = ? OR target_id = ?", id, id);
            jdbcTemplate.update("DELETE FROM auth_verification_codes WHERE user_id = ?", id);
            jdbcTemplate.update("DELETE FROM app_refresh_tokens WHERE principal_id = ?", id);
            jdbcTemplate.update("DELETE FROM notifications WHERE user_id = ?", id);
            jdbcTemplate.update("DELETE FROM members WHERE user_id = ?", id);
            jdbcTemplate.update("DELETE FROM notification_preferences WHERE user_id = ?", id);
            jdbcTemplate.update("DELETE FROM users WHERE id = ?", id);
        }
        temporaryUserIds.clear();
    }

    @Test
    @DisplayName("普通用户/院系教务：仅自身、个人中心与通知可用；仪表盘/班级为空，管理/教师业务接口 403")
    void newRolesOnlyHaveSelfAndNotificationAccess() throws Exception {
        for (String role : List.of("GENERAL_USER", "ACADEMIC_AFFAIRS")) {
            String login = createTemporaryUser(role);
            Session session = login(login, PASSWORD);

            JsonNode me = body(ok(doGet(session, "/api/v1/me")));
            assertThat(me.path("login").asText()).isEqualTo(login);
            assertThat(me.path("role").asText()).isEqualTo(role);

            // 仪表盘返回空指标，不泄露任何体测/班级数据
            JsonNode dashboard = body(ok(doGet(session, "/api/v1/dashboard")));
            assertThat(dashboard.path("role").asText()).isEqualTo(role);
            assertThat(dashboard.path("metrics").isObject()).isTrue();
            assertThat(dashboard.path("metrics").size()).as("%s dashboard metrics", role).isZero();

            // 班级列表为空；通知中心可用且为空
            JsonNode classes = body(ok(doGet(session, "/api/v1/classes")));
            assertThat(classes.isArray()).isTrue();
            assertThat(classes.size()).as("%s classes", role).isZero();

            JsonNode notifications = body(ok(doGet(session, "/api/v1/notifications")));
            assertThat(notifications.path("items").isArray()).isTrue();
            assertThat(notifications.path("items").size()).isZero();
            assertThat(notifications.path("unreadCount").asInt()).isZero();
            assertThat(body(ok(doGet(session, "/api/v1/notifications/unread-count")))
                    .path("unreadCount").asInt()).isZero();

            // 管理端/教师端/学生业务接口一律 403（不能仅凭登录读取业务数据）
            for (String path : List.of(
                    "/api/v1/admin/users",
                    "/api/v1/admin/audit",
                    "/api/v1/analytics/admin/overview",
                    "/api/v1/analytics/teacher/batches/1",
                    "/api/v1/batches")) {
                MvcResult denied = doGet(session, path);
                assertThat(denied.getResponse().getStatus()).as("%s %s", role, path).isEqualTo(403);
            }

            // 若测试库存在演示班级/报告：班级成员与报告接口按角色拒绝（不依赖个人归属）
            Long classId = firstId("classes");
            if (classId != null) {
                MvcResult members = doGet(session, "/api/v1/classes/" + classId + "/members");
                assertThat(members.getResponse().getStatus()).as("%s class members", role).isEqualTo(403);
            }
            Long reportId = firstId("reports");
            if (reportId != null) {
                MvcResult report = doGet(session, "/api/v1/reports/" + reportId);
                assertThat(report.getResponse().getStatus()).as("%s report", role).isEqualTo(403);
            }

            // 个人中心仍可用：只能修改本人显示名
            String newDisplayName = role + "临时用户";
            MvcResult updated = doPatch(session, "/api/v1/me/profile", map("displayName", newDisplayName));
            assertThat(updated.getResponse().getStatus()).isEqualTo(200);
            assertThat(body(updated).path("displayName").asText()).isEqualTo(newDisplayName);
            assertThat(body(ok(doGet(session, "/api/v1/me"))).path("displayName").asText())
                    .isEqualTo(newDisplayName);
        }
    }

    @Test
    @DisplayName("公开自注册 TEACHER 默认无班级数据：班级/批次为空，成员/批次分析/管理端 403")
    void selfRegisteredTeacherHasNoClassDataByDefault() throws Exception {
        String login = registerPublicTeacher();
        Session session = login(login, PASSWORD);

        JsonNode me = body(ok(doGet(session, "/api/v1/me")));
        assertThat(me.path("login").asText()).isEqualTo(login);
        assertThat(me.path("role").asText()).isEqualTo("TEACHER");

        // 公开注册的教师未加入任何班级：班级与批次列表均为空
        JsonNode classes = body(ok(doGet(session, "/api/v1/classes")));
        assertThat(classes.isArray()).isTrue();
        assertThat(classes.size()).isZero();
        JsonNode batches = body(ok(doGet(session, "/api/v1/batches")));
        assertThat(batches.isArray()).isTrue();
        assertThat(batches.size()).isZero();

        Long classId = firstId("classes");
        if (classId != null) {
            assertThat(doGet(session, "/api/v1/classes/" + classId + "/members").getResponse().getStatus())
                    .isEqualTo(403);
        }
        // 未授权批次/分析/管理端接口仍 403
        for (String path : List.of(
                "/api/v1/analytics/teacher/batches/1",
                "/api/v1/admin/users",
                "/api/v1/admin/audit")) {
            assertThat(doGet(session, path).getResponse().getStatus()).as("teacher %s", path).isEqualTo(403);
        }
    }

    // =====================================================================
    // 基础工具
    // =====================================================================

    private String createTemporaryUser(String role) {
        String login = "roletest_" + role.toLowerCase() + "_"
                + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        User user = new User();
        user.setLogin(login);
        user.setPasswordHash(passwordEncoder.encode(PASSWORD));
        user.setDisplayName("临时" + role + "用户");
        user.setRole(role);
        user.setEnabled(true);
        userMapper.insert(user);
        temporaryUserIds.add(user.getId());
        return login;
    }

    /** 走真实公开注册接口创建 TEACHER，验证“公开自注册教师”默认无任何班级授权。 */
    private String registerPublicTeacher() throws Exception {
        String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        String login = "pubteacher_" + suffix;
        String phone = "139" + String.format("%08d", ThreadLocalRandom.current().nextInt(100_000_000));
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("login", login);
        payload.put("password", PASSWORD);
        payload.put("confirmPassword", PASSWORD);
        payload.put("displayName", "公开注册教师");
        payload.put("role", "TEACHER");
        payload.put("email", "");
        payload.put("phone", phone);
        payload.put("sex", "");
        payload.put("grade", "");

        MockHttpSession session = new MockHttpSession();
        String csrf = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/auth/register")
                .session(session)
                .header(CSRF_HEADER, csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(payload))).andReturn();
        assertThat(result.getResponse().getStatus()).as("register teacher %s", login).isEqualTo(201);
        long id = body(result).path("id").asLong();
        temporaryUserIds.add(id);
        return login;
    }

    private Long firstId(String table) {
        List<Long> ids = jdbcTemplate.queryForList("SELECT id FROM " + table + " ORDER BY id LIMIT 1", Long.class);
        return ids.isEmpty() ? null : ids.get(0);
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).path("token").asText();
    }

    private Session login(String loginName, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session)
                .header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", loginName, "password", password)))).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s", loginName).isEqualTo(200);
        MockHttpSession loggedIn = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(loggedIn, fetchCsrf(loggedIn));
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

    private MvcResult ok(MvcResult result) {
        assertThat(result.getResponse().getStatus())
                .as("expected 200, body=%s", rawBody(result)).isEqualTo(200);
        return result;
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(rawBody(result));
    }

    private String rawBody(MvcResult result) {
        try {
            return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        } catch (Exception ex) {
            return "";
        }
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
}
