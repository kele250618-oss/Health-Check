package com.healthcheck.perf;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.dto.AnalyticsBatchRef;
import com.healthcheck.dto.RuleLevelInfo;
import com.healthcheck.mapper.AnalyticsMapper;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.RuleSetMapper;
import com.healthcheck.service.RuleLevelService;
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
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * FR-06 阶段 2 后端性能基准（W4-A / task-6）。
 *
 * <p>不进入默认 Surefire 测试集（类名不以 Test 结尾），仅显式运行：
 * {@code .\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" "-DargLine=-Djdk.attach.allowAttachSelf=true" test}。</p>
 *
 * <p>只在独立测试库 {@code health_check_test} 上运行，启动时断言当前 schema，绝不触碰开发库 {@code health_check}。
 * 夹具：5,000 名学生（80 个常规班 × 50 人 + 1 个大班 × 1,000 人）、每班 DEMO + GB 两个当前发布批次，
 * 共 10,000 条 current published tests、20,000 条 results、10,000 条 reports、10,000 条 ext_ai_audit_log、
 * 400 条 PENDING 免测；无 APPROVED 免测（有效样本 = 5,000 / 规则版本）。</p>
 *
 * <p>指标：
 * <ul>
 *   <li>端到端延迟：MockMvc 完整 HTTP 请求（安全过滤/控制器/服务/SQL/JSON 序列化/审计写入），
 *       不含测试端解析；记录 p50/p95/max/avg、载荷字节；</li>
 *   <li>查询耗时：直接调用生产 Mapper 方法（JDBC 往返 + MyBatis 映射，不含 MVC/序列化/审计写入），
 *       记录各 SQL 的 p50/p95/max/avg。</li>
 * </ul>
 * 可通过系统属性覆盖：{@code -Dperf.iterations=30 -Dperf.warmup=3 -Dperf.queryIterations=10
 * -Dperf.report=../docs/evidence/fr06/analytics-perf-5000.json}。</p>
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AnalyticsPerformanceBenchmark {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String DEMO_PASSWORD_HASH =
            "$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y";
    private static final String TERM = "2026-2027 学年第一学期";
    private static final double P95_LIMIT_MS = 1000.0;

    private static final int REGULAR_CLASS_COUNT = 80;
    private static final int REGULAR_CLASS_SIZE = 50;
    private static final int LARGE_CLASS_ID = 81;
    private static final int LARGE_CLASS_SIZE = 1000;
    private static final int TOTAL_STUDENTS = REGULAR_CLASS_COUNT * REGULAR_CLASS_SIZE + LARGE_CLASS_SIZE;
    private static final int TOTAL_CLASSES = REGULAR_CLASS_COUNT + 1;
    private static final int TOTAL_BATCHES = TOTAL_CLASSES * 2;
    private static final int FIRST_STUDENT_ID = 1001;
    private static final int DEMO_TEST_ID_BASE = 1;
    private static final int GB_TEST_ID_BASE = 5001;
    private static final int TOTAL_TESTS = TOTAL_STUDENTS * 2;
    private static final int TOTAL_RESULTS = TOTAL_TESTS * 2;
    private static final int TOTAL_REPORTS = TOTAL_TESTS;
    private static final int TOTAL_AI_AUDIT = 10000;
    private static final int TOTAL_PENDING_EXEMPTIONS = 400;

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private AnalyticsMapper analyticsMapper;
    @Autowired
    private RuleLevelService ruleLevelService;
    @Autowired
    private RuleSetMapper ruleSetMapper;
    @Autowired
    private ClassMapper classMapper;
    @Autowired
    private BatchMapper batchMapper;

    private int iterations;
    private int warmup;
    private int queryIterations;
    private String reportPath;
    private long demoRuleSetId;
    private long gbRuleSetId;
    private Session admin;
    private Session teacher1;
    private long seedMillis;

    private record Session(MockHttpSession session, String csrf) {
    }

    private record Scenario(String name, Session session, String url, String expectedRuleSet,
                            int expectedValid, int expectedGroups, int expectedPending,
                            int expectedItems, int expectedGrades) {
    }

    private record QueryTiming(String name, Runnable action) {
    }

    @BeforeAll
    void prepareFixture() throws Exception {
        iterations = Integer.parseInt(System.getProperty("perf.iterations", "30"));
        warmup = Integer.parseInt(System.getProperty("perf.warmup", "3"));
        queryIterations = Integer.parseInt(System.getProperty("perf.queryIterations", "10"));
        reportPath = System.getProperty("perf.report", "");

        String database = jdbcTemplate.queryForObject("SELECT DATABASE()", String.class);
        assertThat(database).as("性能基准禁止在开发库运行").isEqualTo("health_check_test");

        flyway.clean();
        flyway.migrate();

        demoRuleSetId = queryLong("SELECT id FROM rule_sets WHERE code = 'DEMO_2024' AND version = 1");
        gbRuleSetId = queryLong("SELECT id FROM rule_sets WHERE code = 'GB_2014' AND version = 1");
        assertThat(demoRuleSetId).isPositive();
        assertThat(gbRuleSetId).isPositive();

        // 清理迁移种子中的演示班级/批次/学生，保留规则版本、项目字典与管理员/教师账号，保证样本量精确。
        for (String table : List.of("reports", "results", "tests", "exemptions", "import_previews",
                "batches", "members", "classes", "audit_logs")) {
            jdbcTemplate.update("DELETE FROM " + table);
        }
        jdbcTemplate.update("DELETE FROM users WHERE id > 3");

        long seedStart = System.nanoTime();
        seedFixture();
        seedMillis = (System.nanoTime() - seedStart) / 1_000_000L;
        analyzeTables();

        admin = login("admin");
        teacher1 = login("teacher1");
    }

    @Test
    @DisplayName("5,000 学生 / 10,000 当前发布成绩：admin overview 与 teacher batch 延迟、载荷与查询耗时")
    void runBenchmark() throws Exception {
        ObjectNode report = objectMapper.createObjectNode();
        report.put("generatedAt", LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));

        // 环境与夹具事实
        ObjectNode env = report.putObject("environment");
        env.put("javaVersion", System.getProperty("java.version"));
        env.put("javaVendor", System.getProperty("java.vendor"));
        env.put("os", System.getProperty("os.name") + " " + System.getProperty("os.version"));
        env.put("mysqlVersion", jdbcTemplate.queryForObject("SELECT VERSION()", String.class));
        env.put("database", jdbcTemplate.queryForObject("SELECT DATABASE()", String.class));
        env.put("springProfile", "test");
        env.put("measurement",
                "MockMvc 完整 GET 请求（安全过滤/控制器/服务/SQL/JSON 序列化/审计写入）；不含测试端 JSON 解析；顺序执行，无并发");

        ObjectNode fixture = report.putObject("fixture");
        long studentCount = queryLong("SELECT COUNT(*) FROM users WHERE role = 'STUDENT' AND id BETWEEN 1001 AND 6000");
        long classCount = queryLong("SELECT COUNT(*) FROM classes");
        long batchCount = queryLong("SELECT COUNT(*) FROM batches");
        long currentPublished = queryLong("SELECT COUNT(*) FROM tests WHERE is_current = 1 AND status = 'PUBLISHED'");
        long resultRows = queryLong("SELECT COUNT(*) FROM results");
        long reportRows = queryLong("SELECT COUNT(*) FROM reports");
        long aiAuditRows = queryLong("SELECT COUNT(*) FROM ext_ai_audit_log");
        long exemptionRows = queryLong("SELECT COUNT(*) FROM exemptions WHERE status = 'PENDING'");
        long approvedExemptions = queryLong("SELECT COUNT(*) FROM exemptions WHERE status = 'APPROVED'");
        long demoCurrent = queryLong("SELECT COUNT(*) FROM tests WHERE is_current = 1 AND status = 'PUBLISHED' AND rule_set_id = ?", demoRuleSetId);
        long gbCurrent = queryLong("SELECT COUNT(*) FROM tests WHERE is_current = 1 AND status = 'PUBLISHED' AND rule_set_id = ?", gbRuleSetId);
        fixture.put("students", studentCount);
        fixture.put("classes", classCount);
        fixture.put("regularClasses", REGULAR_CLASS_COUNT);
        fixture.put("regularClassSize", REGULAR_CLASS_SIZE);
        fixture.put("largeClassId", LARGE_CLASS_ID);
        fixture.put("largeClassSize", LARGE_CLASS_SIZE);
        fixture.put("batches", batchCount);
        fixture.put("currentPublishedTests", currentPublished);
        fixture.put("currentPublishedDemo", demoCurrent);
        fixture.put("currentPublishedGb", gbCurrent);
        fixture.put("resultRows", resultRows);
        fixture.put("reports", reportRows);
        fixture.put("aiAuditRows", aiAuditRows);
        fixture.put("pendingExemptions", exemptionRows);
        fixture.put("approvedExemptions", approvedExemptions);
        fixture.put("seedMillis", seedMillis);

        assertThat(studentCount).isEqualTo(TOTAL_STUDENTS);
        assertThat(classCount).isEqualTo(TOTAL_CLASSES);
        assertThat(batchCount).isEqualTo(TOTAL_BATCHES);
        assertThat(currentPublished).isEqualTo(TOTAL_TESTS);
        assertThat(demoCurrent).isEqualTo(TOTAL_STUDENTS);
        assertThat(gbCurrent).isEqualTo(TOTAL_STUDENTS);
        assertThat(resultRows).isEqualTo(TOTAL_RESULTS);
        assertThat(reportRows).isEqualTo(TOTAL_REPORTS);
        assertThat(aiAuditRows).isEqualTo(TOTAL_AI_AUDIT);
        assertThat(exemptionRows).isEqualTo(TOTAL_PENDING_EXEMPTIONS);
        assertThat(approvedExemptions).isZero();

        ObjectNode methodology = report.putObject("methodology");
        methodology.put("warmupIterations", warmup);
        methodology.put("measuredIterations", iterations);
        methodology.put("queryIterations", queryIterations);
        methodology.put("percentile", "nearest-rank：升序样本 index=ceil(p*n)-1；p50/p95 基于同一组样本");
        methodology.put("latencyTimer", "System.nanoTime 包裹 mockMvc.perform(...).andReturn()；不含响应体解析");
        methodology.put("payload", "响应体 UTF-8 字节数（单次实测末次响应）");
        methodology.put("targetP95Ms", P95_LIMIT_MS);
        methodology.put("distinctDevDbTouched", false);

        Scenario[] scenarioDefs = {
                new Scenario("admin-overview:GB:CLASS", admin,
                        "/api/v1/analytics/admin/overview?ruleSetId=" + gbRuleSetId + "&dimension=CLASS",
                        "GB_2014", 5000, 81, 200, 9, 4),
                new Scenario("admin-overview:GB:GRADE", admin,
                        "/api/v1/analytics/admin/overview?ruleSetId=" + gbRuleSetId + "&dimension=GRADE",
                        "GB_2014", 5000, 4, 200, 9, 4),
                new Scenario("admin-overview:GB:MAJOR", admin,
                        "/api/v1/analytics/admin/overview?ruleSetId=" + gbRuleSetId + "&dimension=MAJOR",
                        "GB_2014", 5000, 4, 200, 9, 4),
                new Scenario("admin-overview:DEMO:CLASS", admin,
                        "/api/v1/analytics/admin/overview?ruleSetId=" + demoRuleSetId + "&dimension=CLASS",
                        "DEMO_2024", 5000, 81, 200, 2, 0),
                new Scenario("admin-overview:GB:CLASS:class81", admin,
                        "/api/v1/analytics/admin/overview?ruleSetId=" + gbRuleSetId + "&dimension=CLASS&classId=81",
                        "GB_2014", 1000, 1, 40, 9, 4),
                new Scenario("teacher-batch:GB:large-class(1000)", teacher1,
                        "/api/v1/analytics/teacher/batches/1081", "GB_2014", 1000, -1, 40, 9, 4),
                new Scenario("teacher-batch:DEMO:regular-class(50)", teacher1,
                        "/api/v1/analytics/teacher/batches/1", "DEMO_2024", 50, -1, 2, 2, 0)
        };

        ArrayNode scenarioRows = report.putArray("scenarios");
        double worstP95 = 0.0;
        for (Scenario scenario : scenarioDefs) {
            for (int i = 0; i < warmup; i++) {
                MvcResult warm = mockMvc.perform(get(scenario.url()).session(scenario.session().session())).andReturn();
                assertThat(warm.getResponse().getStatus()).as("warmup " + scenario.name()).isEqualTo(200);
            }
            double[] samples = new double[iterations];
            int payloadBytes = 0;
            JsonNode last = null;
            for (int i = 0; i < iterations; i++) {
                long start = System.nanoTime();
                MvcResult result = mockMvc.perform(get(scenario.url()).session(scenario.session().session())).andReturn();
                long elapsed = System.nanoTime() - start;
                assertThat(result.getResponse().getStatus()).as(scenario.name()).isEqualTo(200);
                samples[i] = elapsed / 1_000_000.0;
                byte[] bytes = result.getResponse().getContentAsByteArray();
                payloadBytes = bytes.length;
                last = objectMapper.readTree(new String(bytes, StandardCharsets.UTF_8));
            }
            assertThat(last).isNotNull();
            assertThat(last.path("ruleSet").path("code").asText()).isEqualTo(scenario.expectedRuleSet());
            assertThat(last.path("suppressed").asBoolean()).isFalse();
            assertThat(last.path("sample").path("validPublished").asInt()).isEqualTo(scenario.expectedValid());
            assertThat(last.path("sample").path("totalStudents").asInt()).isEqualTo(scenario.expectedValid());
            assertThat(last.path("sample").path("pendingExemption").asInt()).isEqualTo(scenario.expectedPending());
            assertThat(last.path("metrics").isNull()).isFalse();
            assertThat(last.path("items").size()).isEqualTo(scenario.expectedItems());
            assertThat(last.path("distributions").path("grades").size()).isEqualTo(scenario.expectedGrades());
            assertThat(last.path("ruleSet").path("levelInfo").path("levelsEnabled").asBoolean())
                    .isEqualTo(scenario.expectedGrades() > 0);
            String expectedRole;
            if (scenario.expectedGroups() >= 0) {
                expectedRole = "ADMIN";
                // 管理员响应为 AdminAnalyticsResponse（无 scope 字段），角色仅写入审计；这里校验所选规则版本与分组。
                assertThat(last.has("scope")).isFalse();
                assertThat(last.path("selectedRuleSetId").asLong())
                        .isEqualTo(last.path("ruleSet").path("id").asLong());
                assertThat(last.path("groups").size()).isEqualTo(scenario.expectedGroups());
                assertThat(last.path("groups")).allMatch(g -> !g.path("suppressed").asBoolean());
            } else {
                expectedRole = "TEACHER";
                assertThat(last.path("scope").path("role").asText()).isEqualTo("TEACHER");
                assertThat(last.path("groups").isMissingNode()).isTrue();
            }
            if (scenario.expectedRuleSet().equals("GB_2014")) {
                assertThat(last.path("metrics").path("passRate").isNull()).isFalse();
                assertThat(last.path("metrics").path("averageTotal").isNull()).isFalse();
            } else {
                assertThat(last.path("metrics").path("passRate").isNull()).isTrue();
                assertThat(last.path("metrics").path("note").asText()).contains("未配置等级");
            }

            ObjectNode row = statsNode(samples);
            row.put("scenario", scenario.name());
            row.put("method", "GET");
            row.put("url", scenario.url());
            row.put("expectedRuleSet", scenario.expectedRuleSet());
            row.put("expectedValidPublished", scenario.expectedValid());
            row.put("expectedGroups", scenario.expectedGroups());
            row.put("expectedPendingExemption", scenario.expectedPending());
            row.put("expectedItems", scenario.expectedItems());
            row.put("expectedGrades", scenario.expectedGrades());
            row.put("payloadBytes", payloadBytes);
            ObjectNode summary = row.putObject("lastResponseSummary");
            summary.put("role", expectedRole);
            summary.put("ruleSet", last.path("ruleSet").path("code").asText());
            summary.put("validPublished", last.path("sample").path("validPublished").asInt());
            summary.put("totalStudents", last.path("sample").path("totalStudents").asInt());
            summary.put("expected", last.path("sample").path("expected").asInt());
            summary.put("pendingExemption", last.path("sample").path("pendingExemption").asInt());
            summary.put("groups", last.path("groups").isArray() ? last.path("groups").size() : -1);
            summary.put("items", last.path("items").size());
            summary.put("grades", last.path("distributions").path("grades").size());
            summary.put("scoreBands", last.path("distributions").path("scoreBands").size());
            scenarioRows.add(row);
            worstP95 = Math.max(worstP95, row.get("p95Ms").asDouble());
            System.out.printf("[PERF] %-40s n=%d p50=%.1fms p95=%.1fms max=%.1fms payload=%dB valid=%d groups=%d%n",
                    scenario.name(), iterations, row.get("p50Ms").asDouble(), row.get("p95Ms").asDouble(),
                    row.get("maxMs").asDouble(), payloadBytes, scenario.expectedValid(), scenario.expectedGroups());
        }

        // Mapper 层查询耗时（JDBC 往返 + MyBatis 映射；不含 MVC/安全/JSON/审计写入）
        ArrayNode mapperRows = report.putArray("mapperQueries");
        collectMapperTimings(mapperRows);

        ObjectNode target = report.putObject("target");
        target.put("p95LimitMs", P95_LIMIT_MS);
        target.put("worstP95Ms", round3(worstP95));
        target.put("met", worstP95 <= P95_LIMIT_MS);

        ArrayNode notes = report.putArray("notes");
        notes.add("合成夹具仅写入 health_check_test；启动时断言当前 schema 为 health_check_test，未触碰开发库 health_check。");
        notes.add("5,000 名学生 = 80 个常规班 × 50 人 + 1 个大班 × 1,000 人；每班 DEMO + GB 两个当前发布批次，共 10,000 条 current published tests。");
        notes.add("每条 current published test 含 run50/jump 两条 results（共 20,000 行）；GB 的其余单项（bmi 等）在夹具中为缺测，用于同时覆盖 n=0/missing 的聚合路径。");
        notes.add("400 条 PENDING 免测不减少 validPublished；无 APPROVED 免测，因此各规则版本有效样本为 5,000。");
        notes.add("10,000 条 reports（7,000 COMPLETED / 1,000 FALLBACK / 1,000 PENDING / 1,000 SUPERSEDED）与 10,000 条 ext_ai_audit_log（6,000 LLM_CALL / 3,000 FALLBACK_RULE / 500 CONFLICT_DETECTED / 500 MANUAL_REVIEW）用于覆盖治理聚合查询。");
        notes.add("端到端延迟为 MockMvc 单线程顺序请求，含审计写入（每次请求 1~2 条 audit_logs）；mapper 查询耗时为直接调用生产 Mapper 方法，已 warmup 2 次。");
        notes.add("本机 Windows + MySQL 8.0 + Java 17 的实测值，不是生产 SLA；未开启 rewriteBatchedStatements，也未新增索引。");
        notes.add("夹具与测量可通过 -Dperf.iterations / -Dperf.warmup / -Dperf.queryIterations / -Dperf.report 复现。");

        String json = objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(report);
        if (!reportPath.isBlank()) {
            Path path = Path.of(reportPath);
            if (path.getParent() != null) {
                Files.createDirectories(path.getParent());
            }
            Files.writeString(path, json, StandardCharsets.UTF_8);
            System.out.println("[PERF] report written: " + path.toAbsolutePath());
        }
        System.out.printf("[PERF] worst p95=%.1fms target=%.0fms met=%s%n", worstP95, P95_LIMIT_MS, worstP95 <= P95_LIMIT_MS);
        assertThat(worstP95).as("admin/teacher 统计接口 p95 应 ≤ 1000ms").isLessThanOrEqualTo(P95_LIMIT_MS);
    }

    // ------------------------------------------------------------------
    // 夹具
    // ------------------------------------------------------------------

    private void seedFixture() {
        String[] years = {"2022-2023", "2023-2024", "2024-2025", "2025-2026"};
        String[] majors = {"计算机科学与技术", "体育教育", "临床医学", "工商管理"};

        List<Object[]> classes = new ArrayList<>(TOTAL_CLASSES);
        List<Object[]> batches = new ArrayList<>(TOTAL_BATCHES);
        for (int classId = 1; classId <= TOTAL_CLASSES; classId++) {
            String year = years[(classId - 1) % years.length];
            String major = majors[(classId - 1) % majors.length];
            classes.add(new Object[]{classId, "2026级 仿真班 " + classId, year, major, "DEMO"});
            batches.add(new Object[]{classId, classId, "2026 秋季 DEMO 仿真批次 C" + classId, TERM, demoRuleSetId, "DEMO"});
            batches.add(new Object[]{1000 + classId, classId, "2026 秋季 GB 仿真批次 C" + classId, TERM, gbRuleSetId, "FORMAL"});
        }
        jdbcTemplate.batchUpdate("INSERT INTO classes(id, name, academic_year, major, group_code) VALUES (?, ?, ?, ?, ?)", classes);
        jdbcTemplate.batchUpdate("INSERT INTO batches(id, class_id, name, term, rule_set_id, mode, status, created_by) " +
                "VALUES (?, ?, ?, ?, ?, ?, 'OPEN', 2)", batches);

        List<Object[]> users = new ArrayList<>(TOTAL_STUDENTS);
        List<Object[]> members = new ArrayList<>(TOTAL_STUDENTS + 2);
        List<Object[]> tests = new ArrayList<>(TOTAL_TESTS);
        List<Object[]> results = new ArrayList<>(TOTAL_RESULTS);
        for (int idx = 0; idx < TOTAL_STUDENTS; idx++) {
            int studentId = FIRST_STUDENT_ID + idx;
            int classId;
            if (idx < REGULAR_CLASS_COUNT * REGULAR_CLASS_SIZE) {
                classId = 1 + idx / REGULAR_CLASS_SIZE;
            } else {
                classId = LARGE_CLASS_ID;
            }
            String sex = idx % 2 == 0 ? "MALE" : "FEMALE";
            String grade = "UG" + (1 + idx % 4);
            users.add(new Object[]{studentId, String.format("perf_stu_%04d", idx + 1), DEMO_PASSWORD_HASH,
                    String.format("仿真学生%04d", idx + 1), sex, grade, "STUDENT", 1});
            members.add(new Object[]{classId, studentId, "STUDENT"});

            // DEMO 当前发布成绩（无等级）
            int demoTestId = DEMO_TEST_ID_BASE + idx;
            int demoTotal = 60 + idx % 41; // 60..100
            tests.add(new Object[]{demoTestId, classId, studentId, "DEMO", demoRuleSetId,
                    BigDecimal.valueOf(demoTotal).setScale(1, RoundingMode.UNNECESSARY), null});
            addResults(results, demoTestId, idx, 60 + idx % 41, 70 + (idx * 3) % 31);

            // GB 当前发布成绩（有等级，总分 20..120）
            int gbTestId = GB_TEST_ID_BASE + idx;
            int gbTotal = 20 + (idx * 7) % 101; // 20..120
            String gbGroup = grade + "_" + ("MALE".equals(sex) ? "M" : "F");
            tests.add(new Object[]{gbTestId, 1000 + classId, studentId, gbGroup, gbRuleSetId,
                    BigDecimal.valueOf(gbTotal).setScale(1, RoundingMode.UNNECESSARY), gradeOf(gbTotal)});
            addResults(results, gbTestId, idx, 60 + (idx * 5) % 41, 70 + (idx * 7) % 31);
        }
        // teacher1 授权常规班 1 与大班 81，用于 teacher batch 基准（管理员亦可访问）。
        members.add(new Object[]{1, 2L, "TEACHER"});
        members.add(new Object[]{LARGE_CLASS_ID, 2L, "TEACHER"});

        jdbcTemplate.batchUpdate("INSERT INTO users(id, login, password_hash, display_name, sex, grade, role, enabled) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)", users);
        jdbcTemplate.batchUpdate("INSERT INTO members(class_id, user_id, role_in_class) VALUES (?, ?, ?)", members);
        jdbcTemplate.batchUpdate("INSERT INTO tests(id, batch_id, student_id, revision, group_code, rule_set_id, " +
                "status, attempt_type, total, bonus_points, grade, is_current, created_by, published_by, published_at) " +
                "VALUES (?, ?, ?, 1, ?, ?, 'PUBLISHED', 'REGULAR', ?, 0, ?, 1, 2, 2, NOW(3))", tests);
        jdbcTemplate.batchUpdate("INSERT INTO results(test_id, item_code, value, unit, points) VALUES (?, ?, ?, ?, ?)", results);

        // PENDING 免测：常规班每批 2 人、大班每批 40 人，共 80×2×2 + 40×2 = 400；不影响 validPublished。
        List<Object[]> exemptions = new ArrayList<>(TOTAL_PENDING_EXEMPTIONS);
        for (int classId = 1; classId <= TOTAL_CLASSES; classId++) {
            int pending = classId == LARGE_CLASS_ID ? 40 : 2;
            int idxStart = classId == LARGE_CLASS_ID
                    ? REGULAR_CLASS_COUNT * REGULAR_CLASS_SIZE
                    : (classId - 1) * REGULAR_CLASS_SIZE;
            for (int i = 0; i < pending; i++) {
                long studentId = FIRST_STUDENT_ID + idxStart + i;
                exemptions.add(new Object[]{classId, studentId, "性能基准待审核免测（合成）", studentId});
                exemptions.add(new Object[]{1000 + classId, studentId, "性能基准待审核免测（合成）", studentId});
            }
        }
        jdbcTemplate.batchUpdate("INSERT INTO exemptions(batch_id, student_id, reason, status, applied_by) " +
                "VALUES (?, ?, ?, 'PENDING', ?)", exemptions);

        // 报告与 AI 审计：每个当前发布成绩一条报告；按 10/20 周期分布状态与事件类型。
        List<Object[]> reports = new ArrayList<>(TOTAL_REPORTS);
        String[] reportStatuses = {"COMPLETED", "FALLBACK", "PENDING", "SUPERSEDED"};
        for (int i = 0; i < TOTAL_REPORTS; i++) {
            int mod = i % 10;
            String status = mod <= 6 ? "COMPLETED" : reportStatuses[1 + (mod - 7)];
            reports.add(new Object[]{DEMO_TEST_ID_BASE + i, status});
        }
        jdbcTemplate.batchUpdate("INSERT INTO reports(test_id, model_name, prompt_version, status, content, created_by) " +
                "VALUES (?, 'template-v1', 'v1', ?, NULL, 2)", reports);

        List<Object[]> simpleAiRows = new ArrayList<>(9000);
        List<Object[]> conflictRows = new ArrayList<>(500);
        List<Object[]> manualRows = new ArrayList<>(500);
        for (int i = 0; i < TOTAL_AI_AUDIT; i++) {
            int mod = i % 20;
            if (mod <= 11) {
                simpleAiRows.add(new Object[]{"LLM_CALL"});
            } else if (mod <= 17) {
                simpleAiRows.add(new Object[]{"FALLBACK_RULE"});
            } else if (mod == 18) {
                conflictRows.add(new Object[]{"{\"marker\":\"perf-conflict-" + i + "\"}"});
            } else {
                manualRows.add(new Object[]{"perf-review-comment-" + i});
            }
        }
        jdbcTemplate.batchUpdate("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, " +
                "actual_model_version, prompt_version) VALUES (NULL, ?, 'deepseek', 'deepseek-flash', 'v1')", simpleAiRows);
        jdbcTemplate.batchUpdate("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, " +
                "actual_model_version, prompt_version, conflict_detail) " +
                "VALUES (NULL, 'CONFLICT_DETECTED', 'deepseek', 'deepseek-flash', 'v1', ?)", conflictRows);
        jdbcTemplate.batchUpdate("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, " +
                "actual_model_version, prompt_version, reviewer_id, reviewer_name, review_action, review_comment) " +
                "VALUES (NULL, 'MANUAL_REVIEW', 'deepseek', 'deepseek-flash', 'v1', 1, '系统管理员', 'APPROVE', ?)",
                manualRows);
    }

    private void addResults(List<Object[]> results, int testId, int idx, int run50Points, int jumpPoints) {
        results.add(new Object[]{testId, "run50", new BigDecimal("8.50"), "s",
                BigDecimal.valueOf(run50Points).setScale(2, RoundingMode.UNNECESSARY)});
        results.add(new Object[]{testId, "jump", new BigDecimal("205.00"), "cm",
                BigDecimal.valueOf(jumpPoints).setScale(2, RoundingMode.UNNECESSARY)});
    }

    private String gradeOf(int total) {
        if (total >= 90) {
            return "优秀";
        }
        if (total >= 80) {
            return "良好";
        }
        if (total >= 60) {
            return "及格";
        }
        return "不及格";
    }

    private void analyzeTables() {
        try {
            jdbcTemplate.execute("ANALYZE TABLE tests, results, reports, ext_ai_audit_log, exemptions, " +
                    "members, batches, classes, users");
        } catch (RuntimeException ex) {
            System.out.println("[PERF] ANALYZE TABLE skipped: " + ex.getMessage());
        }
    }

    // ------------------------------------------------------------------
    // Mapper 查询耗时
    // ------------------------------------------------------------------

    private void collectMapperTimings(ArrayNode target) {
        List<Long> gbBatchIds = analyticsMapper.findLatestBatches(gbRuleSetId, null, null).stream()
                .map(AnalyticsBatchRef::batchId).toList();
        List<Long> demoBatchIds = analyticsMapper.findLatestBatches(demoRuleSetId, null, null).stream()
                .map(AnalyticsBatchRef::batchId).toList();
        assertThat(gbBatchIds).hasSize(TOTAL_CLASSES);
        assertThat(demoBatchIds).hasSize(TOTAL_CLASSES);

        RuleLevelInfo gbLevel = ruleLevelService.describe(ruleSetMapper.findById(gbRuleSetId));
        BigDecimal pass = ruleLevelService.threshold(gbLevel, "及格", "合格");
        BigDecimal good = ruleLevelService.threshold(gbLevel, "良好");
        BigDecimal excellent = ruleLevelService.threshold(gbLevel, "优秀");
        assertThat(pass).isEqualByComparingTo("60");
        assertThat(good).isEqualByComparingTo("80");
        assertThat(excellent).isEqualByComparingTo("90");

        addQueryTimings(target, "admin-overview:GB:CLASS", List.of(
                new QueryTiming("findLatestBatches", () -> analyticsMapper.findLatestBatches(gbRuleSetId, null, null)),
                new QueryTiming("findGroupStats(CLASS)", () -> analyticsMapper.findGroupStats(gbBatchIds, "CLASS", pass, good, excellent)),
                new QueryTiming("findGradeCounts", () -> analyticsMapper.findGradeCounts(gbBatchIds)),
                new QueryTiming("findScoreBuckets", () -> analyticsMapper.findScoreBuckets(gbBatchIds)),
                new QueryTiming("findItemStats", () -> analyticsMapper.findItemStats(gbBatchIds)),
                new QueryTiming("findRuleSetCoverage", () -> analyticsMapper.findRuleSetCoverage()),
                new QueryTiming("findReportStatusCounts", () -> analyticsMapper.findReportStatusCounts()),
                new QueryTiming("findAiEventCounts", () -> analyticsMapper.findAiEventCounts()),
                new QueryTiming("classMapper.findAll", () -> classMapper.findAll()),
                new QueryTiming("ruleSetMapper.findAll", () -> ruleSetMapper.findAll()),
                new QueryTiming("batchMapper.findAll", () -> batchMapper.findAll())
        ));
        addQueryTimings(target, "admin-overview:DEMO:CLASS", List.of(
                new QueryTiming("findLatestBatches", () -> analyticsMapper.findLatestBatches(demoRuleSetId, null, null)),
                new QueryTiming("findGroupStats(CLASS)", () -> analyticsMapper.findGroupStats(demoBatchIds, "CLASS", null, null, null)),
                new QueryTiming("findScoreBuckets", () -> analyticsMapper.findScoreBuckets(demoBatchIds)),
                new QueryTiming("findItemStats", () -> analyticsMapper.findItemStats(demoBatchIds)),
                new QueryTiming("findRuleSetCoverage", () -> analyticsMapper.findRuleSetCoverage()),
                new QueryTiming("findReportStatusCounts", () -> analyticsMapper.findReportStatusCounts()),
                new QueryTiming("findAiEventCounts", () -> analyticsMapper.findAiEventCounts()),
                new QueryTiming("classMapper.findAll", () -> classMapper.findAll()),
                new QueryTiming("ruleSetMapper.findAll", () -> ruleSetMapper.findAll()),
                new QueryTiming("batchMapper.findAll", () -> batchMapper.findAll())
        ));
        List<Long> largeBatchIds = List.of(1081L);
        addQueryTimings(target, "teacher-batch:GB:large-class(1000)", List.of(
                new QueryTiming("batchMapper.findById", () -> batchMapper.findById(1081L)),
                new QueryTiming("classMapper.findById", () -> classMapper.findById(81L)),
                new QueryTiming("ruleSetMapper.findById", () -> ruleSetMapper.findById(gbRuleSetId)),
                new QueryTiming("findGroupStats(CLASS)", () -> analyticsMapper.findGroupStats(largeBatchIds, "CLASS", pass, good, excellent)),
                new QueryTiming("findGradeCounts", () -> analyticsMapper.findGradeCounts(largeBatchIds)),
                new QueryTiming("findScoreBuckets", () -> analyticsMapper.findScoreBuckets(largeBatchIds)),
                new QueryTiming("findItemStats", () -> analyticsMapper.findItemStats(largeBatchIds))
        ));
        List<Long> regularBatchIds = List.of(1L);
        addQueryTimings(target, "teacher-batch:DEMO:regular-class(50)", List.of(
                new QueryTiming("batchMapper.findById", () -> batchMapper.findById(1L)),
                new QueryTiming("classMapper.findById", () -> classMapper.findById(1L)),
                new QueryTiming("ruleSetMapper.findById", () -> ruleSetMapper.findById(demoRuleSetId)),
                new QueryTiming("findGroupStats(CLASS)", () -> analyticsMapper.findGroupStats(regularBatchIds, "CLASS", null, null, null)),
                new QueryTiming("findScoreBuckets", () -> analyticsMapper.findScoreBuckets(regularBatchIds)),
                new QueryTiming("findItemStats", () -> analyticsMapper.findItemStats(regularBatchIds))
        ));
    }

    private void addQueryTimings(ArrayNode target, String scenario, List<QueryTiming> timings) {
        for (QueryTiming timing : timings) {
            for (int i = 0; i < 2; i++) {
                timing.action().run();
            }
            double[] samples = new double[queryIterations];
            for (int i = 0; i < queryIterations; i++) {
                long start = System.nanoTime();
                timing.action().run();
                samples[i] = (System.nanoTime() - start) / 1_000_000.0;
            }
            ObjectNode row = statsNode(samples);
            row.put("scenario", scenario);
            row.put("query", timing.name());
            target.add(row);
        }
    }

    // ------------------------------------------------------------------
    // 通用辅助
    // ------------------------------------------------------------------

    private ObjectNode statsNode(double[] samples) {
        double[] sorted = samples.clone();
        Arrays.sort(sorted);
        int n = sorted.length;
        double p50 = sorted[Math.max(0, (int) Math.ceil(0.50 * n) - 1)];
        double p95 = sorted[Math.max(0, (int) Math.ceil(0.95 * n) - 1)];
        double avg = Arrays.stream(samples).average().orElse(0.0);
        ObjectNode node = objectMapper.createObjectNode();
        node.put("iterations", n);
        node.put("minMs", round3(sorted[0]));
        node.put("p50Ms", round3(p50));
        node.put("p95Ms", round3(p95));
        node.put("maxMs", round3(sorted[n - 1]));
        node.put("avgMs", round3(avg));
        ArrayNode sampleArray = node.putArray("samplesMs");
        for (double value : samples) {
            sampleArray.add(round3(value));
        }
        return node;
    }

    private double round3(double value) {
        return Math.round(value * 1000.0) / 1000.0;
    }

    private long queryLong(String sql, Object... args) {
        Long value = jdbcTemplate.queryForObject(sql, Long.class, args);
        return value == null ? 0L : value;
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
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .path("token").asText();
    }
}
