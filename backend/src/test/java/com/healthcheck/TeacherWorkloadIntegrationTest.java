package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.dto.BatchStats;
import com.healthcheck.service.BatchService;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * FR-08 管理员体测组织进度与教师工作量只读聚合集成测试。
 * 使用独立测试库，Flyway clean + migrate 后构造虚构班级、批次、测试与免测夹具。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class TeacherWorkloadIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String DEMO_PASSWORD_HASH =
            "$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y";
    private static final String ENDPOINT = "/api/v1/analytics/admin/teacher-workload";
    private static final String TERM_A = "2026-2027 学年第一学期";
    private static final String TERM_B = "2025-2026 学年第二学期";
    private static final String TERM_EMPTY = "2023-2024 学年第二学期";
    private static final String TERM_UNKNOWN = "2099-2100 学年第一学期";
    private static final String CLASS_1 = "2024级 社会体育指导与管理 1 班";
    private static final String CLASS_2 = "2024级 运动训练 2 班";
    private static final String CLASS_3 = "2023级 康复治疗 1 班";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private BatchService batchService;

    private record Session(MockHttpSession session, String csrf) {
    }

    private Session admin;
    private Session teacher1;
    private Session studentA;

    @BeforeAll
    void setUp() throws Exception {
        flyway.clean();
        flyway.migrate();

        // 教师账号：teacher1 为默认演示教师；停用教师与负责全免测批次的教师为本测试新增。
        jdbcTemplate.update("INSERT INTO users(id, login, password_hash, display_name, role, enabled) " +
                "VALUES (100, 'teacher_disabled', ?, '停用教师', 'TEACHER', 0)", DEMO_PASSWORD_HASH);
        jdbcTemplate.update("INSERT INTO users(id, login, password_hash, display_name, role, enabled) " +
                "VALUES (101, 'teacher3', ?, '赵老师（组织）', 'TEACHER', 1)", DEMO_PASSWORD_HASH);
        insertStudent(7, "student_g", "测试学生庚");
        insertStudent(8, "student_h", "测试学生辛");
        insertStudent(9, "student_i", "测试学生壬");
        insertStudent(20, "student_t", "测试学生癸");

        jdbcTemplate.update("INSERT INTO classes(id, name, academic_year, major, group_code) " +
                "VALUES (2, ?, '2024-2025', '运动训练', 'DEMO')", CLASS_2);
        jdbcTemplate.update("INSERT INTO classes(id, name, academic_year, major, group_code) " +
                "VALUES (3, ?, '2023-2024', '康复治疗', 'DEMO')", CLASS_3);

        // 班级 1 已有 teacher1；班级 2 同时授权 teacher1 与停用教师；班级 3 授权 teacher3。
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (2, 2, 'TEACHER')");
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (2, 100, 'TEACHER')");
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (3, 101, 'TEACHER')");
        for (long studentId : List.of(7L, 8L, 9L)) {
            jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (2, ?, 'STUDENT')", studentId);
        }
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (3, 20, 'STUDENT')");

        // 批次 1 为默认批次（TERM_A，teacher1）；新增教师批次、管理员批次与全免测批次。
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by) " +
                "VALUES (102, 2, '教师一 2025 批次', ?, 1, 'DEMO', 'OPEN', 2)", TERM_B);
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by) " +
                "VALUES (103, 2, '管理员创建的 2026 批次', ?, 1, 'DEMO', 'OPEN', 1)", TERM_A);
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by) " +
                "VALUES (104, 3, '全免测 2023 批次', ?, 1, 'DEMO', 'OPEN', 101)", TERM_EMPTY);

        // 批次 1：1 人已发布、1 人批准免测、1 人未测。
        insertPublishedTest(1, 4);
        jdbcTemplate.update("INSERT INTO exemptions(batch_id, student_id, reason, status, applied_by, reviewed_by, reviewed_at) " +
                "VALUES (1, 5, '测试免测', 'APPROVED', 5, 2, NOW(3))");

        // 批次 102：1 人已发布、1 人批准免测、1 人待审免测。
        insertPublishedTest(102, 7);
        jdbcTemplate.update("INSERT INTO exemptions(batch_id, student_id, reason, status, applied_by, reviewed_by, reviewed_at) " +
                "VALUES (102, 8, '测试免测', 'APPROVED', 8, 2, NOW(3))");
        jdbcTemplate.update("INSERT INTO exemptions(batch_id, student_id, reason, status, applied_by) " +
                "VALUES (102, 9, '测试免测', 'PENDING', 9)");

        // 批次 103：管理员创建，同一名学生已在批次 102 出现，用于验证按批次累计但归属管理员。
        insertPublishedTest(103, 7);

        // 批次 104：唯一学生批准免测，应测为 0、完成率为 null。
        jdbcTemplate.update("INSERT INTO exemptions(batch_id, student_id, reason, status, applied_by, reviewed_by, reviewed_at) " +
                "VALUES (104, 20, '测试免测', 'APPROVED', 20, 101, NOW(3))");

        admin = login("admin");
        teacher1 = login("teacher1");
        studentA = login("student_a");
    }

    @Test
    @DisplayName("管理员全部学期：汇总、教师归属、排序、授权班级、停用教师与说明")
    void adminAllTermsSummaryAndTeachers() throws Exception {
        JsonNode root = workload(admin, null);

        assertThat(root.get("selectedTerm").isNull()).isTrue();
        assertThat(strings(root.path("availableTerms"))).containsExactly(TERM_EMPTY, TERM_A, TERM_B);

        JsonNode summary = root.path("summary");
        assertThat(summary.path("teacherCount").asInt()).isEqualTo(4);
        assertThat(summary.path("batchCount").asInt()).isEqualTo(4);
        assertThat(summary.path("classCount").asInt()).isEqualTo(3);
        assertThat(summary.path("expectedCount").asInt()).isEqualTo(7);
        assertThat(summary.path("testedCount").asInt()).isEqualTo(3);
        assertThat(summary.path("exemptCount").asInt()).isEqualTo(3);
        assertThat(summary.path("pendingExemptionCount").asInt()).isEqualTo(1);
        assertThat(summary.path("pendingMakeupCount").asInt()).isEqualTo(4);
        assertRate(summary.path("completionRate"), "0.4286", 3, 7);

        assertThat(teacherLogins(root)).containsExactly("teacher1", "teacher3", "teacher2", "teacher_disabled");

        JsonNode teacher1Row = teacher(root, "teacher1");
        assertThat(teacher1Row.path("teacherId").asLong()).isEqualTo(2L);
        assertThat(teacher1Row.path("displayName").asText()).isEqualTo("王老师");
        assertThat(teacher1Row.path("enabled").asBoolean()).isTrue();
        assertThat(teacher1Row.path("authorizedClassCount").asInt()).isEqualTo(2);
        assertThat(strings(teacher1Row.path("authorizedClassNames"))).containsExactly(CLASS_1, CLASS_2);
        assertThat(teacher1Row.path("batchCount").asInt()).isEqualTo(2);
        assertThat(teacher1Row.path("batchClassCount").asInt()).isEqualTo(2);
        assertThat(teacher1Row.path("expectedCount").asInt()).isEqualTo(4);
        assertThat(teacher1Row.path("testedCount").asInt()).isEqualTo(2);
        assertThat(teacher1Row.path("exemptCount").asInt()).isEqualTo(2);
        assertThat(teacher1Row.path("pendingExemptionCount").asInt()).isEqualTo(1);
        assertThat(teacher1Row.path("pendingMakeupCount").asInt()).isEqualTo(2);
        assertRate(teacher1Row.path("completionRate"), "0.5000", 2, 4);

        JsonNode teacher3Row = teacher(root, "teacher3");
        assertThat(teacher3Row.path("authorizedClassCount").asInt()).isEqualTo(1);
        assertThat(strings(teacher3Row.path("authorizedClassNames"))).containsExactly(CLASS_3);
        assertThat(teacher3Row.path("batchCount").asInt()).isEqualTo(1);
        assertThat(teacher3Row.path("batchClassCount").asInt()).isEqualTo(1);
        assertThat(teacher3Row.path("expectedCount").asInt()).isZero();
        assertThat(teacher3Row.path("testedCount").asInt()).isZero();
        assertThat(teacher3Row.path("exemptCount").asInt()).isEqualTo(1);
        assertThat(teacher3Row.path("pendingExemptionCount").asInt()).isZero();
        assertThat(teacher3Row.path("pendingMakeupCount").asInt()).isZero();
        assertThat(teacher3Row.path("completionRate").isNull()).isTrue();

        JsonNode teacher2Row = teacher(root, "teacher2");
        assertThat(teacher2Row.path("authorizedClassCount").asInt()).isZero();
        assertThat(strings(teacher2Row.path("authorizedClassNames"))).isEmpty();
        assertThat(teacher2Row.path("batchCount").asInt()).isZero();
        assertThat(teacher2Row.path("completionRate").isNull()).isTrue();

        JsonNode disabledRow = teacher(root, "teacher_disabled");
        assertThat(disabledRow.path("enabled").asBoolean()).isFalse();
        assertThat(disabledRow.path("authorizedClassCount").asInt()).isEqualTo(1);
        assertThat(strings(disabledRow.path("authorizedClassNames"))).containsExactly(CLASS_2);
        assertThat(disabledRow.path("batchCount").asInt()).isZero();

        assertThat(strings(root.path("notes")))
                .anyMatch(note -> note.contains("按批次累计"))
                .anyMatch(note -> note.contains("按批次创建人归属"))
                .anyMatch(note -> note.contains("不展示学生个人明细"))
                .anyMatch(note -> note.contains("绩效考核"));
    }

    @Test
    @DisplayName("指定学期过滤、管理员创建批次不归教师但计入汇总，授权班级不随学期变化")
    void selectedTermFiltersBatchesAndExcludesAdminBatchFromTeachers() throws Exception {
        JsonNode root = workload(admin, TERM_A);

        assertThat(root.path("selectedTerm").asText()).isEqualTo(TERM_A);
        assertThat(strings(root.path("availableTerms"))).containsExactly(TERM_EMPTY, TERM_A, TERM_B);

        JsonNode summary = root.path("summary");
        assertThat(summary.path("teacherCount").asInt()).isEqualTo(4);
        assertThat(summary.path("batchCount").asInt()).isEqualTo(2);
        assertThat(summary.path("classCount").asInt()).isEqualTo(2);
        assertThat(summary.path("expectedCount").asInt()).isEqualTo(5);
        assertThat(summary.path("testedCount").asInt()).isEqualTo(2);
        assertThat(summary.path("exemptCount").asInt()).isEqualTo(1);
        assertThat(summary.path("pendingExemptionCount").asInt()).isZero();
        assertThat(summary.path("pendingMakeupCount").asInt()).isEqualTo(3);
        assertRate(summary.path("completionRate"), "0.4000", 2, 5);

        assertThat(teacherLogins(root)).containsExactly("teacher1", "teacher2", "teacher_disabled", "teacher3");
        JsonNode teacher1Row = teacher(root, "teacher1");
        assertThat(teacher1Row.path("authorizedClassCount").asInt()).isEqualTo(2);
        assertThat(teacher1Row.path("batchCount").asInt()).isEqualTo(1);
        assertThat(teacher1Row.path("batchClassCount").asInt()).isEqualTo(1);
        assertThat(teacher1Row.path("expectedCount").asInt()).isEqualTo(2);
        assertThat(teacher1Row.path("testedCount").asInt()).isEqualTo(1);
        assertThat(teacher1Row.path("pendingMakeupCount").asInt()).isEqualTo(1);
        assertRate(teacher1Row.path("completionRate"), "0.5000", 1, 2);
        assertThat(teacher(root, "teacher3").path("batchCount").asInt()).isZero();
    }

    @Test
    @DisplayName("term 先去空白；空白视为全部学期；未知学期返回 200 空结果与提示")
    void blankTrimmedAndUnknownTerms() throws Exception {
        JsonNode all = workload(admin, null);
        JsonNode blank = workload(admin, "   ");
        assertThat(blank.path("selectedTerm").isNull()).isTrue();
        assertThat(blank.path("summary")).isEqualTo(all.path("summary"));
        assertThat(teacherLogins(blank)).isEqualTo(teacherLogins(all));

        JsonNode trimmed = workload(admin, "  " + TERM_B + "  ");
        assertThat(trimmed.path("selectedTerm").asText()).isEqualTo(TERM_B);
        assertThat(trimmed.path("summary").path("batchCount").asInt()).isEqualTo(1);
        assertThat(trimmed.path("summary").path("expectedCount").asInt()).isEqualTo(2);
        assertThat(trimmed.path("summary").path("testedCount").asInt()).isEqualTo(1);
        assertThat(trimmed.path("summary").path("pendingExemptionCount").asInt()).isEqualTo(1);
        assertRate(trimmed.path("summary").path("completionRate"), "0.5000", 1, 2);

        JsonNode unknown = workload(admin, TERM_UNKNOWN);
        assertThat(unknown.path("selectedTerm").asText()).isEqualTo(TERM_UNKNOWN);
        assertThat(strings(unknown.path("availableTerms"))).containsExactly(TERM_EMPTY, TERM_A, TERM_B);
        JsonNode summary = unknown.path("summary");
        for (String field : List.of("teacherCount", "batchCount", "classCount", "expectedCount",
                "testedCount", "exemptCount", "pendingExemptionCount", "pendingMakeupCount")) {
            assertThat(summary.path(field).asInt()).as("unknown term summary " + field).isZero();
        }
        assertThat(summary.path("completionRate").isNull()).isTrue();
        assertThat(unknown.path("teachers").isArray()).isTrue();
        assertThat(unknown.path("teachers")).isEmpty();
        assertThat(strings(unknown.path("notes"))).contains("所选学期暂无体测批次");
    }

    @Test
    @DisplayName("应测为 0 的批次与教师完成率为 null，不使用 0% 代替无数据")
    void zeroExpectedGivesNullCompletionRate() throws Exception {
        JsonNode root = workload(admin, TERM_EMPTY);

        JsonNode summary = root.path("summary");
        assertThat(summary.path("teacherCount").asInt()).isEqualTo(4);
        assertThat(summary.path("batchCount").asInt()).isEqualTo(1);
        assertThat(summary.path("classCount").asInt()).isEqualTo(1);
        assertThat(summary.path("expectedCount").asInt()).isZero();
        assertThat(summary.path("testedCount").asInt()).isZero();
        assertThat(summary.path("exemptCount").asInt()).isEqualTo(1);
        assertThat(summary.path("pendingMakeupCount").asInt()).isZero();
        assertThat(summary.path("completionRate").isNull()).isTrue();

        assertThat(teacherLogins(root)).containsExactly("teacher3", "teacher1", "teacher2", "teacher_disabled");
        JsonNode teacher3Row = teacher(root, "teacher3");
        assertThat(teacher3Row.path("batchCount").asInt()).isEqualTo(1);
        assertThat(teacher3Row.path("expectedCount").asInt()).isZero();
        assertThat(teacher3Row.path("completionRate").isNull()).isTrue();
    }

    @Test
    @DisplayName("汇总与教师人数严格对齐 BatchService.stats，按批次累计")
    void countsMatchBatchServiceStats() throws Exception {
        JsonNode root = workload(admin, null);
        BatchStats all = sum(batchService.stats(1L), batchService.stats(102L),
                batchService.stats(103L), batchService.stats(104L));
        JsonNode summary = root.path("summary");
        assertThat(summary.path("expectedCount").asInt()).isEqualTo(all.expectedCount());
        assertThat(summary.path("testedCount").asInt()).isEqualTo(all.testedCount());
        assertThat(summary.path("exemptCount").asInt()).isEqualTo(all.exemptCount());
        assertThat(summary.path("pendingExemptionCount").asInt()).isEqualTo(all.pendingExemptionCount());
        assertThat(summary.path("pendingMakeupCount").asInt()).isEqualTo(all.pendingMakeupCount());

        BatchStats teacher1Stats = sum(batchService.stats(1L), batchService.stats(102L));
        JsonNode teacher1Row = teacher(root, "teacher1");
        assertThat(teacher1Row.path("expectedCount").asInt()).isEqualTo(teacher1Stats.expectedCount());
        assertThat(teacher1Row.path("testedCount").asInt()).isEqualTo(teacher1Stats.testedCount());
        assertThat(teacher1Row.path("exemptCount").asInt()).isEqualTo(teacher1Stats.exemptCount());
        assertThat(teacher1Row.path("pendingExemptionCount").asInt())
                .isEqualTo(teacher1Stats.pendingExemptionCount());
        assertThat(teacher1Row.path("pendingMakeupCount").asInt())
                .isEqualTo(teacher1Stats.pendingMakeupCount());

        BatchStats adminBatchStats = batchService.stats(103L);
        BatchStats teacher3Stats = batchService.stats(104L);
        // 管理员批次 103 不属于 teacher1，但计入全校汇总；teacher3 的全免测批次同样只计汇总。
        assertThat(summary.path("batchCount").asInt()).isEqualTo(4);
        assertThat(teacher1Row.path("batchCount").asInt()).isEqualTo(2);
        assertThat(summary.path("expectedCount").asInt())
                .isEqualTo(teacher1Stats.expectedCount() + adminBatchStats.expectedCount() + teacher3Stats.expectedCount());
    }

    @Test
    @DisplayName("未登录 401，教师与学生 403")
    void endpointRequiresAdmin() throws Exception {
        mockMvc.perform(get(ENDPOINT))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get(ENDPOINT).session(teacher1.session()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get(ENDPOINT).session(studentA.session()))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("响应仅含聚合计数与教师账号信息，不包含学生姓名/学号/成绩明细")
    void responseDoesNotLeakStudentDetails() throws Exception {
        MvcResult result = mockMvc.perform(get(ENDPOINT).session(admin.session()))
                .andExpect(status().isOk())
                .andReturn();
        String raw = result.getResponse().getContentAsString(StandardCharsets.UTF_8);
        for (String sensitive : List.of("student_a", "student_b", "student_c", "student_g", "student_h",
                "student_i", "student_t", "学生甲", "学生乙", "学生丙", "测试学生庚", "测试学生辛", "测试学生壬",
                "测试学生癸", "studentName", "studentLogin", "testId", "results")) {
            assertThat(raw).doesNotContain(sensitive);
        }
    }

    // ------------------------------------------------------------------
    // 夹具与辅助
    // ------------------------------------------------------------------

    private void insertStudent(long id, String login, String displayName) {
        jdbcTemplate.update("INSERT INTO users(id, login, password_hash, display_name, sex, grade, role, enabled) " +
                        "VALUES (?, ?, ?, ?, 'MALE', 'UG1', 'STUDENT', 1)",
                id, login, DEMO_PASSWORD_HASH, displayName);
    }

    private void insertPublishedTest(long batchId, long studentId) {
        jdbcTemplate.update("INSERT INTO tests(batch_id, student_id, revision, group_code, rule_set_id, status, " +
                        "attempt_type, total, grade, is_current, lock_version, created_by, published_by, published_at) " +
                        "VALUES (?, ?, 1, 'DEMO', 1, 'PUBLISHED', 'REGULAR', 80.0, NULL, 1, 0, 2, 2, NOW(3))",
                batchId, studentId);
    }

    private BatchStats sum(BatchStats... stats) {
        int totalStudents = 0;
        int exemptCount = 0;
        int pendingExemptionCount = 0;
        int expectedCount = 0;
        int testedCount = 0;
        int pendingMakeupCount = 0;
        int draftCount = 0;
        int scoredCount = 0;
        int reviewedCount = 0;
        int notStartedCount = 0;
        int archivedCount = 0;
        for (BatchStats stat : stats) {
            totalStudents += stat.totalStudents();
            exemptCount += stat.exemptCount();
            pendingExemptionCount += stat.pendingExemptionCount();
            expectedCount += stat.expectedCount();
            testedCount += stat.testedCount();
            pendingMakeupCount += stat.pendingMakeupCount();
            draftCount += stat.draftCount();
            scoredCount += stat.scoredCount();
            reviewedCount += stat.reviewedCount();
            notStartedCount += stat.notStartedCount();
            archivedCount += stat.archivedCount();
        }
        return new BatchStats(totalStudents, exemptCount, pendingExemptionCount, expectedCount, testedCount,
                pendingMakeupCount, draftCount, scoredCount, reviewedCount, notStartedCount, archivedCount);
    }

    private JsonNode workload(Session session, String term) throws Exception {
        var request = get(ENDPOINT).session(session.session());
        if (term != null) {
            request.param("term", term);
        }
        MvcResult result = mockMvc.perform(request).andExpect(status().isOk()).andReturn();
        return body(result);
    }

    private JsonNode teacher(JsonNode root, String login) {
        for (JsonNode row : root.path("teachers")) {
            if (login.equals(row.path("login").asText())) {
                return row;
            }
        }
        throw new AssertionError("响应未包含教师：" + login);
    }

    private List<String> teacherLogins(JsonNode root) {
        List<String> logins = new ArrayList<>();
        root.path("teachers").forEach(row -> logins.add(row.path("login").asText()));
        return logins;
    }

    private List<String> strings(JsonNode array) {
        List<String> values = new ArrayList<>();
        array.forEach(node -> values.add(node.asText()));
        return values;
    }

    private void assertRate(JsonNode rate, String value, int numerator, int denominator) {
        assertThat(rate.isObject()).isTrue();
        assertThat(rate.path("value").decimalValue()).isEqualByComparingTo(value);
        assertThat(rate.path("numerator").asInt()).isEqualTo(numerator);
        assertThat(rate.path("denominator").asInt()).isEqualTo(denominator);
    }

    private Session login(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session)
                .header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("login", login, "password", "Demo@1234")))).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s", login).isEqualTo(200);
        MockHttpSession authenticated = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(authenticated, fetchCsrf(authenticated));
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session))
                .andExpect(status().isOk()).andReturn();
        return body(result).path("token").asText();
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }
}
