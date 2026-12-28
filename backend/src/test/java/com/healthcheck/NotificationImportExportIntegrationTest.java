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
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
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
    private static final DateTimeFormatter DND_TIME = DateTimeFormatter.ofPattern("HH:mm");
    private static final ZoneId SHANGHAI = ZoneId.of("Asia/Shanghai");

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

    private MvcResult doPut(Session session, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder builder = put(path).session(session.session)
                .header(CSRF_HEADER, session.csrf);
        if (payload != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(json(payload));
        }
        return mockMvc.perform(builder).andReturn();
    }

    private MvcResult doDelete(Session session, String path) throws Exception {
        return mockMvc.perform(delete(path).session(session.session).header(CSRF_HEADER, session.csrf)).andReturn();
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

    private int countByTitle(long userId, String title) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND title = ?", Integer.class, userId, title);
        return count == null ? 0 : count;
    }

    /**
     * 给 student_b 布置稳定的 12 条通知夹具：
     * 每类 3 条；id 偶数已读、奇数未读，因此全局未读 6 条；
     * SYSTEM 3 条中仅 11 号未读。每个新测试开始时重建，避免相互依赖。
     */
    private void seedPaginationFixtureForStudentB() {
        jdbcTemplate.update("DELETE FROM notifications WHERE user_id = ?", studentBId);
        for (int i = 1; i <= 12; i++) {
            String type = switch ((i - 1) / 3) {
                case 0 -> NotificationService.TYPE_REPORT_PUBLISHED;
                case 1 -> NotificationService.TYPE_EXEMPTION_REVIEWED;
                case 2 -> NotificationService.TYPE_MAKEUP_CREATED;
                default -> NotificationService.TYPE_SYSTEM;
            };
            String readAt = i % 2 == 0 ? "CURRENT_TIMESTAMP(3)" : "NULL";
            jdbcTemplate.update(
                    "INSERT INTO notifications(user_id, type, title, content, link, read_at) " +
                            "VALUES(?, ?, ?, ?, ?, " + readAt + ")",
                    studentBId, type, "分页通知" + i, "分页测试内容" + i,
                    i == 1 ? "/student/history" : null);
        }
    }

    private int unreadCountOf(Session session) throws Exception {
        MvcResult result = doGet(session, "/api/v1/notifications/unread-count");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).path("unreadCount").asInt();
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

    // =====================================================================
    // 通知读侧升级：服务端分页、筛选、标记未读
    // =====================================================================
    @Test
    @Order(5)
    @DisplayName("n05 通知服务端分页：12 条按页返回、越界为空、旧 limit 模式兼容")
    void n05_notificationPaginationAndLegacyMode() throws Exception {
        seedPaginationFixtureForStudentB();

        MvcResult first = doGet(studentB, "/api/v1/notifications?page=1&size=5");
        assertThat(first.getResponse().getStatus()).isEqualTo(200);
        JsonNode firstBody = body(first);
        assertThat(firstBody.path("items").size()).isEqualTo(5);
        assertThat(firstBody.path("total").asInt()).isEqualTo(12);
        assertThat(firstBody.path("unreadCount").asInt()).isEqualTo(6);
        assertThat(firstBody.path("page").asInt()).isEqualTo(1);
        assertThat(firstBody.path("size").asInt()).isEqualTo(5);
        List<JsonNode> firstItems = toList(firstBody.path("items"));
        assertThat(firstItems.get(0).path("id").asLong()).isGreaterThan(firstItems.get(1).path("id").asLong());

        MvcResult third = doGet(studentB, "/api/v1/notifications?page=3&size=5");
        assertThat(third.getResponse().getStatus()).isEqualTo(200);
        JsonNode thirdBody = body(third);
        assertThat(thirdBody.path("items").size()).isEqualTo(2);
        assertThat(thirdBody.path("total").asInt()).isEqualTo(12);
        assertThat(thirdBody.path("page").asInt()).isEqualTo(3);
        assertThat(thirdBody.path("size").asInt()).isEqualTo(5);

        MvcResult outOfRange = doGet(studentB, "/api/v1/notifications?page=99&size=5");
        assertThat(outOfRange.getResponse().getStatus()).isEqualTo(200);
        JsonNode outOfRangeBody = body(outOfRange);
        assertThat(outOfRangeBody.path("items").isArray()).isTrue();
        assertThat(outOfRangeBody.path("items").size()).isZero();
        assertThat(outOfRangeBody.path("total").asInt()).isEqualTo(12);
        assertThat(outOfRangeBody.path("page").asInt()).isEqualTo(99);
        assertThat(outOfRangeBody.path("unreadCount").asInt()).isEqualTo(6);

        MvcResult clampedPage = doGet(studentB, "/api/v1/notifications?page=0&size=5");
        assertThat(clampedPage.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(clampedPage).path("page").asInt()).isEqualTo(1);

        MvcResult legacy = doGet(studentB, "/api/v1/notifications?limit=5");
        assertThat(legacy.getResponse().getStatus()).isEqualTo(200);
        JsonNode legacyBody = body(legacy);
        assertThat(legacyBody.path("items").size()).isEqualTo(5);
        assertThat(legacyBody.path("total").asInt()).isEqualTo(5);
        assertThat(legacyBody.path("page").asInt()).isEqualTo(1);
        assertThat(legacyBody.path("size").asInt()).isEqualTo(5);
        assertThat(legacyBody.path("unreadCount").asInt()).isEqualTo(6);

        // 同时传 page/size 与 limit 时，以 page/size 为准。
        MvcResult precedence = doGet(studentB, "/api/v1/notifications?limit=99&page=2&size=5");
        assertThat(precedence.getResponse().getStatus()).isEqualTo(200);
        JsonNode precedenceBody = body(precedence);
        assertThat(precedenceBody.path("items").size()).isEqualTo(5);
        assertThat(precedenceBody.path("total").asInt()).isEqualTo(12);
        assertThat(precedenceBody.path("page").asInt()).isEqualTo(2);
        assertThat(precedenceBody.path("size").asInt()).isEqualTo(5);
    }

    @Test
    @Order(6)
    @DisplayName("n06 通知筛选：type、unreadOnly 单独与组合；非法 type 400、未登录 401")
    void n06_notificationFiltersAndValidation() throws Exception {
        seedPaginationFixtureForStudentB();

        MvcResult byType = doGet(studentB, "/api/v1/notifications?page=1&size=10&type=SYSTEM");
        assertThat(byType.getResponse().getStatus()).isEqualTo(200);
        JsonNode byTypeBody = body(byType);
        assertThat(byTypeBody.path("total").asInt()).isEqualTo(3);
        assertThat(byTypeBody.path("items").size()).isEqualTo(3);
        assertThat(byTypeBody.path("unreadCount").asInt()).isEqualTo(6);
        assertThat(toList(byTypeBody.path("items")))
                .allMatch(item -> "SYSTEM".equals(item.path("type").asText()));

        MvcResult unreadOnly = doGet(studentB, "/api/v1/notifications?page=1&size=10&unreadOnly=true");
        assertThat(unreadOnly.getResponse().getStatus()).isEqualTo(200);
        JsonNode unreadOnlyBody = body(unreadOnly);
        assertThat(unreadOnlyBody.path("total").asInt()).isEqualTo(6);
        assertThat(unreadOnlyBody.path("items").size()).isEqualTo(6);
        assertThat(unreadOnlyBody.path("unreadCount").asInt()).isEqualTo(6);
        assertThat(toList(unreadOnlyBody.path("items")))
                .allMatch(item -> !item.path("read").asBoolean());

        MvcResult combined = doGet(studentB,
                "/api/v1/notifications?page=1&size=10&type=SYSTEM&unreadOnly=true");
        assertThat(combined.getResponse().getStatus()).isEqualTo(200);
        JsonNode combinedBody = body(combined);
        assertThat(combinedBody.path("total").asInt()).isEqualTo(1);
        assertThat(combinedBody.path("items").size()).isEqualTo(1);
        assertThat(combinedBody.path("items").get(0).path("title").asText()).isEqualTo("分页通知11");
        assertThat(combinedBody.path("unreadCount").asInt()).isEqualTo(6);

        // 旧 limit 模式同样接受筛选，但 total 仍为当前 items.size。
        MvcResult legacyTyped = doGet(studentB, "/api/v1/notifications?limit=5&type=SYSTEM");
        assertThat(legacyTyped.getResponse().getStatus()).isEqualTo(200);
        JsonNode legacyTypedBody = body(legacyTyped);
        assertThat(legacyTypedBody.path("items").size()).isEqualTo(3);
        assertThat(legacyTypedBody.path("total").asInt()).isEqualTo(3);
        assertThat(legacyTypedBody.path("page").asInt()).isEqualTo(1);
        assertThat(legacyTypedBody.path("size").asInt()).isEqualTo(5);

        MvcResult invalidType = doGet(studentB, "/api/v1/notifications?page=1&size=10&type=UNKNOWN");
        assertThat(invalidType.getResponse().getStatus()).isEqualTo(400);
        assertThat(body(invalidType).path("code").asText()).isEqualTo("INVALID_NOTIFICATION_TYPE");

        MvcResult anonymous = mockMvc.perform(get("/api/v1/notifications?page=1&size=10")).andReturn();
        assertThat(anonymous.getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    @Order(7)
    @DisplayName("n07 标记未读：已读转未读、未读数 +1、重复幂等，他人通知 404")
    void n07_markUnreadFlow() throws Exception {
        seedPaginationFixtureForStudentB();
        Long readId = jdbcTemplate.queryForObject(
                "SELECT id FROM notifications WHERE user_id = ? AND title = '分页通知12'",
                Long.class, studentBId);
        int auditBefore = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM audit_logs", Integer.class);
        int notificationCountBefore = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications", Integer.class);

        assertThat(unreadCountOf(studentB)).isEqualTo(6);

        MvcResult marked = doPost(studentB, "/api/v1/notifications/" + readId + "/unread", null);
        assertThat(marked.getResponse().getStatus()).isEqualTo(200);
        JsonNode markedBody = body(marked);
        assertThat(markedBody.path("read").asBoolean()).isFalse();
        assertThat(markedBody.path("readAt").isNull()).isTrue();
        assertThat(unreadCountOf(studentB)).isEqualTo(7);
        // 标记未读不写审计、不发新通知。
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM audit_logs", Integer.class))
                .isEqualTo(auditBefore);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM notifications", Integer.class))
                .isEqualTo(notificationCountBefore);

        // 已是未读时再次调用保持幂等。
        MvcResult repeated = doPost(studentB, "/api/v1/notifications/" + readId + "/unread", null);
        assertThat(repeated.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(repeated).path("read").asBoolean()).isFalse();
        assertThat(unreadCountOf(studentB)).isEqualTo(7);

        // 学生对他人通知操作统一 404，不泄露通知是否存在。
        MvcResult foreign = doPost(studentA, "/api/v1/notifications/" + readId + "/unread", null);
        assertThat(foreign.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(foreign).path("code").asText()).isEqualTo("NOTIFICATION_NOT_FOUND");
    }

    // =====================================================================
    // 通知中心后续：SYSTEM 公告发布/编辑/撤回
    // =====================================================================
    @Test
    @Order(8)
    @DisplayName("n08 系统公告：草稿不投递、发布群发、编辑同步、撤回软删并保留接收记录")
    void n08_systemAnnouncementLifecycle() throws Exception {
        int enabledUsers = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM users WHERE enabled = 1", Integer.class);
        List<JsonNode> before = notificationsOf(studentA);
        int unreadBefore = unreadCountOf(studentA);

        MvcResult created = doPost(admin, "/api/v1/admin/announcements",
                map("title", "系统公告验收", "content", "系统公告验收正文", "link", "/student/history"));
        assertThat(created.getResponse().getStatus()).isEqualTo(200);
        JsonNode createdBody = body(created);
        long announcementId = createdBody.path("id").asLong();
        assertThat(createdBody.path("status").asText()).isEqualTo("DRAFT");
        assertThat(createdBody.path("recipientCount").asInt()).isZero();
        assertThat(notificationsOf(studentA).stream()
                .noneMatch(item -> "系统公告验收".equals(item.path("title").asText()))).isTrue();

        MvcResult editedDraft = doPut(admin, "/api/v1/admin/announcements/" + announcementId,
                map("title", "系统公告验收（草稿更新）", "content", "草稿正文已更新", "link", "/student"));
        assertThat(editedDraft.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(editedDraft).path("status").asText()).isEqualTo("DRAFT");
        assertThat(notificationsOf(studentA).size()).isEqualTo(before.size());

        MvcResult published = doPost(admin, "/api/v1/admin/announcements/" + announcementId + "/publish", null);
        assertThat(published.getResponse().getStatus()).isEqualTo(200);
        JsonNode publishedBody = body(published);
        assertThat(publishedBody.path("status").asText()).isEqualTo("PUBLISHED");
        assertThat(publishedBody.path("recipientCount").asInt()).isEqualTo(enabledUsers);
        assertThat(publishedBody.path("publishedAt").isNull()).isFalse();
        List<JsonNode> afterPublish = notificationsOf(studentA);
        assertThat(afterPublish.size()).isEqualTo(before.size() + 1);
        JsonNode announcementNotification = afterPublish.stream()
                .filter(item -> "系统公告验收（草稿更新）".equals(item.path("title").asText()))
                .findFirst().orElseThrow();
        assertThat(announcementNotification.path("type").asText()).isEqualTo("SYSTEM");
        assertThat(announcementNotification.path("link").asText()).isEqualTo("/student");
        assertThat(announcementNotification.path("read").asBoolean()).isFalse();
        assertThat(unreadCountOf(studentA)).isEqualTo(unreadBefore + 1);

        MvcResult editedPublished = doPut(admin, "/api/v1/admin/announcements/" + announcementId,
                map("title", "系统公告验收（已发布更新）", "content", "发布后更新正文", "link", "/student/history"));
        assertThat(editedPublished.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(editedPublished).path("status").asText()).isEqualTo("PUBLISHED");
        List<JsonNode> afterEdit = notificationsOf(studentA);
        assertThat(afterEdit.size()).isEqualTo(before.size() + 1);
        assertThat(afterEdit.stream().anyMatch(item -> "系统公告验收（已发布更新）".equals(item.path("title").asText())))
                .isTrue();
        assertThat(afterEdit.stream().anyMatch(item -> "系统公告验收（草稿更新）".equals(item.path("title").asText())))
                .isFalse();
        assertThat(unreadCountOf(studentA)).isEqualTo(unreadBefore + 1);

        MvcResult revoked = doPost(admin, "/api/v1/admin/announcements/" + announcementId + "/revoke", null);
        assertThat(revoked.getResponse().getStatus()).isEqualTo(200);
        JsonNode revokedBody = body(revoked);
        assertThat(revokedBody.path("status").asText()).isEqualTo("REVOKED");
        assertThat(revokedBody.path("revokedAt").isNull()).isFalse();
        assertThat(revokedBody.path("recipientCount").asInt()).isEqualTo(enabledUsers);
        List<JsonNode> afterRevoke = notificationsOf(studentA);
        assertThat(afterRevoke.size()).isEqualTo(before.size());
        assertThat(afterRevoke.stream().noneMatch(item -> item.path("title").asText().startsWith("系统公告验收")))
                .isTrue();
        assertThat(unreadCountOf(studentA)).isEqualTo(unreadBefore);

        // 状态机：已撤回不可再发布或编辑，二次撤回失败。
        assertThat(doPost(admin, "/api/v1/admin/announcements/" + announcementId + "/publish", null)
                .getResponse().getStatus()).isEqualTo(409);
        assertThat(doPost(admin, "/api/v1/admin/announcements/" + announcementId + "/revoke", null)
                .getResponse().getStatus()).isEqualTo(409);
        assertThat(doPut(admin, "/api/v1/admin/announcements/" + announcementId,
                map("title", "不可编辑", "content", "不可编辑", "link", null))
                .getResponse().getStatus()).isEqualTo(409);

        for (String action : List.of("ANNOUNCEMENT_CREATE", "ANNOUNCEMENT_UPDATE",
                "ANNOUNCEMENT_PUBLISH", "ANNOUNCEMENT_REVOKE")) {
            Integer count = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM audit_logs WHERE action = ?", Integer.class, action);
            assertThat(count).as(action).isGreaterThanOrEqualTo(1);
        }
    }

    @Test
    @Order(9)
    @DisplayName("n09 系统公告：仅 ADMIN 可管理，标题/链接校验与公告列表")
    void n09_systemAnnouncementPermissionsAndValidation() throws Exception {
        assertThat(doGet(studentA, "/api/v1/admin/announcements").getResponse().getStatus()).isEqualTo(403);
        assertThat(doGet(teacher, "/api/v1/admin/announcements").getResponse().getStatus()).isEqualTo(403);
        assertThat(doPost(studentA, "/api/v1/admin/announcements",
                map("title", "学生不可发布", "content", "内容", "link", null)).getResponse().getStatus())
                .isEqualTo(403);
        assertThat(doGet(admin, "/api/v1/admin/announcements").getResponse().getStatus()).isEqualTo(200);

        MvcResult invalidLink = doPost(admin, "/api/v1/admin/announcements",
                map("title", "链接不合法", "content", "内容", "link", "https://example.com"));
        assertThat(invalidLink.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(invalidLink).path("fieldErrors").toString()).contains("link");

        MvcResult blankTitle = doPost(admin, "/api/v1/admin/announcements",
                map("title", "   ", "content", "内容", "link", null));
        assertThat(blankTitle.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(blankTitle).path("fieldErrors").toString()).contains("title");

        MvcResult missing = doPost(admin, "/api/v1/admin/announcements/999999/publish", null);
        assertThat(missing.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(missing).path("code").asText()).isEqualTo("ANNOUNCEMENT_NOT_FOUND");
    }

    @Test
    @Order(10)
    @DisplayName("n10 删除通知：仅本人软删除；列表与未读数同步；他人/管理员不可代删")
    void n10_softDeleteNotificationOnlySelf() throws Exception {
        notificationService.notify(studentAId, NotificationService.TYPE_SYSTEM,
                "删除验收通知", "用于验证本人软删除。", null);
        List<JsonNode> before = notificationsOf(studentA);
        JsonNode target = before.stream()
                .filter(item -> "删除验收通知".equals(item.path("title").asText()))
                .findFirst().orElseThrow();
        long targetId = target.path("id").asLong();
        int unreadBefore = unreadCountOf(studentA);

        MvcResult deleted = doDelete(studentA, "/api/v1/notifications/" + targetId);
        assertThat(deleted.getResponse().getStatus()).isEqualTo(204);
        assertThat(notificationsOf(studentA).size()).isEqualTo(before.size() - 1);
        assertThat(notificationsOf(studentA).stream()
                .noneMatch(item -> "删除验收通知".equals(item.path("title").asText()))).isTrue();
        assertThat(unreadCountOf(studentA)).isEqualTo(unreadBefore - 1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT deleted_at FROM notifications WHERE id = ?", java.sql.Timestamp.class, targetId)).isNotNull();

        MvcResult repeated = doDelete(studentA, "/api/v1/notifications/" + targetId);
        assertThat(repeated.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(repeated).path("code").asText()).isEqualTo("NOTIFICATION_NOT_FOUND");

        Long foreignId = jdbcTemplate.queryForObject(
                "SELECT id FROM notifications WHERE user_id = ? AND deleted_at IS NULL ORDER BY id LIMIT 1",
                Long.class, studentBId);
        assertThat(doDelete(studentA, "/api/v1/notifications/" + foreignId).getResponse().getStatus()).isEqualTo(404);
        // 管理员只能删除自己的通知，不能用本接口代删他人通知。
        assertThat(doDelete(admin, "/api/v1/notifications/" + foreignId).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @Order(11)
    @DisplayName("n11 教师侧事件：学生提交免测申请只通知班级已授权教师，并带批次审核链接")
    void n11_exemptionSubmittedNotifiesClassTeachers() throws Exception {
        Session studentC = login("student_c", "Demo@1234");
        long teacher1Id = jdbcTemplate.queryForObject(
                "SELECT id FROM users WHERE login = 'teacher1'", Long.class);
        long teacher2Id = jdbcTemplate.queryForObject(
                "SELECT id FROM users WHERE login = 'teacher2'", Long.class);
        int teacher1Before = countByType(teacher1Id, NotificationService.TYPE_EXEMPTION_SUBMITTED);
        int teacher2Before = countByType(teacher2Id, NotificationService.TYPE_EXEMPTION_SUBMITTED);

        MvcResult applied = doPost(studentC, "/api/v1/batches/" + batchId + "/exemptions",
                map("reason", "教师侧事件验收：学生提交免测申请"));
        assertThat(applied.getResponse().getStatus()).isEqualTo(200);
        assertThat(countByType(teacher1Id, NotificationService.TYPE_EXEMPTION_SUBMITTED))
                .isEqualTo(teacher1Before + 1);
        assertThat(countByType(teacher2Id, NotificationService.TYPE_EXEMPTION_SUBMITTED))
                .isEqualTo(teacher2Before);

        MvcResult list = doGet(teacher,
                "/api/v1/notifications?page=1&size=10&type=EXEMPTION_SUBMITTED");
        assertThat(list.getResponse().getStatus()).isEqualTo(200);
        List<JsonNode> notices = toList(body(list).path("items"));
        assertThat(notices).isNotEmpty();
        JsonNode notice = notices.stream()
                .filter(n -> n.path("content").asText().contains("student_c"))
                .findFirst().orElseThrow();
        assertThat(notice.path("type").asText()).isEqualTo("EXEMPTION_SUBMITTED");
        assertThat(notice.path("title").asText()).isEqualTo("有新的免测申请待审核");
        assertThat(notice.path("content").asText()).contains("学生丙").contains("student_c").contains("2026 年秋季学期模拟体测");
        assertThat(notice.path("link").asText()).isEqualTo("/teacher/batches/" + batchId);
        assertThat(notice.path("read").asBoolean()).isFalse();
    }

    @Test
    @Order(12)
    @DisplayName("n12 用户归档：已删除列表可见，本人可恢复；管理员不能代恢复；未读计数恢复")
    void n12_archivedListAndRestoreOnlySelf() throws Exception {
        notificationService.notify(studentAId, NotificationService.TYPE_SYSTEM,
                "归档验收通知", "用于验证本人归档与恢复。", "/student/history");
        int unreadBefore = unreadCountOf(studentA);
        JsonNode target = notificationsOf(studentA).stream()
                .filter(item -> "归档验收通知".equals(item.path("title").asText()))
                .findFirst().orElseThrow();
        long notificationId = target.path("id").asLong();

        assertThat(doDelete(studentA, "/api/v1/notifications/" + notificationId).getResponse().getStatus())
                .isEqualTo(204);
        assertThat(unreadCountOf(studentA)).isEqualTo(unreadBefore - 1);
        assertThat(notificationsOf(studentA).stream()
                .noneMatch(item -> "归档验收通知".equals(item.path("title").asText()))).isTrue();

        MvcResult archived = doGet(studentA,
                "/api/v1/notifications?archivedOnly=true&page=1&size=10&type=SYSTEM");
        assertThat(archived.getResponse().getStatus()).isEqualTo(200);
        JsonNode archivedBody = body(archived);
        assertThat(archivedBody.path("total").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(archivedBody.path("items").toString()).contains("归档验收通知");
        assertThat(doPost(admin, "/api/v1/notifications/" + notificationId + "/restore", null)
                .getResponse().getStatus()).isEqualTo(404);

        MvcResult restored = doPost(studentA, "/api/v1/notifications/" + notificationId + "/restore", null);
        assertThat(restored.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(restored).path("read").asBoolean()).isFalse();
        assertThat(unreadCountOf(studentA)).isEqualTo(unreadBefore);
        assertThat(notificationsOf(studentA).stream()
                .anyMatch(item -> "归档验收通知".equals(item.path("title").asText()))).isTrue();
        assertThat(body(doGet(studentA,
                "/api/v1/notifications?archivedOnly=true&page=1&size=10&type=SYSTEM")).path("items").toString())
                .doesNotContain("归档验收通知");
    }

    @Test
    @Order(13)
    @DisplayName("n13 公告生命周期：仅草稿可删除；已撤回公告恢复、不复活用户本人归档副本")
    void n13_announcementDraftDeleteAndRevokedRestore() throws Exception {
        MvcResult createdDraft = doPost(admin, "/api/v1/admin/announcements",
                map("title", "删除验收草稿", "content", "仅用于删除草稿验收", "link", null));
        assertThat(createdDraft.getResponse().getStatus()).isEqualTo(200);
        long draftId = body(createdDraft).path("id").asLong();
        assertThat(doDelete(admin, "/api/v1/admin/announcements/" + draftId).getResponse().getStatus())
                .isEqualTo(204);
        assertThat(doGet(admin, "/api/v1/admin/announcements").getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("删除验收草稿");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'ANNOUNCEMENT_DELETE' AND target_id = ?",
                Integer.class, draftId)).isEqualTo(1);

        MvcResult created = doPost(admin, "/api/v1/admin/announcements",
                map("title", "恢复验收公告", "content", "用于恢复已撤回公告验收", "link", "/student"));
        assertThat(created.getResponse().getStatus()).isEqualTo(200);
        long announcementId = body(created).path("id").asLong();
        assertThat(doPost(admin, "/api/v1/admin/announcements/" + announcementId + "/publish", null)
                .getResponse().getStatus()).isEqualTo(200);
        assertThat(doDelete(admin, "/api/v1/admin/announcements/" + announcementId).getResponse().getStatus())
                .isEqualTo(409);
        assertThat(notificationsOf(studentB).stream()
                .filter(item -> "恢复验收公告".equals(item.path("title").asText()))
                .findFirst()).isPresent();
        long userCopyId = notificationsOf(studentB).stream()
                .filter(item -> "恢复验收公告".equals(item.path("title").asText()))
                .findFirst().orElseThrow().path("id").asLong();
        assertThat(doDelete(studentB, "/api/v1/notifications/" + userCopyId).getResponse().getStatus())
                .isEqualTo(204);

        assertThat(doPost(admin, "/api/v1/admin/announcements/" + announcementId + "/revoke", null)
                .getResponse().getStatus()).isEqualTo(200);
        assertThat(doPost(studentB, "/api/v1/notifications/" + userCopyId + "/restore", null)
                .getResponse().getStatus()).isEqualTo(404);
        assertThat(notificationsOf(studentB).stream()
                .anyMatch(item -> "恢复验收公告".equals(item.path("title").asText()))).isFalse();
        assertThat(doGet(studentB, "/api/v1/notifications?archivedOnly=true&page=1&size=10").getResponse()
                .getContentAsString(StandardCharsets.UTF_8)).doesNotContain("恢复验收公告");

        MvcResult restored = doPost(admin, "/api/v1/admin/announcements/" + announcementId + "/restore", null);
        assertThat(restored.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(restored).path("status").asText()).isEqualTo("PUBLISHED");
        assertThat(body(restored).path("revokedAt").isNull()).isTrue();
        assertThat(notificationsOf(studentA).stream()
                .anyMatch(item -> "恢复验收公告".equals(item.path("title").asText()))).isTrue();
        assertThat(notificationsOf(studentB).stream()
                .anyMatch(item -> "恢复验收公告".equals(item.path("title").asText()))).isFalse();
        assertThat(doGet(studentB, "/api/v1/notifications?archivedOnly=true&page=1&size=10").getResponse()
                .getContentAsString(StandardCharsets.UTF_8)).contains("恢复验收公告");
        assertThat(doPost(studentB, "/api/v1/notifications/" + userCopyId + "/restore", null)
                .getResponse().getStatus()).isEqualTo(200);
        assertThat(notificationsOf(studentB).stream()
                .anyMatch(item -> "恢复验收公告".equals(item.path("title").asText()))).isTrue();
        assertThat(doGet(studentB, "/api/v1/notifications?archivedOnly=true&page=1&size=10").getResponse()
                .getContentAsString(StandardCharsets.UTF_8)).doesNotContain("恢复验收公告");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'ANNOUNCEMENT_RESTORE' AND target_id = ?",
                Integer.class, announcementId)).isEqualTo(1);
    }

    @Test
    @Order(14)
    @DisplayName("n14 通知偏好/免打扰：可选类型可关闭；DND 暂停可选；系统通知始终保留")
    void n14_notificationPreferencesAndDnd() throws Exception {
        // 从“无偏好行”状态开始，验证未保存过偏好的用户默认值。
        jdbcTemplate.update("DELETE FROM notification_preferences WHERE user_id = ?", studentAId);
        assertThat(mockMvc.perform(get("/api/v1/notifications/preferences")).andReturn()
                .getResponse().getStatus()).isEqualTo(401);
        MvcResult defaults = doGet(studentA, "/api/v1/notifications/preferences");
        assertThat(defaults.getResponse().getStatus()).isEqualTo(200);
        JsonNode defaultPref = body(defaults);
        assertThat(defaultPref.path("dndEnabled").asBoolean()).isFalse();
        assertThat(defaultPref.path("dndStartTime").isNull()).isTrue();
        assertThat(defaultPref.path("dndEndTime").isNull()).isTrue();
        assertThat(defaultPref.path("dndActive").asBoolean()).isFalse();
        assertThat(defaultPref.path("optionalTypes").path("REPORT_PUBLISHED").asBoolean()).isTrue();
        assertThat(defaultPref.path("optionalTypes").has("SYSTEM")).isFalse();
        assertThat(defaultPref.path("mandatoryTypes").toString()).contains("SYSTEM");
        assertThat(defaultPref.path("channels").size()).isEqualTo(4);
        assertThat(defaultPref.path("channels").path("IN_APP").asBoolean()).isTrue();
        assertThat(defaultPref.path("channels").path("EMAIL").asBoolean()).isFalse();
        assertThat(defaultPref.path("channels").path("SMS").asBoolean()).isFalse();
        assertThat(defaultPref.path("channels").path("WECHAT").asBoolean()).isFalse();
        assertThat(defaultPref.path("availableChannels").toString()).isEqualTo("[\"IN_APP\"]");
        assertThat(defaultPref.path("unavailableChannels").toString())
                .isEqualTo("[\"EMAIL\",\"SMS\",\"WECHAT\"]");

        MvcResult selected = doPut(studentA, "/api/v1/notifications/preferences",
                map("dndEnabled", false, "optionalTypes", map("REPORT_PUBLISHED", false)));
        assertThat(selected.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(selected).path("optionalTypes").path("REPORT_PUBLISHED").asBoolean()).isFalse();

        notificationService.notify(studentAId, NotificationService.TYPE_REPORT_PUBLISHED,
                "偏好-成绩发布", "已关闭成绩发布通知", null);
        notificationService.notify(studentAId, NotificationService.TYPE_SYSTEM,
                "偏好-系统通知", "系统通知强制保留", null);
        assertThat(notificationsOf(studentA).stream()
                .noneMatch(item -> "偏好-成绩发布".equals(item.path("title").asText()))).isTrue();
        assertThat(notificationsOf(studentA).stream()
                .anyMatch(item -> "偏好-系统通知".equals(item.path("title").asText()))).isTrue();

        MvcResult dnd = doPut(studentA, "/api/v1/notifications/preferences",
                map("dndEnabled", true, "optionalTypes", map("REPORT_PUBLISHED", true)));
        assertThat(dnd.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(dnd).path("dndEnabled").asBoolean()).isTrue();
        // 未提供时间且 DND 开启：按全天免打扰处理，dndActive 立即可见。
        assertThat(body(dnd).path("dndStartTime").isNull()).isTrue();
        assertThat(body(dnd).path("dndEndTime").isNull()).isTrue();
        assertThat(body(dnd).path("dndActive").asBoolean()).isTrue();
        notificationService.notify(studentAId, NotificationService.TYPE_REPORT_PUBLISHED,
                "偏好-DND成绩", "免打扰期间不生成", null);
        notificationService.notify(studentAId, NotificationService.TYPE_MAKEUP_CREATED,
                "偏好-DND补测", "免打扰期间不生成", null);
        notificationService.notify(studentAId, NotificationService.TYPE_SYSTEM,
                "偏好-DND系统", "免打扰不影响系统通知", null);
        assertThat(notificationsOf(studentA).stream()
                .noneMatch(item -> item.path("title").asText().startsWith("偏好-DND成绩")
                        || item.path("title").asText().startsWith("偏好-DND补测"))).isTrue();
        assertThat(notificationsOf(studentA).stream()
                .anyMatch(item -> "偏好-DND系统".equals(item.path("title").asText()))).isTrue();

        MvcResult invalid = doPut(studentA, "/api/v1/notifications/preferences",
                map("dndEnabled", false, "optionalTypes", map("SYSTEM", false)));
        assertThat(invalid.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(invalid).path("fieldErrors").toString()).contains("SYSTEM");

        MvcResult restored = doPut(studentA, "/api/v1/notifications/preferences",
                map("dndEnabled", false, "optionalTypes", map(
                        "REPORT_PUBLISHED", true, "EXEMPTION_REVIEWED", true, "MAKEUP_CREATED", true,
                        "SCORE_APPEAL_ACCEPTED", true, "SCORE_APPEAL_REJECTED", true,
                        "SCORE_APPEAL_CORRECTED", true)));
        assertThat(restored.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(restored).path("dndEnabled").asBoolean()).isFalse();
        assertThat(body(restored).path("dndActive").asBoolean()).isFalse();
    }

    @Test
    @Order(15)
    @DisplayName("n15 SSE 未读流：匿名 401；登录后可建立 text/event-stream 并收到初始未读数")
    void n15_sseUnreadStream() throws Exception {
        assertThat(mockMvc.perform(get("/api/v1/notifications/stream")).andReturn()
                .getResponse().getStatus()).isEqualTo(401);
        MvcResult result = mockMvc.perform(get("/api/v1/notifications/stream")
                        .session(studentA.session).accept(org.springframework.http.MediaType.TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted()).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        assertThat(result.getResponse().getContentType()).startsWith("text/event-stream");
        assertThat(result.getResponse().getContentAsString()).contains("event:unread");
        assertThat(result.getResponse().getContentAsString()).contains("unreadCount");
        result.getRequest().getAsyncContext().complete();
    }

    @Test
    @Order(16)
    @DisplayName("n16 渠道与 DND 时间窗：默认值、API/DB 持久化、渠道与时间窗决定可选通知投递，强制通知始终投递")
    void n16_channelsAndDndWindowPreferences() throws Exception {
        jdbcTemplate.update("DELETE FROM notification_preferences WHERE user_id = ?", studentBId);

        // 1) 无偏好行：时间 null、DND 未生效、仅站内渠道默认开启。
        MvcResult defaults = doGet(studentB, "/api/v1/notifications/preferences");
        assertThat(defaults.getResponse().getStatus()).isEqualTo(200);
        JsonNode defaultPref = body(defaults);
        assertThat(defaultPref.path("dndEnabled").asBoolean()).isFalse();
        assertThat(defaultPref.path("dndStartTime").isNull()).isTrue();
        assertThat(defaultPref.path("dndEndTime").isNull()).isTrue();
        assertThat(defaultPref.path("dndActive").asBoolean()).isFalse();
        JsonNode defaultChannels = defaultPref.path("channels");
        assertThat(defaultChannels.size()).isEqualTo(4);
        assertThat(defaultChannels.path("IN_APP").asBoolean()).isTrue();
        assertThat(defaultChannels.path("EMAIL").asBoolean()).isFalse();
        assertThat(defaultChannels.path("SMS").asBoolean()).isFalse();
        assertThat(defaultChannels.path("WECHAT").asBoolean()).isFalse();
        assertThat(defaultChannels.has("IN_APP")).isTrue();
        assertThat(defaultChannels.has("EMAIL")).isTrue();
        assertThat(defaultChannels.has("SMS")).isTrue();
        assertThat(defaultChannels.has("WECHAT")).isTrue();

        // 2) 更新时间窗与全部渠道：PUT 返回完整视图，GET 回读一致，DB 列真实持久化。
        MvcResult updated = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true, "dndStartTime", "22:00", "dndEndTime", "06:00",
                        "channels", map("IN_APP", true, "EMAIL", true, "SMS", true, "WECHAT", true)));
        assertThat(updated.getResponse().getStatus()).isEqualTo(200);
        JsonNode updatedBody = body(updated);
        assertThat(updatedBody.path("dndEnabled").asBoolean()).isTrue();
        assertThat(updatedBody.path("dndStartTime").asText()).isEqualTo("22:00");
        assertThat(updatedBody.path("dndEndTime").asText()).isEqualTo("06:00");
        assertThat(updatedBody.path("channels").path("IN_APP").asBoolean()).isTrue();
        assertThat(updatedBody.path("channels").path("EMAIL").asBoolean()).isTrue();
        assertThat(updatedBody.path("channels").path("SMS").asBoolean()).isTrue();
        assertThat(updatedBody.path("channels").path("WECHAT").asBoolean()).isTrue();
        MvcResult readBack = doGet(studentB, "/api/v1/notifications/preferences");
        assertThat(readBack.getResponse().getStatus()).isEqualTo(200);
        JsonNode readBackBody = body(readBack);
        assertThat(readBackBody.path("dndStartTime").asText()).isEqualTo("22:00");
        assertThat(readBackBody.path("dndEndTime").asText()).isEqualTo("06:00");
        assertThat(readBackBody.path("channels").path("EMAIL").asBoolean()).isTrue();
        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT TIME_FORMAT(dnd_start_time, '%H:%i') AS dnd_start, "
                        + "TIME_FORMAT(dnd_end_time, '%H:%i') AS dnd_end, "
                        + "channel_in_app + 0 AS channel_in_app, channel_email + 0 AS channel_email, "
                        + "channel_sms + 0 AS channel_sms, channel_wechat + 0 AS channel_wechat "
                        + "FROM notification_preferences WHERE user_id = ?", studentBId);
        assertThat(row.get("dnd_start")).isEqualTo("22:00");
        assertThat(row.get("dnd_end")).isEqualTo("06:00");
        assertThat(((Number) row.get("channel_in_app")).intValue()).isEqualTo(1);
        assertThat(((Number) row.get("channel_email")).intValue()).isEqualTo(1);
        assertThat(((Number) row.get("channel_sms")).intValue()).isEqualTo(1);
        assertThat(((Number) row.get("channel_wechat")).intValue()).isEqualTo(1);

        // 3) 当前时间位于时间窗内（相对当前时刻取窗，避免固定时刻导致波动）：可选通知被 DND 抑制。
        LocalTime now = LocalTime.now(SHANGHAI);
        MvcResult active = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true,
                        "dndStartTime", now.minusMinutes(30).format(DND_TIME),
                        "dndEndTime", now.plusMinutes(30).format(DND_TIME),
                        "channels", map("IN_APP", true)));
        assertThat(active.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(active).path("dndActive").asBoolean()).isTrue();
        notificationService.notify(studentBId, NotificationService.TYPE_REPORT_PUBLISHED,
                "渠道-DND内可选", "时间窗内可选通知不生成站内通知", null);
        notificationService.notify(studentBId, NotificationService.TYPE_SYSTEM,
                "渠道-DND内强制", "强制通知不受 DND 与渠道偏好影响", null);
        assertThat(countByTitle(studentBId, "渠道-DND内可选")).isZero();
        assertThat(countByTitle(studentBId, "渠道-DND内强制")).isEqualTo(1);

        // 4) 时间窗之外：可选通知恢复投递；外部渠道即使为 true 也不会替代站内投递。
        LocalTime later = LocalTime.now(SHANGHAI);
        MvcResult inactive = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true,
                        "dndStartTime", later.plusMinutes(30).format(DND_TIME),
                        "dndEndTime", later.plusMinutes(60).format(DND_TIME),
                        "channels", map("IN_APP", true)));
        assertThat(inactive.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(inactive).path("dndActive").asBoolean()).isFalse();
        notificationService.notify(studentBId, NotificationService.TYPE_REPORT_PUBLISHED,
                "渠道-DND外可选", "时间窗外可选通知正常生成站内通知", null);
        notificationService.notify(studentBId, NotificationService.TYPE_SCORE_APPEAL_SUBMITTED,
                "渠道-DND外强制", "强制通知始终站内投递", null);
        assertThat(countByTitle(studentBId, "渠道-DND外可选")).isEqualTo(1);
        assertThat(countByTitle(studentBId, "渠道-DND外强制")).isEqualTo(1);

        // 5) 关闭站内渠道但开启外部渠道：可选通知仍被抑制；强制通知不受影响。
        //    当前不存在邮件/短信/微信发送实现，这里只能验证外部渠道开关不会产生站内投递。
        MvcResult inAppOff = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", false, "dndStartTime", null, "dndEndTime", null,
                        "channels", map("IN_APP", false)));
        assertThat(inAppOff.getResponse().getStatus()).isEqualTo(200);
        JsonNode inAppOffBody = body(inAppOff);
        assertThat(inAppOffBody.path("dndActive").asBoolean()).isFalse();
        assertThat(inAppOffBody.path("channels").path("IN_APP").asBoolean()).isFalse();
        assertThat(inAppOffBody.path("channels").path("EMAIL").asBoolean()).isTrue();
        assertThat(inAppOffBody.path("channels").path("SMS").asBoolean()).isTrue();
        assertThat(inAppOffBody.path("channels").path("WECHAT").asBoolean()).isTrue();
        notificationService.notify(studentBId, NotificationService.TYPE_REPORT_PUBLISHED,
                "渠道-站内关闭可选", "关闭站内渠道后可选通知不生成", null);
        notificationService.notify(studentBId, NotificationService.TYPE_SYSTEM,
                "渠道-站内关闭强制", "关闭站内渠道不影响强制通知", null);
        assertThat(countByTitle(studentBId, "渠道-站内关闭可选")).isZero();
        assertThat(countByTitle(studentBId, "渠道-站内关闭强制")).isEqualTo(1);

        // 恢复默认渠道，避免影响后续用例。
        MvcResult restored = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", false, "dndStartTime", null, "dndEndTime", null,
                        "channels", map("IN_APP", true, "EMAIL", false, "SMS", false, "WECHAT", false)));
        assertThat(restored.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(restored).path("channels").path("IN_APP").asBoolean()).isTrue();
        assertThat(body(restored).path("channels").path("EMAIL").asBoolean()).isFalse();
    }

    @Test
    @Order(17)
    @DisplayName("n17 偏好校验与等时窗口：单时间字段/非法时间/未知与空值渠道 422 且不落库；等时 DND 视为全天")
    void n17_dndValidationAndPreserveSemantics() throws Exception {
        jdbcTemplate.update("DELETE FROM notification_preferences WHERE user_id = ?", studentBId);
        String noRowSql = "SELECT COUNT(*) FROM notification_preferences WHERE user_id = ?";

        // 只提供一个时间字段：422，并指出缺失的字段；不接受半套时间窗。
        MvcResult oneTime = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true, "dndStartTime", "22:00"));
        assertThat(oneTime.getResponse().getStatus()).isEqualTo(422);
        JsonNode oneTimeBody = body(oneTime);
        assertThat(oneTimeBody.path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(oneTimeBody.path("fieldErrors").toString()).contains("dndEndTime");

        MvcResult onlyEnd = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true, "dndEndTime", "06:00"));
        assertThat(onlyEnd.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(onlyEnd).path("fieldErrors").toString()).contains("dndStartTime");

        // 时间格式不合法。
        MvcResult invalidFormat = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true, "dndStartTime", "24:00", "dndEndTime", "06:00"));
        assertThat(invalidFormat.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(invalidFormat).path("fieldErrors").toString()).contains("dndStartTime");

        // 未知渠道键、渠道 null 值、类型 null 值均 422。
        MvcResult unknownChannel = doPut(studentB, "/api/v1/notifications/preferences",
                map("channels", map("PIGEON", true)));
        assertThat(unknownChannel.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(unknownChannel).path("fieldErrors").toString()).contains("PIGEON");

        MvcResult nullChannelValue = doPut(studentB, "/api/v1/notifications/preferences",
                map("channels", map("EMAIL", null)));
        assertThat(nullChannelValue.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(nullChannelValue).path("fieldErrors").toString()).contains("channels.EMAIL");

        MvcResult nullOptionalValue = doPut(studentB, "/api/v1/notifications/preferences",
                map("optionalTypes", map("REPORT_PUBLISHED", null)));
        assertThat(nullOptionalValue.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(nullOptionalValue).path("fieldErrors").toString())
                .contains("optionalTypes.REPORT_PUBLISHED");

        // 所有校验失败均不得写入偏好行。
        assertThat(jdbcTemplate.queryForObject(noRowSql, Integer.class, studentBId)).isZero();

        // 开始与结束相等：视为全天 DND，可选通知被抑制。
        MvcResult equal = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true, "dndStartTime", "08:00", "dndEndTime", "08:00",
                        "channels", map("IN_APP", true, "EMAIL", true, "SMS", true, "WECHAT", true)));
        assertThat(equal.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(equal).path("dndStartTime").asText()).isEqualTo("08:00");
        assertThat(body(equal).path("dndEndTime").asText()).isEqualTo("08:00");
        assertThat(body(equal).path("dndActive").asBoolean()).isTrue();
        notificationService.notify(studentBId, NotificationService.TYPE_REPORT_PUBLISHED,
                "时间窗-等时可选", "开始等于结束按全天处理", null);
        assertThat(countByTitle(studentBId, "时间窗-等时可选")).isZero();

        // 两个时间均为 null 且 DND 开启：全天 DND（同时 channels 为 null 时保留原值）。
        MvcResult allDay = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", true, "dndStartTime", null, "dndEndTime", null));
        assertThat(allDay.getResponse().getStatus()).isEqualTo(200);
        JsonNode allDayBody = body(allDay);
        assertThat(allDayBody.path("dndStartTime").isNull()).isTrue();
        assertThat(allDayBody.path("dndEndTime").isNull()).isTrue();
        assertThat(allDayBody.path("dndActive").asBoolean()).isTrue();
        assertThat(allDayBody.path("channels").path("EMAIL").asBoolean()).isTrue();
        notificationService.notify(studentBId, NotificationService.TYPE_REPORT_PUBLISHED,
                "时间窗-全天可选", "全天免打扰期间可选通知不生成", null);
        notificationService.notify(studentBId, NotificationService.TYPE_SCORE_APPEAL_SUBMITTED,
                "时间窗-全天强制", "全天免打扰不影响强制通知", null);
        assertThat(countByTitle(studentBId, "时间窗-全天可选")).isZero();
        assertThat(countByTitle(studentBId, "时间窗-全天强制")).isEqualTo(1);

        // dndEnabled 为 null 保留当前 true；类型/渠道 map 为 null 均保留当前值。
        MvcResult preserved = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", null, "optionalTypes", map("REPORT_PUBLISHED", true)));
        assertThat(preserved.getResponse().getStatus()).isEqualTo(200);
        JsonNode preservedBody = body(preserved);
        assertThat(preservedBody.path("dndEnabled").asBoolean()).isTrue();
        assertThat(preservedBody.path("dndActive").asBoolean()).isTrue();
        assertThat(preservedBody.path("channels").path("EMAIL").asBoolean()).isTrue();

        // 关闭 DND，时间保持清空，dndActive 立即变为 false。
        MvcResult disabled = doPut(studentB, "/api/v1/notifications/preferences",
                map("dndEnabled", false));
        assertThat(disabled.getResponse().getStatus()).isEqualTo(200);
        JsonNode disabledBody = body(disabled);
        assertThat(disabledBody.path("dndEnabled").asBoolean()).isFalse();
        assertThat(disabledBody.path("dndStartTime").isNull()).isTrue();
        assertThat(disabledBody.path("dndEndTime").isNull()).isTrue();
        assertThat(disabledBody.path("dndActive").asBoolean()).isFalse();
        assertThat(disabledBody.path("channels").path("EMAIL").asBoolean()).isTrue();
    }
}
