package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * A13～A16 的系统侧自动化验证：统一分母、等级开关、小样本抑制、权限边界、管理员聚合与模型质量。
 * 使用独立测试库 health_check_test，通过 Flyway clean + migrate 重建后用合成夹具填充，
 * 不触碰开发库。夹具中的学生、成绩与批次全部为虚构数据。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AnalyticsIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String DEMO_PASSWORD_HASH =
            "$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y";
    private static final String SMALL_TERM = "2025-2026 学年第二学期";
    private static final String REPORT_MARKER = "PRIVATE_REPORT_CONTENT_MARKER";
    private static final String CONFLICT_MARKER = "PRIVATE_CONFLICT_MARKER";
    private static final String REVIEW_MARKER = "PRIVATE_REVIEW_COMMENT_MARKER";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbcTemplate;

    private Session admin;
    private Session teacher1;
    private Session studentA;
    private Session studentG;

    private long demoTestsIdForA;
    private long gbTestIdForG;
    private long smallRuleSetId;
    private long smallBatchId;

    private record Session(MockHttpSession session, String csrf) {
    }

    @BeforeAll
    void resetDatabaseAndFixtures() throws Exception {
        flyway.clean();
        flyway.migrate();

        long gbRuleSetId = jdbcTemplate.queryForObject(
                "SELECT id FROM rule_sets WHERE code = 'GB_2014' AND version = 1", Long.class);

        // 国标班：6 名学生，其中 1 名免测、1 名未设置性别/年级；班级不授权给 teacher1，用于验证 403。
        jdbcTemplate.update("INSERT INTO classes(id, name, academic_year, major, group_code) VALUES (2, ?, ?, ?, ?)",
                "2024级 国标演示 2 班", "2024-2025", "体育教育", "UG1_M");
        insertStudent(7, "student_g", "国标学生庚", "MALE", "UG1");
        insertStudent(8, "student_h", "国标学生辛", "MALE", "UG1");
        insertStudent(9, "student_i", "国标学生壬", "FEMALE", "UG1");
        insertStudent(10, "student_j", "国标学生癸", "MALE", "UG1");
        insertStudent(11, "student_k", "国标学生子", null, null);
        insertStudent(12, "student_l", "国标学生丑", "MALE", "UG1");

        // 演示班补充 2 名学生，使班内达到 5 名学生；其中 1 名用于小样本批次的免测。
        insertStudent(13, "student_m", "演示学生寅", "MALE", null);
        insertStudent(14, "student_n", "演示学生卯", "FEMALE", null);
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (1, 13, 'STUDENT')");
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (1, 14, 'STUDENT')");
        for (long studentId : List.of(7L, 8L, 9L, 10L, 11L, 12L)) {
            jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (2, ?, 'STUDENT')", studentId);
        }

        // 国标批次（班级 2）；演示小样本批次的创建时间放在 2020 年，避免成为演示班的“最新批次”。
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by) " +
                        "VALUES (2, 2, ?, ?, ?, 'FORMAL', 'OPEN', 1)",
                "2026 年秋季国标演示", "2026-2027 学年第一学期", gbRuleSetId);
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by, created_at) " +
                        "VALUES (3, 1, ?, ?, 1, 'DEMO', 'OPEN', 2, '2020-01-01 00:00:00')",
                "小样本演示批次", "2026-2027 学年第一学期");

        // 演示班正常批次：5 名有效发布样本，DEMO 规则没有等级配置。
        insertTest(1, 4, "DEMO", 1L, "86.0", null);
        insertTest(1, 5, "DEMO", 1L, "84.0", null);
        insertTest(1, 6, "DEMO", 1L, "80.0", null);
        insertTest(1, 13, "DEMO", 1L, "75.0", null);
        insertTest(1, 14, "DEMO", 1L, "70.0", null);
        for (int studentId : List.of(4, 5, 6, 13, 14)) {
            long testId = latestTestId(1, studentId);
            insertResult(testId, "run50", "8.50", "s", "80.00", "32.0000");
            insertResult(testId, "jump", "205.00", "cm", "90.00", "54.0000");
        }
        demoTestsIdForA = latestTestId(1, 4);

        // 国标批次：6 名在册学生，1 名批准免测，5 名有效样本；总分分别对应优秀/良好/及格/及格/不及格。
        insertTest(2, 7, "UG1_M", gbRuleSetId, "95.0", "优秀");
        insertTest(2, 8, "UG1_M", gbRuleSetId, "85.0", "良好");
        insertTest(2, 9, "UG1_M", gbRuleSetId, "75.0", "及格");
        insertTest(2, 10, "UG1_M", gbRuleSetId, "65.0", "及格");
        insertTest(2, 11, "UG1_M", gbRuleSetId, "58.0", "不及格");
        gbTestIdForG = latestTestId(2, 7);
        for (int studentId : List.of(7, 8, 9, 10, 11)) {
            long testId = latestTestId(2, studentId);
            insertResult(testId, "run50", "7.00", "s", "90.00", "18.0000");
            insertResult(testId, "jump", "205.00", "cm", "90.00", "9.0000");
        }
        insertExemption(2, 12);

        // 小样本批次：4 名有效样本 + 1 名批准免测，应被抑制。
        insertTest(3, 4, "DEMO", 1L, "80.0", null);
        insertTest(3, 5, "DEMO", 1L, "80.0", null);
        insertTest(3, 6, "DEMO", 1L, "80.0", null);
        insertTest(3, 13, "DEMO", 1L, "80.0", null);
        insertExemption(3, 14);

        // 批次 4（演示班，创建时间放在 2019 年，避免成为演示班最新批次）：
        // 5 名有效样本总分均 80.0；jump 仅 4 人有有效得分，另 1 人缺测（不补 0）；
        // 另插入归档/已复核/已评分/非当前发布/草稿记录，验证统计只认 current published。
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by, created_at) " +
                        "VALUES (4, 1, ?, ?, 1, 'DEMO', 'OPEN', 2, '2019-01-01 00:00:00')",
                "旧版缺测对照批次", "2026-2027 学年第一学期");
        for (int studentId : List.of(4, 5, 6, 13, 14)) {
            insertTest(4, studentId, "DEMO", 1L, "80.0", null);
        }
        for (int studentId : List.of(4, 5, 6, 13)) {
            long testId = latestTestId(4, studentId);
            insertResult(testId, "run50", "8.50", "s", "80.00", "32.0000");
            insertResult(testId, "jump", "205.00", "cm", "90.00", "54.0000");
        }
        insertResult(latestTestId(4, 14), "run50", "8.50", "s", "80.00", "32.0000");
        for (int studentId : List.of(4, 5, 6, 13)) {
            String status = switch (studentId) {
                case 4 -> "ARCHIVED";
                case 5 -> "REVIEWED";
                case 6 -> "SCORED";
                default -> "PUBLISHED"; // 非当前发布版（is_current = 0）
            };
            long staleTestId = insertNonCurrentTest(4, studentId, 2, status, 1L, "DEMO", "100.0", null);
            insertResult(staleTestId, "run50", "7.00", "s", "100.00", "40.0000");
            insertResult(staleTestId, "jump", "250.00", "cm", "100.00", "60.0000");
        }
        insertNonCurrentTest(4, 14, 2, "DRAFT", 1L, "DEMO", null, null);

        // 批次 5（国标班，创建时间放在 2019 年，避免成为国标班最新批次）：
        // 5 名有效样本总分覆盖 0/60/90/100/120 边界；1 名学生待审核免测（PENDING），计入应测与待补测。
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by, created_at) " +
                        "VALUES (5, 2, ?, ?, ?, 'FORMAL', 'OPEN', 2, '2019-01-02 00:00:00')",
                "旧版待补测对照批次", "2026-2027 学年第一学期", gbRuleSetId);
        String[] boundaryTotals = {"120.0", "100.0", "90.0", "60.0", "0.0"};
        String[] boundaryGrades = {"优秀", "优秀", "优秀", "及格", "不及格"};
        String[] run50Points = {"80.00", "80.00", "80.00", "50.00", "80.00"};
        for (int i = 0; i < boundaryTotals.length; i++) {
            int studentId = 7 + i;
            insertTest(5, studentId, "UG1_M", gbRuleSetId, boundaryTotals[i], boundaryGrades[i]);
            long testId = latestTestId(5, studentId);
            insertResult(testId, "run50", "8.50", "s", run50Points[i], "0.0000");
            insertResult(testId, "jump", "205.00", "cm", "90.00", "9.0000");
        }
        insertExemption(5, 12, "PENDING");

        // 批次 6（演示班，无任何已发布成绩）：用于验证 n=0 的空态与小样本抑制口径。
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by, created_at) " +
                        "VALUES (6, 1, ?, ?, 1, 'DEMO', 'OPEN', 2, '2019-01-03 00:00:00')",
                "空样本对照批次", "2026-2027 学年第一学期");

        // 小样本审计规则版本（独立于 DEMO_2024 / GB_2014，避免影响既有 A16 断言）与班级 3（4 名有效样本）：
        // 用于管理员整体 suppressed=true 审计、规则版本覆盖；班级 4 无任何批次，用于“无规则版本覆盖某些班级”场景。
        jdbcTemplate.update("INSERT INTO rule_sets(code, name, version, source, scope, rounding_mode, status, is_demo, " +
                "formal_config, notes, created_by, published_by, published_at) " +
                "VALUES ('AUDIT_SMALL', '小样本审计规则（合成）', 1, '合成夹具', 'A16 审计测试', 'SUM_HALF_UP_1', " +
                "'ENABLED', 1, NULL, '仅用于小样本审计与 A16 测试', 1, 1, NOW(3))");
        smallRuleSetId = jdbcTemplate.queryForObject(
                "SELECT id FROM rule_sets WHERE code = 'AUDIT_SMALL' AND version = 1", Long.class);
        insertRule(smallRuleSetId, "run50", "s", "0.00", "8.00", "90.00", "0.4000");
        insertRule(smallRuleSetId, "run50", "s", "8.00", "9.00", "80.00", "0.4000");
        insertRule(smallRuleSetId, "run50", "s", "9.00", null, "70.00", "0.4000");
        insertRule(smallRuleSetId, "jump", "cm", "0.00", "180.00", "70.00", "0.6000");
        insertRule(smallRuleSetId, "jump", "cm", "180.00", "200.00", "80.00", "0.6000");
        insertRule(smallRuleSetId, "jump", "cm", "200.00", null, "90.00", "0.6000");
        jdbcTemplate.update("INSERT INTO classes(id, name, academic_year, major, group_code) VALUES (3, ?, ?, ?, 'DEMO')",
                "2023级 小样本审计班", "2023-2024", "计算机科学与技术");
        insertStudent(15, "student_o", "审计学生一", "MALE", "UG2");
        insertStudent(16, "student_p", "审计学生二", "FEMALE", "UG2");
        insertStudent(17, "student_q", "审计学生三", "MALE", "UG3");
        insertStudent(18, "student_r", "审计学生四", "FEMALE", "UG3");
        for (long studentId : List.of(15L, 16L, 17L, 18L)) {
            jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (3, ?, 'STUDENT')", studentId);
        }
        jdbcTemplate.update("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by) " +
                        "VALUES (7, 3, ?, ?, ?, 'DEMO', 'OPEN', 1)",
                "小样本审计批次", SMALL_TERM, smallRuleSetId);
        smallBatchId = 7;
        String[] smallTotals = {"82.0", "88.0", "91.0", "76.0"};
        for (int i = 0; i < smallTotals.length; i++) {
            int studentId = 15 + i;
            insertTest(7, studentId, "DEMO", smallRuleSetId, smallTotals[i], null);
            long testId = latestTestId(7, studentId);
            insertResult(testId, "run50", "8.50", "s", "80.00", "32.0000");
            insertResult(testId, "jump", "205.00", "cm", "90.00", "54.0000");
        }
        jdbcTemplate.update("INSERT INTO classes(id, name, academic_year, major, group_code) VALUES (4, ?, ?, ?, 'DEMO')",
                "2023级 无批次班级", "2023-2024", "计算机科学与技术");
        insertStudent(19, "student_s", "无批次学生一", "MALE", "UG3");
        insertStudent(20, "student_t", "无批次学生二", "FEMALE", "UG3");
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (4, 19, 'STUDENT')");
        jdbcTemplate.update("INSERT INTO members(class_id, user_id, role_in_class) VALUES (4, 20, 'STUDENT')");

        // 模型质量夹具：报告 2 COMPLETED / 1 FALLBACK / 1 PENDING / 1 SUPERSEDED；
        // AI 事件 LLM_CALL / FALLBACK_RULE / CONFLICT_DETECTED / MANUAL_REVIEW 各 1。
        // 标记文本只写入数据库，用于断言管理员聚合响应与审计不泄露报告内容/冲突明细/复核意见。
        jdbcTemplate.update("INSERT INTO reports(test_id, model_name, prompt_version, status, content, created_by) " +
                "VALUES (?, 'template-v1', 'v1', 'COMPLETED', NULL, 2)", demoTestsIdForA);
        long markerTestId = latestTestId(4, 5);
        jdbcTemplate.update("INSERT INTO reports(test_id, model_name, prompt_version, status, content, created_by) " +
                "VALUES (?, 'template-v1', 'v1', 'COMPLETED', ?, 2)", markerTestId,
                "{\"summary\":\"" + REPORT_MARKER + "\"}");
        for (String status : List.of("FALLBACK", "PENDING", "SUPERSEDED")) {
            jdbcTemplate.update("INSERT INTO reports(test_id, model_name, prompt_version, status, content, created_by) " +
                    "VALUES (?, 'template-v1', 'v1', ?, NULL, 2)", markerTestId, status);
        }
        jdbcTemplate.update("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, " +
                "actual_model_version, prompt_version) VALUES (NULL, 'LLM_CALL', 'deepseek', 'deepseek-flash', 'v1')");
        jdbcTemplate.update("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, " +
                "actual_model_version, prompt_version) VALUES (NULL, 'FALLBACK_RULE', 'zhipu', 'glm-5.3-flash', 'v1')");
        jdbcTemplate.update("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, " +
                "actual_model_version, prompt_version, conflict_detail) " +
                "VALUES (NULL, 'CONFLICT_DETECTED', 'deepseek', 'deepseek-flash', 'v1', ?)",
                "{\"marker\":\"" + CONFLICT_MARKER + "\"}");
        jdbcTemplate.update("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, " +
                "actual_model_version, prompt_version, reviewer_id, reviewer_name, review_action, review_comment) " +
                "VALUES (NULL, 'MANUAL_REVIEW', 'deepseek', 'deepseek-flash', 'v1', 1, '系统管理员', 'APPROVE', ?)",
                REVIEW_MARKER);

        admin = login("admin");
        teacher1 = login("teacher1");
        studentA = login("student_a");
        studentG = login("student_g");
    }

    // ------------------------------------------------------------------
    // A13/A14：统一口径、等级开关、缺测语义
    // ------------------------------------------------------------------

    @Test
    @DisplayName("A13 教师批次统计：有效样本 5 人，DEMO 不输出等级类指标，缺测不补 0")
    void teacherBatchDemoHasUnifiedDenominatorAndNoLevelMetrics() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/teacher/batches/1")
                        .session(teacher1.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);
        String raw = result.getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertThat(root.path("scope").path("role").asText()).isEqualTo("TEACHER");
        assertThat(root.path("ruleSet").path("code").asText()).isEqualTo("DEMO_2024");
        assertThat(root.path("ruleSet").path("levelInfo").path("levelsEnabled").asBoolean()).isFalse();
        assertThat(root.path("ruleSet").path("levelInfo").path("maxTotal").asDouble()).isCloseTo(100.0, within(0.0001));
        assertThat(root.path("ruleSet").path("levelInfo").path("gradeBands").size()).isZero();
        assertThat(root.path("suppressed").asBoolean()).isFalse();
        assertThat(root.path("sample").path("totalStudents").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("expected").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("tested").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("pendingMakeup").asInt()).isEqualTo(0);
        assertThat(root.path("metrics").path("completionRate").path("value").asDouble())
                .isCloseTo(1.0, within(0.0001));
        assertThat(root.path("metrics").path("averageTotal").asDouble()).isCloseTo(79.0, within(0.0001));
        assertThat(root.path("metrics").path("passRate").isNull()).isTrue();
        assertThat(root.path("metrics").path("goodRate").isNull()).isTrue();
        assertThat(root.path("metrics").path("excellentRate").isNull()).isTrue();
        assertThat(root.path("metrics").path("failRate").isNull()).isTrue();
        assertThat(root.path("metrics").path("note").asText()).contains("未配置等级");
        assertThat(root.path("distributions").path("grades").size()).isZero();
        assertThat(bandNames(root)).containsExactly("0–59.9", "60–69.9", "70–79.9", "80–89.9", "90–100");
        assertThat(bandCount(root, "70–79.9")).isEqualTo(2);
        assertThat(bandCount(root, "80–89.9")).isEqualTo(3);
        assertThat(bandCount(root, "0–59.9")).isZero();
        assertThat(root.path("dataQuality").path("students").asInt()).isEqualTo(5);
        assertThat(root.path("dataQuality").path("missingSex").asInt()).isEqualTo(3);
        assertThat(root.path("dataQuality").path("missingGrade").asInt()).isEqualTo(5);

        JsonNode run50 = item(root, "run50");
        assertThat(run50.path("applicable").asInt()).isEqualTo(5);
        assertThat(run50.path("n").asInt()).isEqualTo(5);
        assertThat(run50.path("passRate").path("value").asDouble()).isCloseTo(1.0, within(0.0001));
        assertThat(run50.path("missing").asInt()).isZero();

        // 聚合响应不得包含学生姓名、学号等个人标识
        assertThat(raw).doesNotContain("student_").doesNotContain("学生甲").doesNotContain("学生乙")
                .doesNotContain("学生丙").doesNotContain("演示学生").doesNotContain("\"studentId\"")
                .doesNotContain("\"studentName\"");
    }

    @Test
    @DisplayName("A13 国标批次：等第阈值来自规则版本，及格 4/5、良好 2/5、优秀 1/5")
    void teacherBatchGradedRuleHasLevelsAndRates() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/teacher/batches/2")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);

        assertThat(root.path("ruleSet").path("code").asText()).isEqualTo("GB_2014");
        assertThat(root.path("ruleSet").path("levelInfo").path("levelsEnabled").asBoolean()).isTrue();
        assertThat(root.path("ruleSet").path("levelInfo").path("maxTotal").asDouble()).isCloseTo(120.0, within(0.0001));
        assertThat(gradeBands(root)).containsExactly("优秀:90.0", "良好:80.0", "及格:60.0", "不及格:0.0");
        assertThat(root.path("suppressed").asBoolean()).isFalse();
        assertThat(root.path("sample").path("totalStudents").asInt()).isEqualTo(6);
        assertThat(root.path("sample").path("exempt").asInt()).isEqualTo(1);
        assertThat(root.path("sample").path("pendingExemption").asInt()).isZero();
        assertThat(root.path("sample").path("expected").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("tested").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("pendingMakeup").asInt()).isZero();
        assertThat(root.path("metrics").path("passRate").path("value").asDouble()).isCloseTo(0.8, within(0.0001));
        assertThat(root.path("metrics").path("passRate").path("numerator").asInt()).isEqualTo(4);
        assertThat(root.path("metrics").path("passRate").path("denominator").asInt()).isEqualTo(5);
        assertThat(root.path("metrics").path("goodRate").path("value").asDouble()).isCloseTo(0.4, within(0.0001));
        assertThat(root.path("metrics").path("excellentRate").path("value").asDouble())
                .isCloseTo(0.2, within(0.0001));
        assertThat(root.path("metrics").path("failRate").path("value").asDouble()).isCloseTo(0.2, within(0.0001));
        assertThat(root.path("metrics").path("averageTotal").asDouble()).isCloseTo(75.6, within(0.0001));
        assertThat(root.path("dataQuality").path("students").asInt()).isEqualTo(6);
        assertThat(root.path("dataQuality").path("missingSex").asInt()).isEqualTo(1);
        assertThat(root.path("dataQuality").path("missingGrade").asInt()).isEqualTo(1);

        assertThat(gradeCount(root, "优秀")).isEqualTo(1);
        assertThat(gradeCount(root, "良好")).isEqualTo(1);
        assertThat(gradeCount(root, "及格")).isEqualTo(2);
        assertThat(gradeCount(root, "不及格")).isEqualTo(1);
        assertThat(bandNames(root)).containsExactly("0–59.9", "60–69.9", "70–79.9", "80–89.9",
                "90–99.9", "100–109.9", "110–120");
        assertThat(bandCount(root, "0–59.9")).isEqualTo(1);
        assertThat(bandCount(root, "60–69.9")).isEqualTo(1);
        assertThat(bandCount(root, "70–79.9")).isEqualTo(1);
        assertThat(bandCount(root, "80–89.9")).isEqualTo(1);
        assertThat(bandCount(root, "90–99.9")).isEqualTo(1);
        assertThat(bandCount(root, "100–109.9")).isZero();
        assertThat(bandCount(root, "110–120")).isZero();

        JsonNode run50 = item(root, "run50");
        assertThat(run50.path("applicable").asInt()).isEqualTo(5);
        assertThat(run50.path("n").asInt()).isEqualTo(5);
        assertThat(run50.path("missing").asInt()).isZero();
        assertThat(run50.path("passRate").path("value").asDouble()).isCloseTo(1.0, within(0.0001));
        // 国标分组配置了 run1000，但本批 5 条发布记录均无该单项得分：分母为 0、缺测 5，不补 0 分/0%
        JsonNode run1000 = item(root, "run1000");
        assertThat(run1000.path("applicable").asInt()).isEqualTo(5);
        assertThat(run1000.path("n").asInt()).isZero();
        assertThat(run1000.path("missing").asInt()).isEqualTo(5);
        assertThat(run1000.path("averagePoints").isNull()).isTrue();
        assertThat(run1000.path("passRate").isNull()).isTrue();
    }

    // ------------------------------------------------------------------
    // A15：小样本与权限
    // ------------------------------------------------------------------

    @Test
    @DisplayName("A15 小样本：有效样本 4 人时接口抑制，不返回指标/分布/单项")
    void teacherBatchSmallSampleIsSuppressed() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/teacher/batches/3")
                        .session(teacher1.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);

        assertThat(root.path("suppressed").asBoolean()).isTrue();
        assertThat(root.path("sample").path("validPublished").asInt()).isEqualTo(4);
        assertThat(root.path("metrics").isNull()).isTrue();
        assertThat(root.path("distributions").path("grades").size()).isZero();
        assertThat(root.path("distributions").path("scoreBands").size()).isZero();
        assertThat(root.path("items").size()).isZero();
        assertThat(root.path("suppressionReason").asText()).contains("不足 5 人");
    }

    @Test
    @DisplayName("A13/A15 只统计 current published；缺测单项不补 0，分母为有有效得分人数")
    void teacherBatchOnlyCurrentPublishedAndMissingResultsAreNotPadded() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/teacher/batches/4")
                        .session(teacher1.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);
        String raw = result.getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertThat(root.path("suppressed").asBoolean()).isFalse();
        assertThat(root.path("sample").path("totalStudents").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("exempt").asInt()).isZero();
        assertThat(root.path("sample").path("expected").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("tested").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("pendingMakeup").asInt()).isZero();
        // 当前发布版 5 人总分均 80.0；归档/已复核/已评分/非当前发布/草稿记录均不得进入统计
        assertThat(root.path("metrics").path("completionRate").path("value").asDouble())
                .isCloseTo(1.0, within(0.0001));
        assertThat(root.path("metrics").path("averageTotal").asDouble()).isCloseTo(80.0, within(0.0001));
        assertThat(root.path("metrics").path("passRate").isNull()).isTrue();
        assertThat(root.path("dataQuality").path("students").asInt()).isEqualTo(5);
        assertThat(root.path("dataQuality").path("missingSex").asInt()).isEqualTo(3);
        assertThat(root.path("dataQuality").path("missingGrade").asInt()).isEqualTo(5);

        assertThat(bandNames(root)).containsExactly("0–59.9", "60–69.9", "70–79.9", "80–89.9", "90–100");
        assertThat(bandCount(root, "80–89.9")).isEqualTo(5);
        assertThat(bandCount(root, "0–59.9")).isZero();
        assertThat(bandCount(root, "90–100")).isZero();

        // run50：5 人均有有效得分 80 分
        JsonNode run50 = item(root, "run50");
        assertThat(run50.path("applicable").asInt()).isEqualTo(5);
        assertThat(run50.path("n").asInt()).isEqualTo(5);
        assertThat(run50.path("missing").asInt()).isZero();
        assertThat(run50.path("averagePoints").asDouble()).isCloseTo(80.0, within(0.0001));
        assertThat(run50.path("passRate").path("value").asDouble()).isCloseTo(1.0, within(0.0001));

        // jump：4 人有有效得分 90 分，1 人缺测；分母为 4，缺测不按 0 分计入
        JsonNode jump = item(root, "jump");
        assertThat(jump.path("applicable").asInt()).isEqualTo(5);
        assertThat(jump.path("n").asInt()).isEqualTo(4);
        assertThat(jump.path("missing").asInt()).isEqualTo(1);
        assertThat(jump.path("averagePoints").asDouble()).isCloseTo(90.0, within(0.0001));
        assertThat(jump.path("passRate").path("numerator").asInt()).isEqualTo(4);
        assertThat(jump.path("passRate").path("denominator").asInt()).isEqualTo(4);
        assertThat(jump.path("passRate").path("value").asDouble()).isCloseTo(1.0, within(0.0001));

        assertThat(raw).doesNotContain("student_").doesNotContain("学生甲").doesNotContain("学生乙")
                .doesNotContain("学生丙").doesNotContain("演示学生").doesNotContain("\"studentId\"");
    }

    @Test
    @DisplayName("A13 有等级规则边界：0/60/90/100/120 分档与等级、待审核免测计入应测与待补测")
    void teacherBatchGradedBoundariesAndPendingMakeup() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/teacher/batches/5")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);

        assertThat(root.path("ruleSet").path("code").asText()).isEqualTo("GB_2014");
        assertThat(root.path("ruleSet").path("levelInfo").path("levelsEnabled").asBoolean()).isTrue();
        assertThat(root.path("ruleSet").path("levelInfo").path("maxTotal").asDouble()).isCloseTo(120.0, within(0.0001));
        assertThat(gradeBands(root)).containsExactly("优秀:90.0", "良好:80.0", "及格:60.0", "不及格:0.0");
        assertThat(root.path("suppressed").asBoolean()).isFalse();
        // 6 名在册学生：1 人待审核免测（不豁免应测），5 人当前发布 -> 应测 6、已测 5、待补测 1
        assertThat(root.path("sample").path("totalStudents").asInt()).isEqualTo(6);
        assertThat(root.path("sample").path("exempt").asInt()).isZero();
        assertThat(root.path("sample").path("pendingExemption").asInt()).isEqualTo(1);
        assertThat(root.path("sample").path("expected").asInt()).isEqualTo(6);
        assertThat(root.path("sample").path("tested").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("pendingMakeup").asInt()).isEqualTo(1);

        // 总分 120/100/90/60/0：及格 4/5、良好 3/5、优秀 3/5、不及格 1/5，平均 74.0
        assertThat(root.path("metrics").path("passRate").path("value").asDouble()).isCloseTo(0.8, within(0.0001));
        assertThat(root.path("metrics").path("passRate").path("numerator").asInt()).isEqualTo(4);
        assertThat(root.path("metrics").path("goodRate").path("value").asDouble()).isCloseTo(0.6, within(0.0001));
        assertThat(root.path("metrics").path("excellentRate").path("value").asDouble())
                .isCloseTo(0.6, within(0.0001));
        assertThat(root.path("metrics").path("failRate").path("value").asDouble()).isCloseTo(0.2, within(0.0001));
        assertThat(root.path("metrics").path("averageTotal").asDouble()).isCloseTo(74.0, within(0.0001));
        assertThat(root.path("metrics").path("note").isNull()).isTrue();

        assertThat(gradeCount(root, "优秀")).isEqualTo(3);
        assertThat(gradeCount(root, "良好")).isZero();
        assertThat(gradeCount(root, "及格")).isEqualTo(1);
        assertThat(gradeCount(root, "不及格")).isEqualTo(1);

        // 分数段上边界随规则 cap=120 扩展，并覆盖 0 与 120 两个闭区间端点
        assertThat(bandNames(root)).containsExactly("0–59.9", "60–69.9", "70–79.9", "80–89.9",
                "90–99.9", "100–109.9", "110–120");
        assertThat(bandCount(root, "0–59.9")).isEqualTo(1);
        assertThat(bandCount(root, "60–69.9")).isEqualTo(1);
        assertThat(bandCount(root, "70–79.9")).isZero();
        assertThat(bandCount(root, "80–89.9")).isZero();
        assertThat(bandCount(root, "90–99.9")).isEqualTo(1);
        assertThat(bandCount(root, "100–109.9")).isEqualTo(1);
        assertThat(bandCount(root, "110–120")).isEqualTo(1);

        // run50 得分 80/80/80/50/80：分母 5，及格 4 人，平均 74.0；jump 5 人均 90 分
        JsonNode run50 = item(root, "run50");
        assertThat(run50.path("applicable").asInt()).isEqualTo(5);
        assertThat(run50.path("n").asInt()).isEqualTo(5);
        assertThat(run50.path("missing").asInt()).isZero();
        assertThat(run50.path("averagePoints").asDouble()).isCloseTo(74.0, within(0.0001));
        assertThat(run50.path("passRate").path("value").asDouble()).isCloseTo(0.8, within(0.0001));
        assertThat(run50.path("passRate").path("numerator").asInt()).isEqualTo(4);
        assertThat(run50.path("passRate").path("denominator").asInt()).isEqualTo(5);
        JsonNode jump = item(root, "jump");
        assertThat(jump.path("n").asInt()).isEqualTo(5);
        assertThat(jump.path("averagePoints").asDouble()).isCloseTo(90.0, within(0.0001));

        assertThat(root.path("dataQuality").path("students").asInt()).isEqualTo(6);
        assertThat(root.path("dataQuality").path("missingSex").asInt()).isEqualTo(1);
        assertThat(root.path("dataQuality").path("missingGrade").asInt()).isEqualTo(1);
    }

    @Test
    @DisplayName("A13 空样本：validPublished=0 时 suppressed=true，metrics/分布/单项为空并说明原因")
    void teacherBatchEmptySampleReportsEmptyState() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/teacher/batches/6")
                        .session(teacher1.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);

        assertThat(root.path("sample").path("totalStudents").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("exempt").asInt()).isZero();
        assertThat(root.path("sample").path("expected").asInt()).isEqualTo(5);
        assertThat(root.path("sample").path("tested").asInt()).isZero();
        assertThat(root.path("sample").path("validPublished").asInt()).isZero();
        assertThat(root.path("sample").path("pendingMakeup").asInt()).isEqualTo(5);
        assertThat(root.path("suppressed").asBoolean()).isTrue();
        assertThat(root.path("metrics").isNull()).isTrue();
        assertThat(root.path("distributions").path("grades").size()).isZero();
        assertThat(root.path("distributions").path("scoreBands").size()).isZero();
        assertThat(root.path("items").size()).isZero();
        assertThat(root.path("suppressionReason").asText()).contains("暂无");
        assertThat(root.path("ruleSet").path("levelInfo").path("levelsEnabled").asBoolean()).isFalse();
        assertThat(root.path("ruleSet").path("levelInfo").path("maxTotal").asDouble()).isCloseTo(100.0, within(0.0001));
        assertThat(root.path("dataQuality").path("students").asInt()).isEqualTo(5);
    }

    @Test
    @DisplayName("A15 权限：未登录 401、未授权教师 403、学生 403、不存在批次 404、管理员仅聚合可用")
    void analyticsPermissionBoundaries() throws Exception {
        Session teacher2 = login("teacher2");

        // 未登录 -> 401，不返回任何统计内容
        MvcResult anonymousTeacher = mockMvc.perform(get("/api/v1/analytics/teacher/batches/1"))
                .andExpect(status().isUnauthorized()).andReturn();
        assertThat(anonymousTeacher.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("validPublished").doesNotContain("sample");
        mockMvc.perform(get("/api/v1/analytics/admin/overview")).andExpect(status().isUnauthorized());

        // 未授权教师：teacher1 未获授权班级 2，teacher2 未获授权任何班级 -> 403 且无聚合内容
        MvcResult teacher1Unauthorized = mockMvc.perform(get("/api/v1/analytics/teacher/batches/2")
                        .session(teacher1.session()))
                .andExpect(status().isForbidden()).andReturn();
        assertThat(body(teacher1Unauthorized).path("code").asText()).isEqualTo("CLASS_FORBIDDEN");
        assertThat(teacher1Unauthorized.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("validPublished").doesNotContain("sample").doesNotContain("passRate");
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/5").session(teacher1.session()))
                .andExpect(status().isForbidden());
        MvcResult teacher2Unauthorized = mockMvc.perform(get("/api/v1/analytics/teacher/batches/1")
                        .session(teacher2.session()))
                .andExpect(status().isForbidden()).andReturn();
        assertThat(body(teacher2Unauthorized).path("code").asText()).isEqualTo("CLASS_FORBIDDEN");
        assertThat(teacher2Unauthorized.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("validPublished").doesNotContain("sample");
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/2").session(teacher2.session()))
                .andExpect(status().isForbidden());

        // 授权教师：teacher1 获授权班级 1，可访问该班批次 1/3/4/6（含小样本与空样本），但不可访问国标班
        for (long batchId : List.of(1L, 3L, 4L, 6L)) {
            mockMvc.perform(get("/api/v1/analytics/teacher/batches/" + batchId).session(teacher1.session()))
                    .andExpect(status().isOk());
        }

        // 学生任何统计接口均 403
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/1").session(studentA.session()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/2").session(studentG.session()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/analytics/admin/overview").session(studentA.session()))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/analytics/admin/overview").session(teacher1.session()))
                .andExpect(status().isForbidden());

        // 管理员：教师分析接口按治理范围可访问任意班级批次；全局概览仅管理员可用
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/1").session(admin.session()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/2").session(admin.session()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/5").session(admin.session()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/analytics/admin/overview").session(admin.session()))
                .andExpect(status().isOk());

        // 不存在的批次 -> 404 BATCH_NOT_FOUND
        MvcResult missing = mockMvc.perform(get("/api/v1/analytics/teacher/batches/999999")
                        .session(admin.session()))
                .andExpect(status().isNotFound()).andReturn();
        assertThat(body(missing).path("code").asText()).isEqualTo("BATCH_NOT_FOUND");
    }

    // ------------------------------------------------------------------
    // A14：学生端等级契约
    // ------------------------------------------------------------------

    @Test
    @DisplayName("A14 学生详情/趋势返回规则等级契约，DEMO 返回演示等级、统计口径仍无等级")
    void studentDetailAndTrendExposeRuleLevelContract() throws Exception {
        JsonNode gbDetail = body(mockMvc.perform(get("/api/v1/me/tests/" + gbTestIdForG)
                        .session(studentG.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(gbDetail.path("levelInfo").path("levelsEnabled").asBoolean()).isTrue();
        assertThat(gbDetail.path("levelInfo").path("maxTotal").asDouble()).isCloseTo(120.0, within(0.0001));
        assertThat(gradeBandsOf(gbDetail.path("levelInfo")))
                .containsExactly("优秀:90.0", "良好:80.0", "及格:60.0", "不及格:0.0");

        JsonNode gbTrend = body(mockMvc.perform(get("/api/v1/me/trend")
                        .param("baseTestId", String.valueOf(gbTestIdForG))
                        .session(studentG.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(gbTrend.path("levelInfo").path("levelsEnabled").asBoolean()).isTrue();
        assertThat(gbTrend.path("levelInfo").path("maxTotal").asDouble()).isCloseTo(120.0, within(0.0001));
        assertThat(gradeBandsOf(gbTrend.path("levelInfo")))
                .containsExactly("优秀:90.0", "良好:80.0", "及格:60.0", "不及格:0.0");

        JsonNode demoDetail = body(mockMvc.perform(get("/api/v1/me/tests/" + demoTestsIdForA)
                        .session(studentA.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(demoDetail.path("levelInfo").path("levelsEnabled").asBoolean()).isTrue();
        assertThat(demoDetail.path("levelInfo").path("maxTotal").asDouble()).isCloseTo(100.0, within(0.0001));
        assertThat(gradeBandsOf(demoDetail.path("levelInfo")))
                .containsExactly("优秀:90.0", "良好:80.0", "及格:60.0", "不及格:0.0");
        assertThat(demoDetail.path("levelInfo").path("policyNotes").size()).isGreaterThan(0);
        assertThat(demoDetail.path("levelInfo").path("policyNotes").get(0).asText()).contains("演示");

        JsonNode demoTrend = body(mockMvc.perform(get("/api/v1/me/trend")
                        .param("baseTestId", String.valueOf(demoTestsIdForA))
                        .session(studentA.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(demoTrend.path("levelInfo").path("levelsEnabled").asBoolean()).isTrue();
        assertThat(gradeBandsOf(demoTrend.path("levelInfo")))
                .containsExactly("优秀:90.0", "良好:80.0", "及格:60.0", "不及格:0.0");
    }

    // ------------------------------------------------------------------
    // A16：管理员全局治理视角
    // ------------------------------------------------------------------

    @Test
    @DisplayName("A16 管理员按班级聚合国标规则：返回规则覆盖与模型质量，不返回学生身份")
    void adminOverviewAggregatesByRuleSetAndDimension() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(gbRuleSetId()))
                        .param("dimension", "CLASS")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);
        String raw = result.getResponse().getContentAsString(StandardCharsets.UTF_8);

        assertThat(root.path("selectedRuleSetId").asLong()).isEqualTo(gbRuleSetId());
        assertThat(root.path("ruleSet").path("code").asText()).isEqualTo("GB_2014");
        assertThat(root.path("dimension").asText()).isEqualTo("CLASS");
        assertThat(root.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(root.path("metrics").path("passRate").path("value").asDouble()).isCloseTo(0.8, within(0.0001));
        assertThat(root.path("groups").size()).isEqualTo(1);
        JsonNode group = root.path("groups").get(0);
        assertThat(group.path("label").asText()).isEqualTo("2024级 国标演示 2 班");
        assertThat(group.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(group.path("passRate").path("value").asDouble()).isCloseTo(0.8, within(0.0001));
        assertThat(group.path("suppressed").asBoolean()).isFalse();

        JsonNode gbCoverage = coverage(root, "GB_2014");
        assertThat(gbCoverage.path("levelsEnabled").asBoolean()).isTrue();
        assertThat(gbCoverage.path("batchCount").asInt()).isEqualTo(2);
        assertThat(gbCoverage.path("validPublished").asInt()).isEqualTo(10);
        JsonNode demoCoverage = coverage(root, "DEMO_2024");
        assertThat(demoCoverage.path("levelsEnabled").asBoolean()).isFalse();
        assertThat(demoCoverage.path("demo").asBoolean()).isTrue();
        assertThat(demoCoverage.path("batchCount").asInt()).isEqualTo(4);
        assertThat(demoCoverage.path("validPublished").asInt()).isEqualTo(14);

        assertThat(root.path("modelQuality").path("reportsCompleted").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(root.path("modelQuality").path("aiCalls").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(root.path("modelQuality").path("aiFallbacks").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(root.path("classes").size()).isGreaterThanOrEqualTo(2);
        assertThat(root.path("ruleSets").size()).isGreaterThanOrEqualTo(2);

        assertThat(raw).doesNotContain("student_g").doesNotContain("student_h")
                .doesNotContain("student_i").doesNotContain("student_j").doesNotContain("student_k")
                .doesNotContain("student_l");
        assertThat(raw).doesNotContain("\"studentId\"").doesNotContain("login");
    }

    @Test
    @DisplayName("A16 管理员按年级聚合：未设置年级单独成组，规则版本可切换为 DEMO")
    void adminOverviewSupportsDimensionAndDemoRuleSet() throws Exception {
        JsonNode gradeRoot = body(mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(gbRuleSetId()))
                        .param("dimension", "GRADE")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn());
        // 最新国标批次（批次 2）：UG1 组 5 人（含 1 名批准免测，有效 4 人）；年级未设置组 1 人（有效 1 人，未免测）。
        // 两个分组有效样本均 < 5，分组级统计应被抑制，但整体样本为 5 人可见。
        assertThat(gradeRoot.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(gradeRoot.path("suppressed").asBoolean()).isFalse();
        assertThat(gradeRoot.path("groups").size()).isEqualTo(2);
        JsonNode unset = groupByLabel(gradeRoot, "未设置");
        assertThat(unset).isNotNull();
        assertThat(unset.path("sample").path("totalStudents").asInt()).isEqualTo(1);
        assertThat(unset.path("sample").path("exempt").asInt()).isZero();
        assertThat(unset.path("sample").path("validPublished").asInt()).isEqualTo(1);
        assertThat(unset.path("suppressed").asBoolean()).isTrue();
        assertThat(unset.path("passRate").isNull()).isTrue();
        assertThat(unset.path("averageTotal").isNull()).isTrue();
        JsonNode ug1 = groupByLabel(gradeRoot, "UG1");
        assertThat(ug1).isNotNull();
        assertThat(ug1.path("sample").path("totalStudents").asInt()).isEqualTo(5);
        assertThat(ug1.path("sample").path("exempt").asInt()).isEqualTo(1);
        assertThat(ug1.path("sample").path("validPublished").asInt()).isEqualTo(4);
        assertThat(ug1.path("suppressed").asBoolean()).isTrue();
        assertThat(ug1.path("passRate").isNull()).isTrue();

        JsonNode demoRoot = body(mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", "1")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(demoRoot.path("ruleSet").path("code").asText()).isEqualTo("DEMO_2024");
        assertThat(demoRoot.path("ruleSet").path("levelInfo").path("levelsEnabled").asBoolean()).isFalse();
        assertThat(demoRoot.path("sample").path("validPublished").asInt()).isEqualTo(5);
        assertThat(demoRoot.path("metrics").path("passRate").isNull()).isTrue();
    }

    @Test
    @DisplayName("统计访问写入审计，教师/管理员动作可区分")
    void analyticsViewsAreAudited() throws Exception {
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/1").session(teacher1.session()))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/v1/analytics/admin/overview").session(admin.session()))
                .andExpect(status().isOk());

        Integer teacherViews = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'ANALYTICS_BATCH_VIEW'", Integer.class);
        Integer adminViews = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = 'ANALYTICS_OVERVIEW_VIEW'", Integer.class);
        assertThat(teacherViews).isNotNull().isGreaterThanOrEqualTo(1);
        assertThat(adminViews).isNotNull().isGreaterThanOrEqualTo(1);

        // 常规事件也记录角色、筛选条件、样本量与抑制标记；不含个人明细或模型文本。
        Map<String, Object> latestTeacher = latestAudit("ANALYTICS_BATCH_VIEW", 0);
        assertThat(latestTeacher).isNotNull();
        assertThat(latestTeacher.get("reason").toString())
                .contains("角色=TEACHER", "batchId=1", "classId=1", "validPublished=5", "suppressed=false");
        Map<String, Object> latestAdmin = latestAudit("ANALYTICS_OVERVIEW_VIEW", 0);
        assertThat(latestAdmin).isNotNull();
        String adminReason = latestAdmin.get("reason").toString();
        assertThat(adminReason).contains("角色=ADMIN", "dimension=", "groupCount=", "validPublished=", "suppressed=");
        assertNoPrivateAuditContent(adminReason);
    }

    @Test
    @DisplayName("A16 管理员小样本审计：整体/分组/空态/教师小样本均留痕，字段完整且不含个人明细/提示词")
    void analyticsSmallSampleViewsAreAudited() throws Exception {
        // 1) 整体 suppressed=true（小样本规则版本，4 名有效样本；带 term/classId/dimension 筛选）
        long before = maxAuditId();
        MvcResult smallResult = mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(smallRuleSetId))
                        .param("term", SMALL_TERM)
                        .param("classId", "3")
                        .param("dimension", "CLASS")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode small = body(smallResult);
        String smallRaw = smallResult.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(small.path("ruleSet").path("code").asText()).isEqualTo("AUDIT_SMALL");
        assertThat(small.path("suppressed").asBoolean()).isTrue();
        assertThat(small.path("sample").path("validPublished").asInt()).isEqualTo(4);
        assertThat(small.path("metrics").isNull()).isTrue();
        assertThat(small.path("groups").size()).isEqualTo(1);
        assertThat(small.path("groups").get(0).path("suppressed").asBoolean()).isTrue();

        Map<String, Object> smallAudit = latestAudit("ANALYTICS_SMALL_SAMPLE_VIEW", before);
        assertThat(smallAudit).as("整体 suppressed=true 应写 ANALYTICS_SMALL_SAMPLE_VIEW").isNotNull();
        assertThat(((Number) smallAudit.get("actor_id")).longValue()).isEqualTo(1L);
        assertThat(smallAudit.get("target_type")).isEqualTo("ANALYTICS");
        assertThat(((Number) smallAudit.get("target_id")).longValue()).isEqualTo(smallRuleSetId);
        String smallReason = smallAudit.get("reason").toString();
        assertThat(smallReason)
                .contains("角色=ADMIN", "ruleSetId=" + smallRuleSetId, "term=" + SMALL_TERM, "classId=3",
                        "dimension=CLASS", "groupCount=1", "suppressedGroupCount=1",
                        "totalStudents=4", "validPublished=4", "suppressed=true", "reason=有效已发布样本不足 5 人");
        assertNoPrivateAuditContent(smallReason);
        assertThat(smallRaw).doesNotContain("student_o", "student_p", "student_q", "student_r", "审计学生");
        Map<String, Object> overviewAudit = latestAudit("ANALYTICS_OVERVIEW_VIEW", before);
        assertThat(overviewAudit).isNotNull();
        assertThat(overviewAudit.get("reason").toString())
                .contains("角色=ADMIN", "ruleSetId=" + smallRuleSetId, "term=" + SMALL_TERM, "classId=3",
                        "dimension=CLASS", "validPublished=4", "suppressed=true");

        // 2) 仅分组 suppressed=true（GB 规则按年级：UG1 有效 4、未设置有效 1，整体有效 5 可见）
        long beforeGroup = maxAuditId();
        JsonNode groupRoot = body(mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(gbRuleSetId()))
                        .param("dimension", "GRADE")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(groupRoot.path("suppressed").asBoolean()).isFalse();
        assertThat(groupRoot.path("groups").size()).isEqualTo(2);
        Map<String, Object> groupAudit = latestAudit("ANALYTICS_SMALL_SAMPLE_VIEW", beforeGroup);
        assertThat(groupAudit).as("分组 suppressed 应写 ANALYTICS_SMALL_SAMPLE_VIEW").isNotNull();
        assertThat(((Number) groupAudit.get("target_id")).longValue()).isEqualTo(gbRuleSetId());
        assertThat(groupAudit.get("reason").toString())
                .contains("角色=ADMIN", "dimension=GRADE", "groupCount=2", "suppressedGroupCount=2",
                        "validPublished=5", "suppressed=false", "reason=部分分组有效已发布样本不足 5 人");
        assertNoPrivateAuditContent(groupAudit.get("reason").toString());

        // 3) 非抑制查看（GB 按班级：1 个分组有效 5 人）不写小样本事件
        long beforeNormal = maxAuditId();
        mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(gbRuleSetId()))
                        .param("dimension", "CLASS")
                        .session(admin.session()))
                .andExpect(status().isOk());
        assertThat(countAudits("ANALYTICS_SMALL_SAMPLE_VIEW", beforeNormal)).isZero();
        assertThat(latestAudit("ANALYTICS_OVERVIEW_VIEW", beforeNormal)).isNotNull();

        // 4) 无规则版本覆盖的班级（班级 4 无批次）：整体空样本 suppressed=true，仍写小样本审计
        long beforeUncovered = maxAuditId();
        JsonNode uncovered = body(mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(smallRuleSetId))
                        .param("classId", "4")
                        .param("dimension", "CLASS")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(uncovered.path("sample").path("totalStudents").asInt()).isZero();
        assertThat(uncovered.path("sample").path("validPublished").asInt()).isZero();
        assertThat(uncovered.path("suppressed").asBoolean()).isTrue();
        assertThat(uncovered.path("groups").size()).isZero();
        Map<String, Object> uncoveredAudit = latestAudit("ANALYTICS_SMALL_SAMPLE_VIEW", beforeUncovered);
        assertThat(uncoveredAudit).isNotNull();
        assertThat(uncoveredAudit.get("reason").toString())
                .contains("classId=4", "validPublished=0", "suppressed=true", "reason=当前暂无有效的已发布成绩");
        assertNoPrivateAuditContent(uncoveredAudit.get("reason").toString());

        // 5) 教师小样本查看同样写 ANALYTICS_SMALL_SAMPLE_VIEW（target=BATCH）；正常样本不写
        long beforeTeacherSmall = maxAuditId();
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/3").session(teacher1.session()))
                .andExpect(status().isOk());
        Map<String, Object> teacherSmall = latestAudit("ANALYTICS_SMALL_SAMPLE_VIEW", beforeTeacherSmall);
        assertThat(teacherSmall).isNotNull();
        assertThat(((Number) teacherSmall.get("actor_id")).longValue()).isEqualTo(2L);
        assertThat(teacherSmall.get("target_type")).isEqualTo("BATCH");
        assertThat(((Number) teacherSmall.get("target_id")).longValue()).isEqualTo(3L);
        assertThat(teacherSmall.get("reason").toString())
                .contains("角色=TEACHER", "batchId=3", "classId=1", "validPublished=4", "suppressed=true",
                        "reason=有效已发布样本不足 5 人");
        assertNoPrivateAuditContent(teacherSmall.get("reason").toString());

        long beforeTeacherNormal = maxAuditId();
        mockMvc.perform(get("/api/v1/analytics/teacher/batches/1").session(teacher1.session()))
                .andExpect(status().isOk());
        assertThat(countAudits("ANALYTICS_SMALL_SAMPLE_VIEW", beforeTeacherNormal)).isZero();
    }

    @Test
    @DisplayName("A16 治理聚合：报告/AI 仅计数、规则覆盖含无批次班级、筛选生效且无个人明细/提示词")
    void adminOverviewA16GovernanceAndPrivacy() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(gbRuleSetId()))
                        .param("dimension", "CLASS")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn();
        JsonNode root = body(result);
        String raw = result.getResponse().getContentAsString(StandardCharsets.UTF_8);

        // 模型质量只返回聚合计数：报告 2 COMPLETED / 1 FALLBACK / 1 PENDING / 1 SUPERSEDED；
        // AI 事件 LLM_CALL / FALLBACK_RULE / CONFLICT_DETECTED / MANUAL_REVIEW 各 1
        // （MANUAL_REVIEW 不计入 aiCalls/aiFallbacks/aiConflicts）。
        JsonNode mq = root.path("modelQuality");
        assertThat(mq.path("reportsCompleted").asInt()).isEqualTo(2);
        assertThat(mq.path("reportsFallback").asInt()).isEqualTo(1);
        assertThat(mq.path("reportsPending").asInt()).isEqualTo(1);
        assertThat(mq.path("reportsSuperseded").asInt()).isEqualTo(1);
        assertThat(mq.path("aiCalls").asInt()).isEqualTo(1);
        assertThat(mq.path("aiFallbacks").asInt()).isEqualTo(1);
        assertThat(mq.path("aiConflicts").asInt()).isEqualTo(1);

        // 规则版本覆盖：DEMO / GB / AUDIT_SMALL 分开统计，不混用；批次、班级与有效样本数与夹具一致。
        JsonNode gbCov = coverage(root, "GB_2014");
        assertThat(gbCov.path("demo").asBoolean()).isFalse();
        assertThat(gbCov.path("levelsEnabled").asBoolean()).isTrue();
        assertThat(gbCov.path("batchCount").asInt()).isEqualTo(2);
        assertThat(gbCov.path("classCount").asInt()).isEqualTo(1);
        assertThat(gbCov.path("validPublished").asInt()).isEqualTo(10);
        JsonNode demoCov = coverage(root, "DEMO_2024");
        assertThat(demoCov.path("demo").asBoolean()).isTrue();
        assertThat(demoCov.path("levelsEnabled").asBoolean()).isFalse();
        assertThat(demoCov.path("batchCount").asInt()).isEqualTo(4);
        assertThat(demoCov.path("validPublished").asInt()).isEqualTo(14);
        JsonNode smallCov = coverage(root, "AUDIT_SMALL");
        assertThat(smallCov.path("demo").asBoolean()).isTrue();
        assertThat(smallCov.path("levelsEnabled").asBoolean()).isFalse();
        assertThat(smallCov.path("batchCount").asInt()).isEqualTo(1);
        assertThat(smallCov.path("classCount").asInt()).isEqualTo(1);
        assertThat(smallCov.path("validPublished").asInt()).isEqualTo(4);

        // 无批次班级（班级 4）出现在筛选选项里，但没有任何规则版本覆盖它；按该班筛选返回空聚合。
        assertThat(root.path("classes")).anyMatch(c -> c.path("label").asText().startsWith("2023级 无批次班级 · "));
        assertThat(root.path("ruleSets").size()).isGreaterThanOrEqualTo(3);
        assertThat(root.path("terms")).anyMatch(t -> "2026-2027 学年第一学期".equals(t.asText()));
        assertThat(root.path("terms")).anyMatch(t -> SMALL_TERM.equals(t.asText()));

        JsonNode uncovered = body(mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(gbRuleSetId()))
                        .param("classId", "4")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(uncovered.path("sample").path("totalStudents").asInt()).isZero();
        assertThat(uncovered.path("sample").path("validPublished").asInt()).isZero();
        assertThat(uncovered.path("groups").size()).isZero();
        assertThat(uncovered.path("suppressed").asBoolean()).isTrue();
        assertThat(uncovered.path("ruleSet").path("code").asText()).isEqualTo("GB_2014");

        // 学期筛选：GB 仅在“2026-2027 学年第一学期”有批次；切到小样本学期后样本为 0。
        JsonNode wrongTerm = body(mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(gbRuleSetId()))
                        .param("term", SMALL_TERM)
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(wrongTerm.path("sample").path("validPublished").asInt()).isZero();
        assertThat(wrongTerm.path("suppressed").asBoolean()).isTrue();

        // 小样本规则按班级聚合：整体 suppressed=true，指标/分布/单项不返回，但治理信息仍可见。
        JsonNode small = body(mockMvc.perform(get("/api/v1/analytics/admin/overview")
                        .param("ruleSetId", String.valueOf(smallRuleSetId))
                        .param("dimension", "CLASS")
                        .session(admin.session()))
                .andExpect(status().isOk()).andReturn());
        assertThat(small.path("suppressed").asBoolean()).isTrue();
        assertThat(small.path("metrics").isNull()).isTrue();
        assertThat(small.path("distributions").path("grades").size()).isZero();
        assertThat(small.path("distributions").path("scoreBands").size()).isZero();
        assertThat(small.path("items").size()).isZero();
        assertThat(small.path("groups").size()).isEqualTo(1);
        assertThat(small.path("groups").get(0).path("suppressed").asBoolean()).isTrue();
        assertThat(coverage(small, "AUDIT_SMALL").path("validPublished").asInt()).isEqualTo(4);

        // 响应原文不得出现个人标识、报告/复核/冲突文本或提示词/模型输入输出字段。
        assertThat(raw).doesNotContain("student_", "学生甲", "学生乙", "学生丙", "学生丁", "审计学生", "无批次学生")
                .doesNotContain(REPORT_MARKER, CONFLICT_MARKER, REVIEW_MARKER)
                .doesNotContain("\"studentId\"", "\"studentName\"", "\"studentLogin\"", "\"login\"")
                .doesNotContain("\"prompt\"", "\"promptVersion\"", "\"review_comment\"", "\"conflict_detail\"",
                        "\"desensitized_input\"", "\"messages\"", "\"summary\"", "\"content\"");
    }

    // ------------------------------------------------------------------
    // 夹具与辅助
    // ------------------------------------------------------------------

    private void insertStudent(long id, String login, String displayName, String sex, String grade) {
        jdbcTemplate.update("INSERT INTO users(id, login, password_hash, display_name, sex, grade, role, enabled) " +
                "VALUES (?, ?, ?, ?, ?, ?, 'STUDENT', 1)", id, login, DEMO_PASSWORD_HASH, displayName, sex, grade);
    }

    private void insertTest(long batchId, long studentId, String groupCode, long ruleSetId,
                            String total, String grade) {
        jdbcTemplate.update("INSERT INTO tests(batch_id, student_id, revision, group_code, rule_set_id, status, " +
                        "attempt_type, total, bonus_points, grade, is_current, created_by, published_by, published_at) " +
                        "VALUES (?, ?, 1, ?, ?, 'PUBLISHED', 'REGULAR', ?, 0, ?, 1, 2, 2, NOW(3))",
                batchId, studentId, groupCode, ruleSetId, new BigDecimal(total), grade);
    }

    private void insertResult(long testId, String itemCode, String value, String unit, String points, String contribution) {
        jdbcTemplate.update("INSERT INTO results(test_id, item_code, value, unit, points, contribution) " +
                "VALUES (?, ?, ?, ?, ?, ?)", testId, itemCode, new BigDecimal(value), unit,
                new BigDecimal(points), new BigDecimal(contribution));
    }

    private long insertNonCurrentTest(long batchId, long studentId, int revision, String status,
                                      long ruleSetId, String groupCode, String total, String grade) {
        jdbcTemplate.update("INSERT INTO tests(batch_id, student_id, revision, group_code, rule_set_id, status, " +
                        "attempt_type, total, bonus_points, grade, is_current, created_by) " +
                        "VALUES (?, ?, ?, ?, ?, ?, 'REGULAR', ?, 0, ?, 0, 2)",
                batchId, studentId, revision, groupCode, ruleSetId, status,
                total == null ? null : new BigDecimal(total), grade);
        Long id = jdbcTemplate.queryForObject("SELECT id FROM tests WHERE batch_id = ? AND student_id = ? AND revision = ?",
                Long.class, batchId, studentId, revision);
        return id == null ? 0 : id;
    }

    private void insertRule(long ruleSetId, String itemCode, String unit, String lower, String upper,
                            String points, String weight) {
        jdbcTemplate.update("INSERT INTO rules(rule_set_id, group_code, item_code, unit, range_lower, range_upper, " +
                        "points, weight) VALUES (?, 'DEMO', ?, ?, ?, ?, ?, ?)",
                ruleSetId, itemCode, unit, new BigDecimal(lower), upper == null ? null : new BigDecimal(upper),
                new BigDecimal(points), new BigDecimal(weight));
    }

    private void insertExemption(long batchId, long studentId) {
        insertExemption(batchId, studentId, "APPROVED");
    }

    private void insertExemption(long batchId, long studentId, String status) {
        if ("APPROVED".equals(status)) {
            jdbcTemplate.update("INSERT INTO exemptions(batch_id, student_id, reason, status, applied_by, reviewed_by, reviewed_at) " +
                    "VALUES (?, ?, '虚构演示免测', 'APPROVED', ?, 2, NOW(3))", batchId, studentId, studentId);
        } else {
            jdbcTemplate.update("INSERT INTO exemptions(batch_id, student_id, reason, status, applied_by) " +
                    "VALUES (?, ?, '虚构演示免测', ?, ?)", batchId, studentId, status, studentId);
        }
    }

    private long maxAuditId() {
        Long id = jdbcTemplate.queryForObject("SELECT COALESCE(MAX(id), 0) FROM audit_logs", Long.class);
        return id == null ? 0 : id;
    }

    private Map<String, Object> latestAudit(String action, long afterId) {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, actor_id, action, target_type, target_id, reason FROM audit_logs " +
                        "WHERE action = ? AND id > ? ORDER BY id DESC LIMIT 1", action, afterId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    private long countAudits(String action, long afterId) {
        Long count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = ? AND id > ?", Long.class, action, afterId);
        return count == null ? 0 : count;
    }

    private void assertNoPrivateAuditContent(String reason) {
        assertThat(reason).doesNotContain("student_", "学生甲", "学生乙", "学生丙", "审计学生", "无批次学生",
                "PRIVATE_", "prompt", "summary", "review_comment", "conflict", "desensitized");
    }

    private long latestTestId(long batchId, long studentId) {
        Long id = jdbcTemplate.queryForObject("SELECT id FROM tests WHERE batch_id = ? AND student_id = ? " +
                "ORDER BY id DESC LIMIT 1", Long.class, batchId, studentId);
        return id == null ? 0 : id;
    }

    private long gbRuleSetId() {
        Long id = jdbcTemplate.queryForObject("SELECT id FROM rule_sets WHERE code = 'GB_2014' AND version = 1", Long.class);
        return id == null ? 0 : id;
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
        return body(result).get("token").asText();
    }

    private JsonNode body(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private JsonNode item(JsonNode root, String itemCode) {
        for (JsonNode item : root.path("items")) {
            if (itemCode.equals(item.path("itemCode").asText())) {
                return item;
            }
        }
        throw new AssertionError("缺少单项统计：" + itemCode);
    }

    private int gradeCount(JsonNode root, String name) {
        for (JsonNode item : root.path("distributions").path("grades")) {
            if (name.equals(item.path("name").asText())) {
                return item.path("count").asInt();
            }
        }
        throw new AssertionError("缺少等级：" + name);
    }

    private int bandCount(JsonNode root, String name) {
        for (JsonNode item : root.path("distributions").path("scoreBands")) {
            if (name.equals(item.path("name").asText())) {
                return item.path("count").asInt();
            }
        }
        throw new AssertionError("缺少分数段：" + name);
    }

    private List<String> bandNames(JsonNode root) {
        List<String> names = new ArrayList<>();
        for (JsonNode item : root.path("distributions").path("scoreBands")) {
            names.add(item.path("name").asText());
        }
        return names;
    }

    private List<String> gradeBands(JsonNode root) {
        return gradeBandsOf(root.path("ruleSet").path("levelInfo"));
    }

    private List<String> gradeBandsOf(JsonNode levelInfo) {
        List<String> result = new ArrayList<>();
        for (JsonNode band : levelInfo.path("gradeBands")) {
            String minTotal = BigDecimal.valueOf(band.path("minTotal").asDouble())
                    .setScale(1, java.math.RoundingMode.HALF_UP).toPlainString();
            result.add(band.path("name").asText() + ":" + minTotal);
        }
        return result;
    }

    private JsonNode coverage(JsonNode root, String code) {
        for (JsonNode item : root.path("ruleSetCoverage")) {
            if (code.equals(item.path("code").asText())) {
                return item;
            }
        }
        throw new AssertionError("缺少规则版本覆盖：" + code);
    }

    private JsonNode groupByLabel(JsonNode root, String label) {
        for (JsonNode group : root.path("groups")) {
            if (label.equals(group.path("label").asText())) {
                return group;
            }
        }
        return null;
    }
}
