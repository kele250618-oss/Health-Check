package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.Member;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.ClassMapper;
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
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 班级名单 CSV 批量导入（EXAM-07 剩余）集成测试：
 * 两阶段预检/确认、逐行错误、有效行写入、重复导入跳过、权限与班级不存在。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ClassMemberImportIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private UserMapper userMapper;
    @Autowired
    private ClassMapper classMapper;
    @Autowired
    private PasswordEncoder passwordEncoder;

    private record Session(MockHttpSession session, String csrf) {
    }

    private String suffix;
    private Long classId;
    private Long otherClassId;
    private String okOneLogin;
    private String okTwoLogin;
    private String disabledLogin;
    private String teacherLogin;
    private String otherClassLogin;
    private String inClassLogin;
    private Session admin;
    private Session teacher;

    @BeforeEach
    void setUp() throws Exception {
        suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        classId = createClass("import-class-" + suffix);
        otherClassId = createClass("import-other-" + suffix);

        okOneLogin = createUser("imp_ok1_" + suffix, "STUDENT", true);
        okTwoLogin = createUser("imp_ok2_" + suffix, "STUDENT", true);
        disabledLogin = createUser("imp_disabled_" + suffix, "STUDENT", false);
        teacherLogin = createUser("imp_teacher_" + suffix, "TEACHER", true);
        otherClassLogin = createUser("imp_other_" + suffix, "STUDENT", true);
        inClassLogin = createUser("imp_inclass_" + suffix, "STUDENT", true);

        addMember(otherClassId, userId(otherClassLogin));
        addMember(classId, userId(inClassLogin));

        admin = login("admin", "Demo@1234");
        teacher = login("teacher1", "Demo@1234");
    }

    @AfterEach
    void cleanUp() {
        if (classId != null) {
            jdbcTemplate.update("DELETE FROM members WHERE class_id IN (?, ?)", classId,
                    otherClassId == null ? classId : otherClassId);
            jdbcTemplate.update("DELETE FROM audit_logs WHERE target_type = 'CLASS' AND target_id IN (?, ?)",
                    classId, otherClassId == null ? classId : otherClassId);
            jdbcTemplate.update("DELETE FROM classes WHERE id IN (?, ?)", classId,
                    otherClassId == null ? classId : otherClassId);
        }
        jdbcTemplate.update("DELETE FROM users WHERE login LIKE ?", "imp_%_" + suffix);
        classId = null;
        otherClassId = null;
        admin = null;
        teacher = null;
    }

    @Test
    @DisplayName("预检只读并逐行分类；导入只加入有效学生，重复导入跳过已有学生并写审计")
    void previewAndImportValidStudents() throws Exception {
        String csv = String.join("\n",
                "登录名",
                okOneLogin,
                okTwoLogin,
                okOneLogin,
                "imp_missing_" + suffix,
                disabledLogin,
                teacherLogin,
                otherClassLogin,
                inClassLogin);

        MvcResult preview = postJson(admin, importPath("preview"), csv);
        assertThat(preview.getResponse().getStatus()).isEqualTo(200);
        JsonNode previewBody = body(preview);
        assertThat(previewBody.path("total").asInt()).isEqualTo(8);
        assertThat(previewBody.path("validCount").asInt()).isEqualTo(2);
        assertThat(previewBody.path("invalidCount").asInt()).isEqualTo(6);
        assertThat(memberCount(classId)).isEqualTo(1);
        assertThat(findRow(previewBody, "imp_missing_" + suffix, false).path("errors").get(0).asText())
                .contains("账号不存在");
        assertThat(findRow(previewBody, okOneLogin, false).path("errors").get(0).asText()).contains("重复");

        MvcResult imported = postJson(admin, importPath("import"), csv);
        assertThat(imported.getResponse().getStatus()).isEqualTo(200);
        JsonNode importBody = body(imported);
        assertThat(importBody.path("added").asInt()).isEqualTo(2);
        assertThat(importBody.path("skipped").asInt()).isEqualTo(6);
        assertThat(memberCount(classId)).isEqualTo(3);
        assertThat(memberCountFor(classId, okOneLogin)).isEqualTo(1);
        assertThat(memberCountFor(classId, okTwoLogin)).isEqualTo(1);
        assertThat(memberCountFor(classId, otherClassLogin)).isZero();
        assertThat(countUsers("imp_missing_" + suffix)).isZero();
        assertThat(importAuditCount(classId)).isEqualTo(1);

        // 第二阶段不幂等重复写：已加入的学生现在会被逐行跳过
        MvcResult again = postJson(admin, importPath("import"), csv);
        assertThat(again.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(again).path("added").asInt()).isZero();
        assertThat(body(again).path("skipped").asInt()).isEqualTo(8);
        assertThat(memberCount(classId)).isEqualTo(3);
    }

    @Test
    @DisplayName("仅管理员可预检/导入；班级不存在返回 404")
    void importRequiresAdminAndExistingClass() throws Exception {
        MvcResult teacherPreview = postJson(teacher, importPath("preview"), "登录名\n" + okOneLogin);
        assertThat(teacherPreview.getResponse().getStatus()).isEqualTo(403);

        MvcResult adminUnknown = postJson(admin, "/api/v1/admin/classes/99999999/students/import/preview",
                "登录名\n" + okOneLogin);
        assertThat(adminUnknown.getResponse().getStatus()).isEqualTo(404);
    }

    // =====================================================================
    // 基础工具
    // =====================================================================

    private String importPath(String action) {
        return "/api/v1/admin/classes/" + classId + "/students"
                + ("preview".equals(action) ? "/import/preview" : "/import");
    }

    private Long createClass(String name) {
        ClassEntity entity = new ClassEntity();
        entity.setName(name);
        entity.setAcademicYear("2026-2027");
        entity.setMajor("测试专业");
        entity.setGroupCode("TEST");
        classMapper.insert(entity);
        return entity.getId();
    }

    private String createUser(String login, String role, boolean enabled) {
        User user = new User();
        user.setLogin(login);
        user.setPasswordHash(passwordEncoder.encode("Test@1234"));
        user.setDisplayName("导入测试-" + login.substring(Math.max(0, login.length() - 4)));
        user.setRole(role);
        user.setEnabled(enabled);
        userMapper.insert(user);
        return login;
    }

    private Long userId(String login) {
        return jdbcTemplate.queryForObject("SELECT id FROM users WHERE login = ?", Long.class, login);
    }

    private void addMember(Long classIdValue, Long userId) {
        Member member = new Member();
        member.setClassId(classIdValue);
        member.setUserId(userId);
        member.setRoleInClass("STUDENT");
        classMapper.insertMember(member);
    }

    private int memberCount(Long classIdValue) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM members WHERE class_id = ? AND role_in_class = 'STUDENT'",
                Integer.class, classIdValue);
        return count == null ? 0 : count;
    }

    private int memberCountFor(Long classIdValue, String login) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM members m JOIN users u ON u.id = m.user_id " +
                        "WHERE m.class_id = ? AND u.login = ? AND m.role_in_class = 'STUDENT'",
                Integer.class, classIdValue, login);
        return count == null ? 0 : count;
    }

    private int countUsers(String login) {
        Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM users WHERE login = ?",
                Integer.class, login);
        return count == null ? 0 : count;
    }

    private int importAuditCount(Long classIdValue) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'CLASS_MEMBER_IMPORT' AND target_type = 'CLASS' " +
                        "AND target_id = ? ",
                Integer.class, classIdValue);
        return count == null ? 0 : count;
    }

    private JsonNode findRow(JsonNode body, String login, boolean valid) {
        for (JsonNode row : body.path("rows")) {
            if (login.equals(row.path("login").asText()) && row.path("valid").asBoolean() == valid) {
                return row;
            }
        }
        throw new AssertionError("未找到行：" + login + "，valid=" + valid);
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
        MockHttpSession established = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(established, fetchCsrf(established));
    }

    private MvcResult postJson(Session session, String path, String content) throws Exception {
        return mockMvc.perform(post(path).session(session.session)
                .header(CSRF_HEADER, session.csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("content", content)))).andReturn();
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            result.put((String) kv[i], kv[i + 1]);
        }
        return result;
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }
}
