package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.service.NotificationService;
import org.flywaydb.core.Flyway;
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

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 站内通知（EXAM-04）/ 账号 CSV 批量导入（EXAM-07）/ 国标上报样例导出（EXAM-05 样例）集成测试。
 * 真实 MySQL 测试库（health_check_test），Flyway clean + migrate 后独立运行，不触碰开发库。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class NotificationImportExportIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private NotificationService notificationService;

    private record Session(MockHttpSession session, String csrf) {
    }

    private Session admin;
    private Session teacher;
    private Session studentA;
    private Session studentB;

    private long batchId;
    private long studentAId;
    private long studentBId;

    @BeforeAll
    void resetTestDatabaseAndLogin() throws Exception {
        flyway.clean();
        flyway.migrate();
        admin = login("admin", "Demo@1234");
        teacher = login("teacher1", "Demo@1234");
        studentA = login("student_a", "Demo@1234");
        studentB = login("student_b", "Demo@1234");
        batchId = jdbcTemplate.queryForObject("SELECT id FROM batches ORDER BY id LIMIT 1", Long.class);
        studentAId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE login = 'student_a'", Long.class);
        studentBId = jdbcTemplate.queryForObject("SELECT id FROM users WHERE login = 'student_b'", Long.class);
    }

    // =====================================================================
    // 基础工具（与 ApiIntegrationTest 相同的会话/CSRF 模式）
    // =====================================================================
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
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session))
                .andExpect(status().isOk()).andReturn();
        return body(result).get("token").asText();
    }

    private Session login(String login, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", password)))).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s", login).isEqualTo(200);
        MockHttpSession established = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(established, fetchCsrf(established));
    }

    private MvcResult doGet(Session session, String path) throws Exception {
        return mockMvc.perform(get(path).session(session.session)).andReturn();
    }

    private MvcResult doPost(Session session, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder builder = post(path).session(session.session)
                .header(CSRF_HEADER, session.csrf);
        if (payload != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(json(payload));
        }
        return mockMvc.perform(builder).andReturn();
    }

    private List<JsonNode> notificationsOf(Session session) throws Exception {
        MvcResult result = doGet(session, "/api/v1/notifications");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return toList(body(result).path("items"));
    }

    private List<JsonNode> toList(JsonNode array) {
        return objectMapper.convertValue(array, objectMapper.getTypeFactory()
                .constructCollectionType(List.class, JsonNode.class));
    }

    private int countByType(long userId, String type) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?", Integer.class, userId, type);
        return count == null ? 0 : count;
    }

    // =====================================================================
    // EXAM-04 站内通知
    // =====================================================================
    @Test
    @Order(1)
    @DisplayName("n01 通知按用户隔离：本人可见可读，他人 404，未读数与全部已读正确")
    void n01_notificationIsolationAndReadFlow() throws Exception {
        notificationService.notify(studentAId, NotificationService.TYPE_SYSTEM,
                "集成测试通知", "这是发给 student_a 的站内通知。", "/student/history");

        // 匿名访问需要认证
        MvcResult anonymous = mockMvc.perform(get("/api/v1/notifications")).andReturn();
        assertThat(anonymous.getResponse().getStatus()).isEqualTo(401);

        // 本人可见且未读
        MvcResult own = doGet(studentA, "/api/v1/notifications");
        assertThat(own.getResponse().getStatus()).isEqualTo(200);
        JsonNode page = body(own);
        assertThat(page.path("unreadCount").asInt()).isGreaterThanOrEqualTo(1);
        JsonNode seeded = toList(page.path("items")).stream()
                .filter(n -> "集成测试通知".equals(n.path("title").asText()))
                .findFirst().orElseThrow();
        assertThat(seeded.path("read").asBoolean()).isFalse();
        long notificationId = seeded.path("id").asLong();

        // 他人列表不含该通知；直接标记他人通知返回 404
        assertThat(notificationsOf(studentB).stream()
                .noneMatch(n -> n.path("id").asLong() == notificationId)).isTrue();
        assertThat(doPost(studentB, "/api/v1/notifications/" + notificationId + "/read", null)
                .getResponse().getStatus()).isEqualTo(404);

        // 本人标记已读：幂等，重复标记仍 200
        MvcResult marked = doPost(studentA, "/api/v1/notifications/" + notificationId + "/read", null);
        assertThat(marked.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(marked).path("read").asBoolean()).isTrue();
        MvcResult markedAgain = doPost(studentA, "/api/v1/notifications/" + notificationId + "/read", null);
        assertThat(markedAgain.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(markedAgain).path("read").asBoolean()).isTrue();

        // 未读数跟随变化；全部已读后归零
        notificationService.notify(studentAId, NotificationService.TYPE_SYSTEM, "第二条通知", "未读内容", null);
        assertThat(body(doGet(studentA, "/api/v1/notifications/unread-count")).path("unreadCount").asInt())
                .isGreaterThanOrEqualTo(1);
        MvcResult markAll = doPost(studentA, "/api/v1/notifications/read-all", null);
        assertThat(markAll.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(markAll).path("marked").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(body(doGet(studentA, "/api/v1/notifications/unread-count")).path("unreadCount").asInt()).isZero();
    }

    @Test
    @Order(2)
    @DisplayName("n02 业务触发：创建补测与免测审核通过均写入学生站内通知")
    void n02_makeupAndExemptionTriggers() throws Exception {
        int beforeMakeup = countByType(studentAId, NotificationService.TYPE_MAKEUP_CREATED);
        // 教师为 student_a 创建补测草稿 → MAKEUP_CREATED
        MvcResult created = doPost(teacher, "/api/v1/batches/" + batchId + "/tests",
                map("studentId", studentAId, "attemptType", "MAKEUP"));
        assertThat(created.getResponse().getStatus()).isEqualTo(200);
        assertThat(countByType(studentAId, NotificationService.TYPE_MAKEUP_CREATED)).isEqualTo(beforeMakeup + 1);

        // student_a 申请免测 → teacher 审核通过 → EXEMPTION_REVIEWED
        int beforeExemption = countByType(studentAId, NotificationService.TYPE_EXEMPTION_REVIEWED);
        MvcResult applied = doPost(studentA, "/api/v1/batches/" + batchId + "/exemptions",
                map("reason", "集成测试：伤病免测"));
        assertThat(applied.getResponse().getStatus()).isEqualTo(200);
        long exemptionId = body(applied).path("id").asLong();
        MvcResult reviewed = doPost(teacher, "/api/v1/exemptions/" + exemptionId + "/review",
                map("approved", true, "comment", "情况属实，同意免测"));
        assertThat(reviewed.getResponse().getStatus()).isEqualTo(200);
        assertThat(countByType(studentAId, NotificationService.TYPE_EXEMPTION_REVIEWED))
                .isEqualTo(beforeExemption + 1);

        // 通知内容含批次名与审核意见
        JsonNode latest = notificationsOf(studentA).stream()
                .filter(n -> "EXEMPTION_REVIEWED".equals(n.path("type").asText()))
                .findFirst().orElseThrow();
        assertThat(latest.path("content").asText()).contains("情况属实，同意免测");
    }

    // =====================================================================
    // EXAM-07 账号 CSV 批量导入
    // =====================================================================
    @Test
    @Order(3)
    @DisplayName("n03 批量导入：预检只校验不写库；导入创建有效行、跳过无效行、可登录、写审计")
    void n03_userImportPreviewAndCommit() throws Exception {
        String csv = """
                登录名,姓名,角色,密码,性别,年级
                imp_stu1,导入学生一,STUDENT,Import@1234,MALE,UG1
                imp stu!,坏登录名,STUDENT,Import@1234,MALE,UG1
                imp_stu2,短密码学生,STUDENT,short,,
                imp_tea1,导入教师一,TEACHER,Import@1234,MALE,
                imp_stu1,文件内重复,STUDENT,Import@1234,MALE,UG1
                admin,已存在管理员,ADMIN,Demo@1234,,
                """;
        MvcResult preview = doPost(admin, "/api/v1/admin/users/import/preview", map("content", csv));
        assertThat(preview.getResponse().getStatus()).isEqualTo(200);
        JsonNode previewBody = body(preview);
        assertThat(previewBody.path("total").asInt()).isEqualTo(6);
        assertThat(previewBody.path("validCount").asInt()).isEqualTo(1);
        assertThat(previewBody.path("invalidCount").asInt()).isEqualTo(5);
        List<JsonNode> rows = toList(previewBody.path("rows"));
        assertThat(rows.stream().filter(r -> r.path("login").asText().equals("imp stu!"))
                .allMatch(r -> r.path("errors").toString().contains("登录名"))).isTrue();
        assertThat(rows.stream().filter(r -> r.path("login").asText().equals("imp_stu2"))
                .allMatch(r -> r.path("errors").toString().contains("密码"))).isTrue();
        assertThat(rows.stream().filter(r -> r.path("login").asText().equals("imp_tea1"))
                .anyMatch(r -> r.path("errors").toString().contains("非学生账号"))).isTrue();
        assertThat(rows.stream()
                .filter(r -> r.path("login").asText().equals("imp_stu1")
                        && r.path("displayName").asText().equals("文件内重复"))
                .allMatch(r -> r.path("errors").toString().contains("文件内重复"))).isTrue();
        assertThat(rows.stream().filter(r -> r.path("login").asText().equals("admin"))
                .allMatch(r -> r.path("errors").toString().contains("已存在"))).isTrue();

        // 预检不写库：预检后 imp_stu1 仍可再次预检为有效（未被创建）
        assertThat(doPost(admin, "/api/v1/admin/users/import/preview", map("content", "imp_stu1,再次预检,STUDENT,Import@1234,MALE,UG1"))
                .getResponse().getStatus()).isEqualTo(200);

        // 教师无权导入
        assertThat(doPost(teacher, "/api/v1/admin/users/import", map("content", csv))
                .getResponse().getStatus()).isEqualTo(403);

        // 正式导入：创建 1 个、跳过 5 个
        MvcResult commit = doPost(admin, "/api/v1/admin/users/import", map("content", csv));
        assertThat(commit.getResponse().getStatus()).isEqualTo(200);
        JsonNode result = body(commit);
        assertThat(result.path("created").asInt()).isEqualTo(1);
        assertThat(result.path("skipped").asInt()).isEqualTo(5);

        // 导入账号可登录，且审计留痕
        assertThat(login("imp_stu1", "Import@1234") != null).isTrue();
        Integer auditCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'USER_IMPORT'", Integer.class);
        assertThat(auditCount).isGreaterThanOrEqualTo(1);
    }

    // =====================================================================
    // EXAM-05 国标上报样例导出
    // =====================================================================
    @Test
    @Order(4)
    @DisplayName("n04 上报样例导出：仅管理员；表头/数据行/缺测标注/告警与审计完整")
    void n04_nationalExport() throws Exception {
        // 教师无权导出
        assertThat(doGet(teacher, "/api/v1/admin/batches/" + batchId + "/national-export")
                .getResponse().getStatus()).isEqualTo(403);

        // 直接在测试库播种一条「已发布且当前版」的成绩记录 + 两条明细，验证数据行与缺测标注
        List<String> itemCodes = jdbcTemplate.queryForList("SELECT code FROM items ORDER BY code LIMIT 2", String.class);
        jdbcTemplate.update("""
                INSERT INTO tests(batch_id, student_id, revision, group_code, rule_set_id, status, attempt_type,
                                  total, grade, is_current, lock_version)
                VALUES (?, ?, 1, 'DEMO_M', (SELECT rule_set_id FROM batches WHERE id = ?), 'PUBLISHED', 'REGULAR',
                        86.0, NULL, 1, 0)
                """, batchId, studentBId, batchId);
        long testId = jdbcTemplate.queryForObject(
                "SELECT id FROM tests WHERE batch_id = ? AND student_id = ? ORDER BY id DESC LIMIT 1",
                Long.class, batchId, studentBId);
        for (int i = 0; i < itemCodes.size(); i++) {
            jdbcTemplate.update("""
                    INSERT INTO results(test_id, item_code, value, unit, points, contribution)
                    VALUES (?, ?, ?, '次', 90.0, 10.0)
                    """, testId, itemCodes.get(i), BigDecimal.valueOf(3 + i));
        }

        MvcResult export = doGet(admin, "/api/v1/admin/batches/" + batchId + "/national-export");
        assertThat(export.getResponse().getStatus()).isEqualTo(200);
        JsonNode payload = body(export);
        assertThat(payload.path("rowCount").asInt()).isGreaterThanOrEqualTo(1);
        String csv = payload.path("csv").asText();
        // UTF-8 BOM + 表头 + 数据行
        assertThat(csv.startsWith("\uFEFF")).isTrue();
        assertThat(csv).contains("学号,姓名,性别,年级,学生分组,类别,修订,总分,等级");
        assertThat(csv).contains("student_b");
        assertThat(csv).contains("缺测");
        assertThat(csv).contains("规则版本");
        // 告警：演示规则批次 + 未设置性别/年级学生提示
        assertThat(payload.path("warnings").toString()).contains("演示规则");
        assertThat(payload.path("scopeNote").asText()).contains("样例");
        Integer auditCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'NATIONAL_EXPORT'", Integer.class);
        assertThat(auditCount).isGreaterThanOrEqualTo(1);
    }
}
