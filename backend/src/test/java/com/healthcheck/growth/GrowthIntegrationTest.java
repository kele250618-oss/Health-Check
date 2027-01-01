package com.healthcheck.growth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.report.ModelRouteRegistry;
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
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/**
 * 综合提升平台端到端接口验收（真实 MySQL 独立测试库 health_check_test + Flyway clean/migrate + MockMvc）。
 * 覆盖 P0~P6 的 A1~A10 验收口径：画像/模拟、计划预览确认、打卡决策与暂停恢复、食堂搭配、周报复核与班级汇总、越权与授权撤回。
 * 所有账号、姓名与成绩均为虚构测试夹具；绝不触碰开发库。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {"app.growth.enabled=true"})
@Import(GrowthIntegrationTest.FixedClockConfig.class)
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class GrowthIntegrationTest {

    private static final String CSRF = "X-XSRF-TOKEN";
    private static final String GROWTH = "/api/v1/growth";
    private static final String WEEK = "2026-12-21";
    private static final String DEMO_PASSWORD = "Demo@1234";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private Clock clock;
    @Autowired
    private ModelRouteRegistry routeRegistry;

    private Session admin, teacher1, teacher2, studentA, studentB, studentC;

    private long planAId, planBId, planCId;
    private long sessionA1, sessionA2, sessionA3;
    private long resumeAdj1Id, resumeAdj2Id;
    private long reviewAId;
    private String previewC1, previewC2;
    private String templateCode = "TEST_TMPL";

    /**
     * 将“今天”固定在测试周（2026-12-21 ~ 12-27）内的 12-25（周五）：
     * 周报统计、课次到期、改期与未来周校验都依赖 {@code LocalDate.now(clock)}。
     * 若使用真实系统时钟，日期越过 12-26 后 A3 课次（12-27）也会“到期”，
     * 使 A8/A9 的 dueSessions 由 2 变为 3，并连锁导致 A6 的“数据版本”断言失败。
     */
    @TestConfiguration
    static class FixedClockConfig {
        @Bean
        @Primary
        Clock fixedClock() {
            return Clock.fixed(Instant.parse("2026-12-25T04:00:00Z"), ZoneId.of("Asia/Shanghai"));
        }
    }

    // =====================================================================
    // 会话与请求工具
    // =====================================================================
    private record Session(MockHttpSession session, String csrf) {
    }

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
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return body(result).get("token").asText();
    }

    private Session login(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", DEMO_PASSWORD)))).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s", login).isEqualTo(200);
        MockHttpSession authed = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(authed, fetchCsrf(authed));
    }

    private MvcResult doGet(Session s, String path) throws Exception {
        return mockMvc.perform(get(path).session(s.session)).andReturn();
    }

    private MvcResult doPost(Session s, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder b = post(path).session(s.session).header(CSRF, s.csrf);
        if (payload != null) {
            b.contentType(MediaType.APPLICATION_JSON).content(json(payload));
        }
        return mockMvc.perform(b).andReturn();
    }

    private MvcResult doPut(Session s, String path, Object payload) throws Exception {
        return mockMvc.perform(put(path).session(s.session).header(CSRF, s.csrf)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload))).andReturn();
    }

    private JsonNode expectOk(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus()).as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);
        return body(r);
    }

    private JsonNode expectError(MvcResult r, int status, String code) throws Exception {
        assertThat(r.getResponse().getStatus()).as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(status);
        JsonNode node = body(r);
        assertThat(node.path("code").asText()).isEqualTo(code);
        return node;
    }

    // =====================================================================
    // 夹具：两名（及以上）虚构学生、授权/未授权教师、两个可比批次、一个不可比批次
    // =====================================================================
    @BeforeAll
    void resetAndSeed() throws Exception {
        flyway.clean();
        flyway.migrate();

        jdbc.update("INSERT INTO batches (id, class_id, name, term, rule_set_id, mode, status, created_by) VALUES " +
                "(2, 1, '2026 年秋季学期模拟体测（第二次）', '2026-2027 学年第一学期', 1, 'DEMO', 'OPEN', 2), " +
                "(3, 1, '2026 年秋季学期模拟体测（校际对照）', '2026-2027 学年第一学期', 1, 'DEMO', 'OPEN', 2)");

        // 学生甲：批次1(可比基准) 8.40/190=80.0 → 批次2(可比) 8.00/205=86.0 → 批次3(不可比分组) 8.20/195=80.0
        publishTest(101, 1, 4, 1, "DEMO", "8.40", "190", "2026-11-01 10:00:00");
        publishTest(102, 2, 4, 1, "DEMO", "8.00", "205", "2026-11-15 10:00:00");
        publishTest(103, 3, 4, 1, "GROUP_X", "8.20", "195", "2026-12-01 10:00:00");
        // 学生乙：同档进步 8.40→8.10（快 0.30 秒、分差 0），跳远 190→195（增加 5 cm、分差 0）
        publishTest(104, 1, 5, 1, "DEMO", "8.40", "190", "2026-11-10 10:00:00");
        publishTest(105, 2, 5, 1, "DEMO", "8.10", "195", "2026-11-20 10:00:00");
        // 学生丙：批次2 9.20/175=70.0
        publishTest(106, 2, 6, 1, "DEMO", "9.20", "175", "2026-11-21 10:00:00");

        admin = login("admin");
        teacher1 = login("teacher1");
        teacher2 = login("teacher2");
        studentA = login("student_a");
        studentB = login("student_b");
        studentC = login("student_c");
    }

    private void publishTest(long id, long batchId, long studentId, int revision, String group, String run50, String jump, String publishedAt) {
        BigDecimal r50 = new BigDecimal(run50);
        BigDecimal jp = new BigDecimal(jump);
        int r50Rule = r50.compareTo(new BigDecimal("8.00")) < 0 ? 1 : (r50.compareTo(new BigDecimal("9.00")) < 0 ? 2 : 3);
        BigDecimal r50Pts = r50Rule == 1 ? new BigDecimal("90.00") : (r50Rule == 2 ? new BigDecimal("80.00") : new BigDecimal("70.00"));
        int jpRule = jp.compareTo(new BigDecimal("180")) < 0 ? 4 : (jp.compareTo(new BigDecimal("200")) < 0 ? 5 : 6);
        BigDecimal jpPts = jpRule == 4 ? new BigDecimal("70.00") : (jpRule == 5 ? new BigDecimal("80.00") : new BigDecimal("90.00"));
        BigDecimal total = r50Pts.multiply(new BigDecimal("0.40")).add(jpPts.multiply(new BigDecimal("0.60"))).setScale(1, RoundingMode.HALF_UP);
        jdbc.update("INSERT INTO tests (id, batch_id, student_id, revision, group_code, rule_set_id, status, attempt_type, total, " +
                        "bonus_points, grade, is_current, scored_at, published_at) VALUES (?,?,?,?,?,1,'PUBLISHED','REGULAR',?,0,'测试等级',1,?,?)",
                id, batchId, studentId, revision, group, total, publishedAt, publishedAt);
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) VALUES (?,?,?,?,?,?,?)",
                id, "run50", r50, "s", r50Rule, r50Pts, r50Pts.multiply(new BigDecimal("0.40")).setScale(4, RoundingMode.HALF_UP));
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) VALUES (?,?,?,?,?,?,?)",
                id, "jump", jp, "cm", jpRule, jpPts, jpPts.multiply(new BigDecimal("0.6000")).setScale(4, RoundingMode.HALF_UP));
    }

    private Map<String, Object> previewReq(int targetSessions) {
        Map<String, Object> m = map("focus", "run50", "days", List.of(2, 4, 6), "slot", "EVENING", "maxMinutes", 20,
                "equipment", List.of(), "venue", "TRACK", "targetSessions", targetSessions);
        return m;
    }

    // =====================================================================
    // P0：开关状态、分用途授权与服务端拦截
    // =====================================================================
    @Test
    @Order(1)
    @DisplayName("P0：功能开关开启；未授权时画像/计划/选餐均返回 403 CONSENT_REQUIRED")
    void p0_consentGate() throws Exception {
        JsonNode status = expectOk(doGet(studentA, GROWTH + "/status"));
        assertThat(status.path("enabled").asBoolean()).isTrue();
        assertThat(status.path("growthModuleVisible").asBoolean()).isTrue();
        assertThat(status.path("consents")).hasSize(4);
        assertThat(status.path("consents")).allMatch(c -> "NOT_GRANTED".equals(c.path("status").asText()));

        expectError(doGet(studentA, GROWTH + "/me/profile"), 403, "CONSENT_REQUIRED");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", previewReq(2)), 403, "CONSENT_REQUIRED");
        expectError(doPost(studentA, GROWTH + "/me/meals/recommend",
                map("mealType", "LUNCH", "budgetCents", 1000)), 403, "CONSENT_REQUIRED");

        // 未知用途拒绝
        expectError(doPost(studentA, GROWTH + "/me/consents/UNKNOWN/grant", map("version", "v1")), 422, "INVALID_PURPOSE");
        // 授权三种用途
        for (String p : List.of("PROFILE", "TRAINING", "NUTRITION")) {
            JsonNode c = expectOk(doPost(studentA, GROWTH + "/me/consents/" + p + "/grant", map("version", "v1")));
            assertThat(c.path("status").asText()).isEqualTo("ACTIVE");
            expectOk(doPost(studentB, GROWTH + "/me/consents/" + p + "/grant", map("version", "v1")));
            expectOk(doPost(studentC, GROWTH + "/me/consents/" + p + "/grant", map("version", "v1")));
        }
        // 角色边界：教师不能调用学生端，学生不能调用教师端
        expectError(doGet(teacher1, GROWTH + "/me/profile"), 403, "FORBIDDEN");
        expectError(doGet(studentA, GROWTH + "/teacher/templates"), 403, "FORBIDDEN");
        // 未授权教师（teacher2 不在班级 1 的教师名单中）不能查看班级调整/汇总
        expectError(doGet(teacher2, GROWTH + "/teacher/adjustments?classId=1&status=PENDING"), 403, "CLASS_FORBIDDEN");
    }

    // =====================================================================
    // P1：画像、目标模拟与维度口径（A1/A2/A3）
    // =====================================================================
    @Test
    @Order(2)
    @DisplayName("A1：8.00/205 → 86.0；模拟 7.99 → 90.0，差 +4.0，且不落库")
    void a1_simulationCrossBand() throws Exception {
        JsonNode profile = expectOk(doGet(studentA, GROWTH + "/me/profile?testId=102"));
        assertThat(profile.path("total").decimalValue()).isEqualByComparingTo("86.0");
        assertThat(profile.path("batchName").asText()).contains("第二次");

        JsonNode sim = expectOk(doPost(studentA, GROWTH + "/me/profile/simulate",
                map("testId", 102, "itemCode", "run50", "value", 7.99)));
        assertThat(sim.path("fromValue").decimalValue()).isEqualByComparingTo("8.00");
        assertThat(sim.path("toValue").decimalValue()).isEqualByComparingTo("7.99");
        assertThat(sim.path("beforePoints").decimalValue()).isEqualByComparingTo("80");
        assertThat(sim.path("afterPoints").decimalValue()).isEqualByComparingTo("90");
        assertThat(sim.path("beforeTotal").decimalValue()).isEqualByComparingTo("86.0");
        assertThat(sim.path("afterTotal").decimalValue()).isEqualByComparingTo("90.0");
        assertThat(sim.path("totalDelta").decimalValue()).isEqualByComparingTo("4.0");
        assertThat(sim.path("persisted").asBoolean()).isFalse();
        assertThat(sim.path("notes").toString()).contains("不写回成绩、报告或历史记录").contains("8.00 秒档需填 7.99 秒");

        // 未落库：数据库原始值与总分不变
        assertThat(jdbc.queryForObject("SELECT value FROM results WHERE test_id=102 AND item_code='run50'", BigDecimal.class))
                .isEqualByComparingTo("8.00");
        assertThat(jdbc.queryForObject("SELECT total FROM tests WHERE id=102", BigDecimal.class)).isEqualByComparingTo("86.0");

        // 同档模拟：8.00 → 8.50 仍 80 分、总分不变；目标仍落在同一评分区间
        JsonNode sameBand = expectOk(doPost(studentA, GROWTH + "/me/profile/simulate",
                map("testId", 102, "itemCode", "run50", "value", 8.50)));
        assertThat(sameBand.path("afterPoints").decimalValue()).isEqualByComparingTo("80");
        assertThat(sameBand.path("totalDelta").decimalValue()).isEqualByComparingTo("0");
        assertThat(sameBand.path("notes").toString()).contains("同一评分区间");
    }

    @Test
    @Order(3)
    @DisplayName("A2：同档 8.40→8.10 显示快 0.30 秒、分差 0；跳远 190→195 增加 5 cm")
    void a2_sameBandAndJumpChange() throws Exception {
        JsonNode profileB = expectOk(doGet(studentB, GROWTH + "/me/profile?testId=105"));
        assertThat(profileB.path("baselineComparable").asBoolean()).isTrue();
        JsonNode run50 = null, jump = null;
        for (JsonNode c : profileB.path("changes")) {
            if ("run50".equals(c.path("itemCode").asText())) run50 = c;
            if ("jump".equals(c.path("itemCode").asText())) jump = c;
        }
        assertThat(run50).isNotNull();
        assertThat(run50.path("rawChangeText").asText()).isEqualTo("快 0.30 秒");
        assertThat(run50.path("pointsDelta").decimalValue()).isEqualByComparingTo("0");
        assertThat(run50.path("pointsChangeText").asText()).contains("同档，得分不变");
        assertThat(jump).isNotNull();
        assertThat(jump.path("rawChangeText").asText()).isEqualTo("增加 5 cm");
        assertThat(jump.path("pointsDelta").decimalValue()).isEqualByComparingTo("0");

        // 跨档：学生甲 8.40/190 → 8.00/205 显示快 0.40 秒（分差 0）与增加 15 cm（+10 分）
        JsonNode profileA = expectOk(doGet(studentA, GROWTH + "/me/profile?testId=102"));
        JsonNode aRun = null, aJump = null;
        for (JsonNode c : profileA.path("changes")) {
            if ("run50".equals(c.path("itemCode").asText())) aRun = c;
            if ("jump".equals(c.path("itemCode").asText())) aJump = c;
        }
        assertThat(aRun.path("rawChangeText").asText()).isEqualTo("快 0.40 秒");
        assertThat(aRun.path("pointsDelta").decimalValue()).isEqualByComparingTo("0");
        assertThat(aJump.path("rawChangeText").asText()).isEqualTo("增加 15 cm");
        assertThat(aJump.path("pointsDelta").decimalValue()).isEqualByComparingTo("10.0");
    }

    @Test
    @Order(4)
    @DisplayName("A3：仅速度/爆发力已测，耐力柔韧力量显示未测；不可比不画变化；越权 403")
    void a3_dimensionsNonComparableAndForbidden() throws Exception {
        JsonNode profile = expectOk(doGet(studentA, GROWTH + "/me/profile?testId=102"));
        Map<String, JsonNode> dims = new LinkedHashMap<>();
        profile.path("dimensions").forEach(d -> dims.put(d.path("code").asText(), d));
        assertThat(dims.keySet()).containsExactly("SPEED", "EXPLOSIVE", "ENDURANCE", "FLEXIBILITY", "STRENGTH");
        assertThat(dims.get("SPEED").path("status").asText()).isEqualTo("MEASURED");
        assertThat(dims.get("EXPLOSIVE").path("status").asText()).isEqualTo("MEASURED");
        for (String code : List.of("ENDURANCE", "FLEXIBILITY", "STRENGTH")) {
            assertThat(dims.get(code).path("status").asText()).isEqualTo("UNTESTED");
            assertThat(dims.get(code).path("statusLabel").asText()).isEqualTo("未测");
            assertThat(dims.get(code).path("configuredItems").asInt()).isPositive();
            assertThat(dims.get(code).path("measuredItems").asInt()).isZero();
            assertThat(dims.get(code).path("note").asText()).contains("未测").contains("不参与");
        }
        // 身体形态单列，不参与优势/关注排名
        assertThat(profile.path("bodyDimensions")).hasSize(1);
        assertThat(profile.path("bodyDimensions").get(0).path("code").asText()).isEqualTo("BODY");
        assertThat(profile.path("bodyDimensions").get(0).path("note").asText()).contains("单列");
        List<String> ranked = new ArrayList<>();
        profile.path("strengthItems").forEach(n -> ranked.add(n.path("itemCode").asText()));
        profile.path("focusCandidates").forEach(n -> ranked.add(n.path("itemCode").asText()));
        assertThat(ranked).contains("run50", "jump").doesNotContain("bmi");

        // 不可比批次：不显示变化（即使同名学生存在其他批次成绩）
        JsonNode nonComparable = expectOk(doGet(studentA, GROWTH + "/me/profile?testId=103"));
        assertThat(nonComparable.path("baselineComparable").asBoolean()).isFalse();
        assertThat(nonComparable.path("changes")).isEmpty();
        assertThat(nonComparable.path("baselineNote").asText()).contains("不显示变化");

        // 甲请求乙的成绩：403；请求他人模拟：403
        expectError(doGet(studentB, GROWTH + "/me/profile?testId=102"), 403, "FORBIDDEN");
        expectError(doPost(studentB, GROWTH + "/me/profile/simulate", map("testId", 102, "itemCode", "run50", "value", 7.9)),
                403, "FORBIDDEN");
        // 未测量项目不能模拟；非法精度
        expectError(doPost(studentA, GROWTH + "/me/profile/simulate", map("testId", 102, "itemCode", "run1000", "value", 240)),
                422, "SIMULATION_NOT_ALLOWED");
        expectError(doPost(studentA, GROWTH + "/me/profile/simulate", map("testId", 102, "itemCode", "run50", "value", 7.991)),
                422, "VALIDATION_ERROR");
        // 公开的体测成绩比较接口仍可用（原功能不受影响）
        expectOk(doGet(studentA, "/api/v1/me/comparison?baseTestId=101&otherTestId=102"));
    }

    // =====================================================================
    // P4：食堂搭配（A7，接口级）
    // =====================================================================
    @Test
    @Order(5)
    @DisplayName("A7（接口）：价格调整为 2/3/4/5 元；10 元可行、9 元无解；豆腐资料缺失且声明过敏无解；忌口不写日志")
    void a7_mealApi() throws Exception {
        // 食堂供应由 V4 迁移在本次测试迁移时以 CURDATE() 写入（今日与明日各一组）；直接取 A7 要调整的
        // 今日午餐供应（offer 6）的落库日期，避免依赖真实系统时钟或误取明日的 MAX(offer_date)。
        String today = jdbc.queryForObject(
                "SELECT DATE_FORMAT(offer_date, '%Y-%m-%d') FROM meal_offers WHERE id = 6", String.class);
        assertThat(today).isNotBlank();
        // 管理员调整今日午餐供应价格：米饭 2 元(offer 6)、青菜 3 元(offer 7)、鸡蛋 4 元(offer 10)、豆腐 5 元(offer 11)
        for (long offerId : List.of(6L, 7L, 10L, 11L)) {
            JsonNode offers = expectOk(doGet(admin, GROWTH + "/admin/offers?date=" + today + "&mealType=LUNCH"));
            int price = offerId == 6 ? 200 : offerId == 7 ? 300 : offerId == 10 ? 400 : 500;
            int lock = -1;
            for (JsonNode o : offers) {
                if (o.path("id").asLong() == offerId) lock = o.path("lockVersion").asInt();
            }
            assertThat(lock).isGreaterThanOrEqualTo(0);
            expectOk(doPut(admin, GROWTH + "/admin/offers/" + offerId, map("priceCents", price, "expectedLockVersion", lock)));
        }

        // 管理员把当日其余午餐供应标记为售罄，仅保留 米饭/青菜/鸡蛋/豆腐（对应 A7 场景）
        JsonNode lunchOffers = expectOk(doGet(admin, GROWTH + "/admin/offers?date=" + today + "&mealType=LUNCH"));
        for (JsonNode o : lunchOffers) {
            long id = o.path("id").asLong();
            if (id == 6 || id == 7 || id == 10 || id == 11) continue;
            expectOk(doPut(admin, GROWTH + "/admin/offers/" + id,
                    map("status", "SOLD_OUT", "expectedLockVersion", o.path("lockVersion").asInt())));
        }
        // 菜品档案的营养成分表随供应联表返回：米饭每份 200g → 232 千卡 / 蛋白质 5.2g / 脂肪 0.6g / 碳水 51.8g / 钠 2mg；未维护菜品为 null
        boolean sawRice = false;
        for (JsonNode o : lunchOffers) {
            long id = o.path("id").asLong();
            if (id == 6) {
                sawRice = true;
                assertThat(o.path("servingSizeG").asInt()).isEqualTo(200);
                assertThat(o.path("energyKcal").asDouble()).isEqualTo(232.0);
                assertThat(o.path("proteinG").asDouble()).isEqualTo(5.2);
                assertThat(o.path("fatG").asDouble()).isEqualTo(0.6);
                assertThat(o.path("carbG").asDouble()).isEqualTo(51.8);
                assertThat(o.path("sodiumMg").asDouble()).isEqualTo(2.0);
            }
            if (id == 17) {
                assertThat(o.path("energyKcal").isNull()).isTrue();
                assertThat(o.path("proteinG").isNull()).isTrue();
                assertThat(o.path("carbG").isNull()).isTrue();
            }
        }
        assertThat(sawRice).isTrue();

        long auditBefore = jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs", Long.class);
        JsonNode rec10 = expectOk(doPost(studentA, GROWTH + "/me/meals/recommend",
                map("date", today, "mealType", "LUNCH", "budgetCents", 1000, "allergens", List.of("EGG"))));
        assertThat(rec10.path("feasible").asBoolean()).isTrue();
        JsonNode top = rec10.path("combos").get(0);
        assertThat(top.path("totalPriceCents").asInt()).isEqualTo(1000);
        assertThat(top.path("totalPriceText").asText()).isEqualTo("10.00 元");
        List<String> dishes = new ArrayList<>();
        top.path("items").forEach(i -> dishes.add(i.path("dishCode").asText()));
        assertThat(dishes).containsExactlyInAnyOrder("D_RICE", "D_GREENS", "D_TOFU");
        // 推荐条目带菜品档案的每份营养成分表（未维护为 null，不猜测数值）
        for (JsonNode item : top.path("items")) {
            if ("D_RICE".equals(item.path("dishCode").asText())) {
                assertThat(item.path("nutrition").path("servingSizeG").asInt()).isEqualTo(200);
                assertThat(item.path("nutrition").path("energyKcal").asDouble()).isEqualTo(232.0);
                assertThat(item.path("nutrition").path("proteinG").asDouble()).isEqualTo(5.2);
            }
        }
        assertThat(rec10.path("excludedReasons").toString()).contains("含已声明过敏原：蛋类");
        assertThat(rec10.path("notices").toString()).contains("不保存").contains("不保证无过敏风险");
        // 推荐与筛选不写审计日志（忌口仅在本次请求使用）
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action LIKE 'GROWTH_MEAL%'", Long.class)).isZero();
        long auditAfter = jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs", Long.class);
        assertThat(auditAfter).isEqualTo(auditBefore);

        // 预算 9 元：无解
        JsonNode rec9 = expectOk(doPost(studentA, GROWTH + "/me/meals/recommend",
                map("date", today, "mealType", "LUNCH", "budgetCents", 900, "allergens", List.of("EGG"))));
        assertThat(rec9.path("feasible").asBoolean()).isFalse();
        assertThat(rec9.path("combos")).isEmpty();
        assertThat(rec9.path("message").asText()).contains("无法组成");

        // 管理员把豆腐改为「过敏原信息不完整」→ 同时声明蛋、豆过敏时无解
        JsonNode dish11 = expectOk(doPut(admin, GROWTH + "/admin/dishes/11", map("code", "D_TOFU", "name", "香煎豆腐",
                "stall", "轻食窗口", "foodGroup", "PROTEIN", "ingredients", "豆腐（大豆）", "allergens", List.of("SOY"),
                "allergenInfoComplete", false, "crossContact", "NONE", "enabled", true)));
        assertThat(dish11.path("allergenInfoComplete").asBoolean()).isFalse();
        JsonNode recUnknown = expectOk(doPost(studentA, GROWTH + "/me/meals/recommend",
                map("date", today, "mealType", "LUNCH", "budgetCents", 1000, "allergens", List.of("EGG", "SOY"))));
        assertThat(recUnknown.path("feasible").asBoolean()).isFalse();
        assertThat(recUnknown.path("missingGroups").toString()).contains("PROTEIN");
        assertThat(recUnknown.path("excludedReasons").toString()).contains("大豆");
        // 恢复完整资料
        expectOk(doPut(admin, GROWTH + "/admin/dishes/11", map("code", "D_TOFU", "name", "香煎豆腐",
                "stall", "轻食窗口", "foodGroup", "PROTEIN", "ingredients", "豆腐（大豆）", "allergens", List.of("SOY"),
                "allergenInfoComplete", true, "crossContact", "NONE", "enabled", true,
                "expectedLockVersion", dish11.path("lockVersion").asInt())));

        // 锁定两道换一道：保留米饭+青菜，把鸡蛋换成豆腐
        JsonNode swap = expectOk(doPost(studentA, GROWTH + "/me/meals/swap", map("date", today, "mealType", "LUNCH",
                "budgetCents", 1000, "allergens", List.of("EGG"), "lockedOfferIds", List.of(6, 7), "replaceOfferId", 10)));
        assertThat(swap.path("feasible").asBoolean()).isTrue();
        assertThat(swap.path("combo").path("totalPriceCents").asInt()).isEqualTo(1000);
        assertThat(swap.path("combo").path("items").toString()).contains("D_TOFU").doesNotContain("D_EGG");
        // 预算 9 元换菜无解
        JsonNode swapFail = expectOk(doPost(studentA, GROWTH + "/me/meals/swap", map("date", today, "mealType", "LUNCH",
                "budgetCents", 900, "allergens", List.of("EGG"), "lockedOfferIds", List.of(6, 7), "replaceOfferId", 10)));
        assertThat(swapFail.path("feasible").asBoolean()).isFalse();
        // 记录选择
        JsonNode sel = expectOk(doPost(studentA, GROWTH + "/me/meals/selections",
                map("date", today, "mealType", "LUNCH", "offerIds", List.of(6, 7, 11))));
        assertThat(sel.path("recorded").asBoolean()).isTrue();
        // 未授权角色不能维护菜品/供应：教师可读列表但不能新增菜品
        expectOk(doGet(teacher1, GROWTH + "/admin/dishes"));
        expectError(doPost(teacher1, GROWTH + "/admin/dishes", map("code", "D_X", "name", "测试菜", "stall", "测试",
                "foodGroup", "STAPLE", "ingredients", "大米", "allergens", List.of())), 403, "FORBIDDEN");
        // 菜品校验：复合菜需要至少两个基础食物组
        expectError(doPost(admin, GROWTH + "/admin/dishes", map("code", "D_BAD", "name", "测试复合菜", "stall", "测试",
                "foodGroup", "MIXED", "groupMapping", List.of("VEGETABLE"), "ingredients", "蔬菜", "allergens", List.of())),
                422, "VALIDATION_ERROR");
        // 营养成分表校验：只填部分指标 / 负数 / 超过 1 位小数均拒绝；完整维护后可保存并回读
        expectError(doPost(admin, GROWTH + "/admin/dishes", map("code", "D_NUTRI_BAD", "name", "营养校验菜", "stall", "测试",
                "foodGroup", "STAPLE", "ingredients", "大米", "allergens", List.of(), "servingSizeG", 100,
                "energyKcal", 100.0, "proteinG", 3.0, "fatG", 0.5)), 422, "VALIDATION_ERROR");
        expectError(doPost(admin, GROWTH + "/admin/dishes", map("code", "D_NUTRI_BAD", "name", "营养校验菜", "stall", "测试",
                "foodGroup", "STAPLE", "ingredients", "大米", "allergens", List.of(), "energyKcal", 100.0, "proteinG", -1.0,
                "fatG", 0.5, "carbG", 20.0)), 422, "VALIDATION_ERROR");
        expectError(doPost(admin, GROWTH + "/admin/dishes", map("code", "D_NUTRI_BAD", "name", "营养校验菜", "stall", "测试",
                "foodGroup", "STAPLE", "ingredients", "大米", "allergens", List.of(), "energyKcal", 100.0, "proteinG", 3.25,
                "fatG", 0.5, "carbG", 20.0)), 422, "VALIDATION_ERROR");
        JsonNode nutriDish = expectOk(doPost(admin, GROWTH + "/admin/dishes", map("code", "D_NUTRI_OK", "name", "营养维护菜",
                "stall", "测试窗口", "foodGroup", "STAPLE", "ingredients", "大米", "allergens", List.of(), "servingSizeG", 100,
                "energyKcal", 116.0, "proteinG", 2.6, "fatG", 0.3, "carbG", 25.9, "sodiumMg", 2.0)));
        assertThat(nutriDish.path("servingSizeG").asInt()).isEqualTo(100);
        assertThat(nutriDish.path("energyKcal").asDouble()).isEqualTo(116.0);
        assertThat(nutriDish.path("proteinG").asDouble()).isEqualTo(2.6);
        assertThat(nutriDish.path("fatG").asDouble()).isEqualTo(0.3);
        assertThat(nutriDish.path("carbG").asDouble()).isEqualTo(25.9);
        assertThat(nutriDish.path("sodiumMg").asDouble()).isEqualTo(2.0);
        // 不维护营养成分（全部留空）仍允许保存；钠单独填写则拒绝
        JsonNode noNutri = expectOk(doPost(admin, GROWTH + "/admin/dishes", map("code", "D_NUTRI_NONE", "name", "无营养数据菜",
                "stall", "测试窗口", "foodGroup", "VEGETABLE", "ingredients", "时令蔬菜", "allergens", List.of())));
        assertThat(noNutri.path("energyKcal").isNull()).isTrue();
        expectError(doPost(admin, GROWTH + "/admin/dishes", map("code", "D_NUTRI_BAD", "name", "营养校验菜", "stall", "测试",
                "foodGroup", "STAPLE", "ingredients", "大米", "allergens", List.of(), "sodiumMg", 10.0)), 422, "VALIDATION_ERROR");
    }

    // =====================================================================
    // P2：计划预览与确认（A4）
    // =====================================================================
    @Test
    @Order(6)
    @DisplayName("A4：仅周二周四（另排周六）、20 分钟、无器材 → 预览排除需器材/超时模板；确认幂等；同键异内容 409；重复计划 409")
    void a4_previewConfirmIdempotency() throws Exception {
        // 20 分钟上限、无器材、TRACK：预览 3 个时段（周二/周四/周六）
        JsonNode preview = expectOk(doPost(studentA, GROWTH + "/me/plans/preview", previewReq(3)));
        assertThat(preview.path("feasible").asBoolean()).isTrue();
        assertThat(preview.path("weekStart").asText()).isEqualTo(WEEK);
        JsonNode sessions = preview.path("sessions");
        assertThat(sessions).hasSize(3);
        assertThat(sessions.get(0).path("templateCode").asText()).isEqualTo("SPRINT_STARTS");
        assertThat(sessions.get(1).path("templateCode").asText()).isEqualTo("SPRINT_ARM");
        assertThat(sessions.get(2).path("templateCode").asText()).isEqualTo("SPRINT_STARTS");
        for (JsonNode s : sessions) {
            assertThat(s.path("durationMinutes").asInt()).isLessThanOrEqualTo(20);
            assertThat(s.path("equipment").toString()).doesNotContain("CONE", "TREADMILL", "ROPE", "BOX");
            assertThat(s.path("templateCode").asText()).isNotIn("SPRINT_CONE", "SPRINT_TREADMILL", "SPRINT_LONG");
        }
        // 课次 1 的已审核替代项为较轻的 SPRINT_ARM（上限 5 < 6）
        assertThat(sessions.get(0).path("alternatives").toString()).contains("SPRINT_ARM");
        assertThat(preview.path("strategyVersion").asText()).isEqualTo("PLAN-STRATEGY-v1");
        assertThat(preview.path("sourceRevision").asText()).isEqualTo("test:103:r1");
        String previewId = preview.path("previewId").asText();
        // 处方联动预填范围：每周目标次数支持 1–7（超界 8 返回 422），预览返回请求的目标次数
        JsonNode previewSeven = expectOk(doPost(studentA, GROWTH + "/me/plans/preview", previewReq(7)));
        assertThat(previewSeven.path("targetSessions").asInt()).isEqualTo(7);
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", previewReq(8)), 422, "VALIDATION_ERROR");

        // 前置校验：缺幂等键 422
        expectError(doPost(studentA, GROWTH + "/me/plans/confirm", map("previewId", previewId)), 422, "VALIDATION_ERROR");

        // 确认（幂等键 K1）→ 创建 3 个课次
        JsonNode plan = expectOk(doPost(studentA, GROWTH + "/me/plans/confirm", map("previewId", previewId, "idempotencyKey", "K1")));
        assertThat(plan.path("status").asText()).isEqualTo("ACTIVE");
        assertThat(plan.path("testId").asLong()).isEqualTo(103L);
        assertThat(plan.path("testRevision").asInt()).isEqualTo(1);
        assertThat(plan.path("sessions")).hasSize(3);
        planAId = plan.path("id").asLong();
        sessionA1 = plan.path("sessions").get(0).path("id").asLong();
        sessionA2 = plan.path("sessions").get(1).path("id").asLong();
        sessionA3 = plan.path("sessions").get(2).path("id").asLong();
        assertThat(plan.path("sessions").get(0).path("date").asText()).isEqualTo("2026-12-22");
        assertThat(plan.path("sessions").get(1).path("date").asText()).isEqualTo("2026-12-24");
        assertThat(plan.path("sessions").get(2).path("date").asText()).isEqualTo("2026-12-26");
        // 确认时固化模板快照：后续模板下架不影响已确认课次的展示内容
        assertThat(plan.path("sessions").get(0).path("warmup").asText()).isNotBlank();
        assertThat(plan.path("sessions").get(1).path("alternatives").toString()).isNotBlank();

        // 同预览同键回放：返回同一计划，不重复创建
        JsonNode replay = expectOk(doPost(studentA, GROWTH + "/me/plans/confirm", map("previewId", previewId, "idempotencyKey", "K1")));
        assertThat(replay.path("id").asLong()).isEqualTo(planAId);
        assertThat(replay.path("notices").toString()).contains("幂等");

        // 同键不同内容 → 409 IDEMPOTENCY_CONFLICT
        JsonNode preview2 = expectOk(doPost(studentA, GROWTH + "/me/plans/preview", previewReq(2)));
        expectError(doPost(studentA, GROWTH + "/me/plans/confirm",
                map("previewId", preview2.path("previewId").asText(), "idempotencyKey", "K1")), 409, "IDEMPOTENCY_CONFLICT");

        // 同一学生同周再次确认（新键、新预览）→ 409 PLAN_ALREADY_EXISTS
        expectError(doPost(studentA, GROWTH + "/me/plans/confirm",
                map("previewId", preview2.path("previewId").asText(), "idempotencyKey", "K2")), 409, "PLAN_ALREADY_EXISTS");

        // 数据库唯一性：仅 1 条 ACTIVE 计划 + 一条预览记录已确认
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM growth_plans WHERE student_id=4 AND week_start=? AND status='ACTIVE'",
                Integer.class, WEEK)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM plan_sessions WHERE plan_id=?", Integer.class, planAId)).isEqualTo(3);

        // 过期预览：学生乙创建预览后把过期时间改到过去 → 409 PREVIEW_EXPIRED
        JsonNode previewB = expectOk(doPost(studentB, GROWTH + "/me/plans/preview", previewReq(3)));
        String previewNoB = previewB.path("previewNo").asText();
        // 与 GrowthPlanService 使用同一测试时钟，避免数据库实际日期晚于固定测试周。
        assertThat(jdbc.update("UPDATE plan_previews SET expires_at = ? WHERE preview_no = ?",
                LocalDateTime.now(clock).minusMinutes(5), previewNoB)).isEqualTo(1);
        expectError(doPost(studentB, GROWTH + "/me/plans/confirm", map("previewId", previewNoB, "idempotencyKey", "B-EXPIRED")),
                409, "PREVIEW_EXPIRED");

        // 无可用时段（未选择任何时段）→ 409 PREVIEW_INFEASIBLE 不能确认
        JsonNode noSlot = expectOk(doPost(studentB, GROWTH + "/me/plans/preview", map("focus", "run50", "availability", List.of(),
                "maxMinutes", 20, "equipment", List.of(), "venue", "TRACK", "targetSessions", 2)));
        assertThat(noSlot.path("feasible").asBoolean()).isFalse();
        assertThat(noSlot.path("conflictMessage").asText()).contains("没有可用的训练时段");
        expectError(doPost(studentB, GROWTH + "/me/plans/confirm",
                map("previewId", noSlot.path("previewId").asText(), "idempotencyKey", "B-NOSLOT")), 409, "PREVIEW_INFEASIBLE");

        // 学生丙：先正常确认一份 2 课次计划（周二/周四 → STARTS + ARM），再留一份预览用于后续模板下架校验
        JsonNode previewC = expectOk(doPost(studentC, GROWTH + "/me/plans/preview", previewReq(2)));
        previewC1 = previewC.path("previewId").asText();
        JsonNode planC = expectOk(doPost(studentC, GROWTH + "/me/plans/confirm",
                map("previewId", previewC.path("previewId").asText(), "idempotencyKey", "C-1")));
        planCId = planC.path("id").asLong();
        assertThat(planC.path("sessions")).hasSize(2);
        assertThat(planC.path("sessions").get(1).path("templateCode").asText()).isEqualTo("SPRINT_ARM");
        JsonNode previewCNext = expectOk(doPost(studentC, GROWTH + "/me/plans/preview", previewReq(2)));
        previewC2 = previewCNext.path("previewId").asText();
        assertThat(previewC1).isNotBlank();
        assertThat(previewC2).isNotBlank();
    }

    @Test
    @Order(7)
    @DisplayName("A4：并发确认同一预览仅生效一次（一个成功、一个 409）")
    void a4_concurrentConfirmOnlyOnce() throws Exception {
        JsonNode previewB = expectOk(doPost(studentB, GROWTH + "/me/plans/preview", previewReq(3)));
        String previewId = previewB.path("previewId").asText();
        JsonNode noPreview = expectOk(doPost(studentA, GROWTH + "/me/plans/preview", previewReq(2)));
        // 学生甲已有 ACTIVE 计划：用他的预览验证「他人不能确认」403
        expectError(doPost(studentB, GROWTH + "/me/plans/confirm",
                map("previewId", noPreview.path("previewId").asText(), "idempotencyKey", "B-OTHER")), 403, "PREVIEW_FORBIDDEN");

        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Future<MvcResult>> futures = new ArrayList<>();
        for (String key : List.of("B-CONCURRENT-1", "B-CONCURRENT-2")) {
            futures.add(pool.submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return doPost(studentB, GROWTH + "/me/plans/confirm", map("previewId", previewId, "idempotencyKey", key));
            }));
        }
        start.countDown();
        List<Integer> statuses = new ArrayList<>();
        Long createdPlanId = null;
        for (Future<MvcResult> f : futures) {
            MvcResult r = f.get(30, TimeUnit.SECONDS);
            statuses.add(r.getResponse().getStatus());
            if (r.getResponse().getStatus() == 200) {
                createdPlanId = body(r).path("id").asLong();
            }
        }
        pool.shutdownNow();
        assertThat(statuses).containsExactlyInAnyOrder(200, 409);
        assertThat(createdPlanId).isNotNull();
        planBId = createdPlanId;
        JsonNode planB = expectOk(doGet(studentB, GROWTH + "/me/plans/current"));
        assertThat(planB.path("id").asLong()).isEqualTo(planBId);
        assertThat(planB.path("sessions")).hasSize(3);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM growth_plans WHERE student_id=5 AND week_start=? AND status='ACTIVE'",
                Integer.class, WEEK)).isEqualTo(1);
    }

    // =====================================================================
    // P3：打卡、决策、调整、暂停恢复（A5/A6）
    // =====================================================================
    @Test
    @Order(8)
    @DisplayName("A5：模板上限 5、反馈 15 分钟 RPE 7 → 105 参考单位 + 较轻替代候选；同内容重复提交幂等")
    void a5_logAndLighterCandidates() throws Exception {
        // 学生甲课次 1（SPRINT_STARTS，上限 6）：15 分钟、RPE 7 → 高于上限 → 较轻替代候选
        JsonNode logged = expectOk(doPost(studentA, GROWTH + "/me/sessions/" + sessionA1 + "/log",
                map("outcome", "DONE", "actualMinutes", 15, "rpe", 7, "discomfort", false)));
        assertThat(logged.path("decisionCode").asText()).isEqualTo("EASE_WITH_ALTERNATIVE");
        assertThat(logged.path("recommendedAction").asText()).isEqualTo("CONFIRM_LIGHTER_OR_REST");
        assertThat(logged.path("loadUnits").asInt()).isEqualTo(105);
        assertThat(logged.path("planLoadUnits").asInt()).isEqualTo(105);
        assertThat(logged.path("planPaused").asBoolean()).isFalse();
        assertThat(logged.path("lighterCandidates")).isNotEmpty();
        boolean hasArm = false;
        for (JsonNode c : logged.path("lighterCandidates")) {
            if ("SPRINT_ARM".equals(c.path("code").asText())) {
                hasArm = true;
                assertThat(c.path("intensityHigh").asInt()).isLessThan(6);
            }
        }
        assertThat(hasArm).isTrue();
        // 未确认前计划仍 ACTIVE，下一次安排保持不变
        JsonNode cur = expectOk(doGet(studentA, GROWTH + "/me/plans/current"));
        assertThat(cur.path("status").asText()).isEqualTo("ACTIVE");

        // 同内容重复提交 → 幂等回放，不重复累计
        JsonNode replay = expectOk(doPost(studentA, GROWTH + "/me/sessions/" + sessionA1 + "/log",
                map("outcome", "DONE", "actualMinutes", 15, "rpe", 7, "discomfort", false)));
        assertThat(replay.path("decisionMessage").asText()).contains("幂等");
        assertThat(replay.path("planLoadUnits").asInt()).isEqualTo(105);
        // 缺少时长/RPE 的完成打卡 → 422 校验
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionA2 + "/log",
                map("outcome", "DONE", "actualMinutes", 10)), 422, "VALIDATION_ERROR");

        // 学生甲确认较轻替代：课次 3（SPRINT_STARTS）→ SPRINT_ARM
        JsonNode adj = expectOk(doPost(studentA, GROWTH + "/me/plans/" + planAId + "/adjustments",
                map("type", "LIGHTER", "sessionId", sessionA3, "templateCode", "SPRINT_ARM")));
        assertThat(adj.path("status").asText()).isEqualTo("APPROVED");
        assertThat(adj.path("type").asText()).isEqualTo("LIGHTER");
        assertThat(adj.path("toTemplateCode").asText()).isEqualTo("SPRINT_ARM");
        JsonNode cur2 = expectOk(doGet(studentA, GROWTH + "/me/plans/current"));
        JsonNode s3 = null;
        for (JsonNode s : cur2.path("sessions")) {
            if (s.path("id").asLong() == sessionA3) s3 = s;
        }
        assertThat(s3).isNotNull();
        assertThat(s3.path("templateCode").asText()).isEqualTo("SPRINT_ARM");
        assertThat(s3.path("intensityHigh").asInt()).isEqualTo(5);
        assertThat(s3.path("reason").asText()).contains("较轻替代");
        // 不是已审核替代项 → 422 NOT_APPROVED_ALTERNATIVE
        expectError(doPost(studentA, GROWTH + "/me/plans/" + planAId + "/adjustments",
                map("type", "LIGHTER", "sessionId", sessionA3, "templateCode", "SPRINT_CONE")), 422, "NOT_APPROVED_ALTERNATIVE");

        // 课次 2（SPRINT_ARM，上限 5）：12 分钟 RPE 4 → 维持
        JsonNode logged2 = expectOk(doPost(studentA, GROWTH + "/me/sessions/" + sessionA2 + "/log",
                map("outcome", "PARTIAL", "actualMinutes", 12, "rpe", 4, "discomfort", false)));
        assertThat(logged2.path("decisionCode").asText()).isEqualTo("MAINTAIN");
        assertThat(logged2.path("loadUnits").asInt()).isEqualTo(48);
        assertThat(logged2.path("planLoadUnits").asInt()).isEqualTo(153);

        // 改期：学生甲把课次 3 从周六改到周日（仍在允许范围）
        JsonNode rescheduled = expectOk(doPost(studentA, GROWTH + "/me/sessions/" + sessionA3 + "/reschedule",
                map("newDate", "2026-12-27", "slot", "EVENING")));
        assertThat(rescheduled.path("date").asText()).isEqualTo("2026-12-27");
        // 改到已过去的日期 → 422
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionA3 + "/reschedule",
                map("newDate", "2026-12-01", "slot", "EVENING")), 422, "VALIDATION_ERROR");
    }

    @Test
    @Order(9)
    @DisplayName("A6：同时不适与低 RPE 时暂停优先；旧恢复请求不能再次恢复；恢复需教师确认")
    void a6_discomfortPausesAndResumeNeedsConfirm() throws Exception {
        // 课次 3：RPE 2（很低）但同时报告不适 → 暂停优先；不适时允许不填分钟/RPE 以外的校验仍通过（填了 10 分钟）
        JsonNode paused = expectOk(doPost(studentA, GROWTH + "/me/sessions/" + sessionA3 + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 2, "discomfort", true)));
        assertThat(paused.path("decisionCode").asText()).isEqualTo("PAUSE_DISCOMFORT");
        assertThat(paused.path("planPaused").asBoolean()).isTrue();
        assertThat(paused.path("pausedNow").asBoolean()).isTrue();
        JsonNode cur = expectOk(doGet(studentA, GROWTH + "/me/plans/current"));
        assertThat(cur.path("status").asText()).isEqualTo("PAUSED");
        assertThat(cur.path("pauseReason").asText()).isEqualTo("DISCOMFORT");

        // 暂停期间不能继续打卡/改期/调整
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionA3 + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 2, "discomfort", false)), 409, "PLAN_PAUSED");
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionA3 + "/reschedule",
                map("newDate", "2026-12-27", "slot", "MORNING")), 409, "PLAN_NOT_ACTIVE");

        // 学生申请恢复 → 生成 PENDING 调整单（不会自动恢复）
        long teacher1Id = jdbc.queryForObject("SELECT id FROM users WHERE login = 'teacher1'", Long.class);
        long teacher2Id = jdbc.queryForObject("SELECT id FROM users WHERE login = 'teacher2'", Long.class);
        int resumeNoticeBefore1 = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher1Id, NotificationService.TYPE_GROWTH_RESUME_REQUESTED);
        int resumeNoticeBefore2 = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher2Id, NotificationService.TYPE_GROWTH_RESUME_REQUESTED);
        JsonNode adj1 = expectOk(doPost(studentA, GROWTH + "/me/plans/" + planAId + "/resume-request", map("note", "已无不适，申请恢复")));
        assertThat(adj1.path("status").asText()).isEqualTo("PENDING");
        assertThat(adj1.path("type").asText()).isEqualTo("RESUME");
        resumeAdj1Id = adj1.path("id").asLong();
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher1Id, NotificationService.TYPE_GROWTH_RESUME_REQUESTED))
                .isEqualTo(resumeNoticeBefore1 + 1);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher2Id, NotificationService.TYPE_GROWTH_RESUME_REQUESTED))
                .isEqualTo(resumeNoticeBefore2);
        assertThat(jdbc.queryForObject(
                "SELECT title FROM notifications WHERE user_id = ? AND type = ? ORDER BY id DESC LIMIT 1",
                String.class, teacher1Id, NotificationService.TYPE_GROWTH_RESUME_REQUESTED))
                .isEqualTo("训练计划恢复申请待确认");
        assertThat(expectOk(doGet(studentA, GROWTH + "/me/plans/current")).path("status").asText()).isEqualTo("PAUSED");
        // 重复申请 → 409
        expectError(doPost(studentA, GROWTH + "/me/plans/" + planAId + "/resume-request", map("note", "再次申请")),
                409, "RESUME_ALREADY_PENDING");

        // 未授权教师不能审核（跨班/未授权 403）
        expectError(doPost(teacher2, GROWTH + "/teacher/adjustments/" + resumeAdj1Id + "/review",
                map("decision", "APPROVE", "comment", "同意")), 403, "CLASS_FORBIDDEN");
        // 学生不能审核
        expectError(doPost(studentA, GROWTH + "/teacher/adjustments/" + resumeAdj1Id + "/review",
                map("decision", "APPROVE")), 403, "FORBIDDEN");

        // 授权教师列表能看到待处理，并审核通过 → 恢复 ACTIVE
        JsonNode list = expectOk(doGet(teacher1, GROWTH + "/teacher/adjustments?classId=1&status=PENDING"));
        boolean found = false;
        for (JsonNode a : list.path("items")) {
            if (a.path("id").asLong() == resumeAdj1Id) {
                found = true;
                assertThat(a.path("studentName").asText()).isEqualTo("学生甲");
            }
        }
        assertThat(found).isTrue();
        JsonNode approved = expectOk(doPost(teacher1, GROWTH + "/teacher/adjustments/" + resumeAdj1Id + "/review",
                map("decision", "APPROVE", "comment", "确认恢复", "expectedVersion", adj1.path("version").asInt())));
        assertThat(approved.path("status").asText()).isEqualTo("APPROVED");
        assertThat(expectOk(doGet(studentA, GROWTH + "/me/plans/current")).path("status").asText()).isEqualTo("ACTIVE");

        // 旧请求不能再次恢复：学生主动暂停后，重复审核旧恢复单 → 409，计划保持 PAUSED
        JsonNode manualPause = expectOk(doPost(studentA, GROWTH + "/me/plans/" + planAId + "/pause",
                map("reasonCode", "MANUAL", "note", "临时暂停")));
        assertThat(manualPause.path("status").asText()).isEqualTo("PAUSED");
        expectError(doPost(teacher1, GROWTH + "/teacher/adjustments/" + resumeAdj1Id + "/review",
                map("decision", "APPROVE", "comment", "再次恢复")), 409, "ALREADY_REVIEWED");
        assertThat(expectOk(doGet(studentA, GROWTH + "/me/plans/current")).path("status").asText()).isEqualTo("PAUSED");

        // 新的恢复申请 → 审核通过 → ACTIVE
        JsonNode adj2 = expectOk(doPost(studentA, GROWTH + "/me/plans/" + planAId + "/resume-request", map("note", "再次申请恢复")));
        resumeAdj2Id = adj2.path("id").asLong();
        expectOk(doPost(teacher1, GROWTH + "/teacher/adjustments/" + resumeAdj2Id + "/review",
                map("decision", "APPROVE", "comment", "同意恢复", "expectedVersion", adj2.path("version").asInt())));
        assertThat(expectOk(doGet(studentA, GROWTH + "/me/plans/current")).path("status").asText()).isEqualTo("ACTIVE");

        // 学生乙：人工调整申请（由学生主动提交）→ 教师驳回后计划不受影响
        JsonNode curB = expectOk(doGet(studentB, GROWTH + "/me/plans/current"));
        List<Long> sessionIdsB = new ArrayList<>();
        curB.path("sessions").forEach(s -> sessionIdsB.add(s.path("id").asLong()));
        int adjustNoticeBefore1 = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher1Id, NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED);
        int adjustNoticeBefore2 = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher2Id, NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED);
        JsonNode manual = expectOk(doPost(studentB, GROWTH + "/me/plans/" + planBId + "/adjustments",
                map("type", "MANUAL", "sessionId", sessionIdsB.get(0), "note", "最近考试多，想调整")));
        assertThat(manual.path("status").asText()).isEqualTo("PENDING");
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher1Id, NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED))
                .isEqualTo(adjustNoticeBefore1 + 1);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, teacher2Id, NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED))
                .isEqualTo(adjustNoticeBefore2);
        assertThat(jdbc.queryForObject(
                "SELECT title FROM notifications WHERE user_id = ? AND type = ? ORDER BY id DESC LIMIT 1",
                String.class, teacher1Id, NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED))
                .isEqualTo("训练计划调整申请待审核");
        assertThat(jdbc.queryForObject(
                "SELECT content FROM notifications WHERE user_id = ? AND type = ? ORDER BY id DESC LIMIT 1",
                String.class, teacher1Id, NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED))
                .contains("学生乙").contains("student_b");
        expectError(doPost(studentB, GROWTH + "/me/plans/" + planBId + "/adjustments",
                map("type", "MANUAL", "sessionId", sessionIdsB.get(0), "note", "重复申请")), 409, "ADJUSTMENT_PENDING");
        JsonNode rejected = expectOk(doPost(teacher1, GROWTH + "/teacher/adjustments/" + manual.path("id").asLong() + "/review",
                map("decision", "REJECT", "comment", "先按原计划执行", "expectedVersion", manual.path("version").asInt())));
        assertThat(rejected.path("status").asText()).isEqualTo("REJECTED");
        // 驳回后课次仍为 SCHEDULED
        JsonNode curB2 = expectOk(doGet(studentB, GROWTH + "/me/plans/current"));
        assertThat(curB2.path("sessions").get(0).path("status").asText()).isEqualTo("SCHEDULED");
    }

    // =====================================================================
    // P5：周报统计、生成、复核、撤回与班级汇总（A8/A9/A10）
    // =====================================================================
    @Test
    @Order(10)
    @DisplayName("A8/A9：两次到期一完成一部分 → 50%；未复核不展示解释；模型关闭回退并记录；复核后可见；撤回后不可继续生成")
    void a8a9_weeklyReviewFlow() throws Exception {
        JsonNode weekly = expectOk(doGet(studentA, GROWTH + "/me/reviews?weekStart=" + WEEK));
        JsonNode stats = weekly.path("stats");
        assertThat(stats.path("weekStart").asText()).isEqualTo("2026-12-21");
        assertThat(stats.path("weekEnd").asText()).isEqualTo("2026-12-27");
        assertThat(stats.path("dueSessions").asInt()).isEqualTo(2);
        assertThat(stats.path("doneSessions").asInt()).isEqualTo(1);
        assertThat(stats.path("partialSessions").asInt()).isEqualTo(1);
        assertThat(stats.path("completionRate").doubleValue()).isEqualTo(0.5);
        assertThat(stats.path("completionRateText").asText()).isEqualTo("50%");
        // 自报负荷 Σ(分钟×RPE)：15×7 + 12×4 + 10×2 = 105+48+20 = 173
        assertThat(stats.path("selfReportedLoad").asInt()).isEqualTo(173);
        assertThat(stats.path("loadComplete").asBoolean()).isTrue();
        assertThat(weekly.path("explanationVisible").asBoolean()).isFalse();
        assertThat(weekly.path("reviewId").isNull()).isTrue();

        // 生成周报：完成率 50% → 多候选 → 外部模型关闭 → 规则回退，状态待复核，解释不可见
        long reviewTeacher1Id = jdbc.queryForObject("SELECT id FROM users WHERE login = 'teacher1'", Long.class);
        long reviewTeacher2Id = jdbc.queryForObject("SELECT id FROM users WHERE login = 'teacher2'", Long.class);
        int reviewNoticeBefore1 = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, reviewTeacher1Id, NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED);
        int reviewNoticeBefore2 = jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, reviewTeacher2Id, NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED);
        JsonNode gen = expectOk(doPost(studentA, GROWTH + "/me/reviews/generate", map("weekStart", WEEK)));
        assertThat(gen.path("reviewStatus").asText()).isEqualTo("PENDING_REVIEW");
        assertThat(gen.path("explanationVisible").asBoolean()).isFalse();
        assertThat(gen.path("explanation").isNull()).isTrue();
        JsonNode card = null;
        for (JsonNode c : gen.path("cards")) {
            if ("CARD_COMPLETION".equals(c.path("code").asText())) card = c;
        }
        assertThat(card).isNotNull();
        assertThat(card.path("body").asText()).contains("到期 2 次").contains("已完成 1 次").contains("50%").contains("部分完成 1 次单列");
        reviewAId = gen.path("reviewId").asLong();
        String sourceVersion = gen.path("cards").toString();
        // 相同数据版本重复生成：直接返回原周报，不重复调用
        JsonNode genAgain = expectOk(doPost(studentA, GROWTH + "/me/reviews/generate", map("weekStart", WEEK)));
        assertThat(genAgain.path("reviewId").asLong()).isEqualTo(reviewAId);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM growth_reviews WHERE student_id=4 AND week_start=?", Integer.class, WEEK)).isEqualTo(1);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, reviewTeacher1Id, NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED))
                .isEqualTo(reviewNoticeBefore1 + 1);
        assertThat(jdbc.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ?",
                Integer.class, reviewTeacher2Id, NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED))
                .isEqualTo(reviewNoticeBefore2);
        assertThat(jdbc.queryForObject(
                "SELECT title FROM notifications WHERE user_id = ? AND type = ? ORDER BY id DESC LIMIT 1",
                String.class, reviewTeacher1Id, NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED))
                .isEqualTo("训练周报待复核");
        assertThat(jdbc.queryForObject(
                "SELECT link FROM notifications WHERE user_id = ? AND type = ? ORDER BY id DESC LIMIT 1",
                String.class, reviewTeacher1Id, NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED))
                .isEqualTo("/teacher/growth/reviews");
        // 数据库记录：FALLBACK + EXTERNAL_DISABLED + 提示词版本
        Map<String, Object> row = jdbc.queryForMap("SELECT model_source, fallback_reason, prompt_version, status, model_name FROM growth_reviews WHERE id=?", reviewAId);
        assertThat(row.get("model_source")).isEqualTo("FALLBACK");
        assertThat(row.get("fallback_reason")).isEqualTo("EXTERNAL_DISABLED");
        assertThat(row.get("prompt_version")).isEqualTo("growth-review-v1");
        assertThat(row.get("status")).isEqualTo("PENDING_REVIEW");

        // 教师队列（未授权教师 403）
        expectError(doGet(teacher2, GROWTH + "/teacher/reviews?classId=1&status=PENDING_REVIEW"), 403, "CLASS_FORBIDDEN");
        JsonNode pending = expectOk(doGet(teacher1, GROWTH + "/teacher/reviews?classId=1&status=PENDING_REVIEW"));
        boolean listed = false;
        for (JsonNode r : pending) {
            if (r.path("id").asLong() == reviewAId) {
                listed = true;
                assertThat(r.path("studentName").asText()).isEqualTo("学生甲");
                assertThat(r.path("explanationVisible").asBoolean()).isFalse();
            }
        }
        assertThat(listed).isTrue();
        expectError(doPost(teacher2, GROWTH + "/teacher/reviews/" + reviewAId + "/review", map("decision", "APPROVE")), 403, "CLASS_FORBIDDEN");

        // 教师复核通过 → 学生端可见解释内容与回退来源
        JsonNode reviewed = expectOk(doPost(teacher1, GROWTH + "/teacher/reviews/" + reviewAId + "/review",
                map("decision", "APPROVE", "comment", "事实与表述一致")));
        assertThat(reviewed.path("status").asText()).isEqualTo("APPROVED");
        assertThat(reviewed.path("explanationVisible").asBoolean()).isTrue();
        JsonNode visible = expectOk(doGet(studentA, GROWTH + "/me/reviews?weekStart=" + WEEK));
        assertThat(visible.path("explanationVisible").asBoolean()).isTrue();
        JsonNode exp = visible.path("explanation");
        assertThat(exp.path("source").asText()).isEqualTo("FALLBACK");
        assertThat(exp.path("fallbackReason").asText()).isEqualTo("EXTERNAL_DISABLED");
        assertThat(exp.path("templateId").asText()).isEqualTo("TPL_MOST");
        assertThat(exp.path("conclusionText").asText()).contains("50%").doesNotContain("提高强度").doesNotContain("加练");
        assertThat(exp.path("promptVersion").isMissingNode()).isTrue();
        assertThat(exp.path("templateText").asText()).isNotBlank();
        // 审计记录
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action='GROWTH_REVIEW_REVIEW' AND target_id=?",
                Integer.class, reviewAId)).isGreaterThanOrEqualTo(1);

        // 已通过后重复生成同版本 → 直接返回已通过记录
        JsonNode genAfterApprove = expectOk(doPost(studentA, GROWTH + "/me/reviews/generate", map("weekStart", WEEK)));
        assertThat(genAfterApprove.path("reviewStatus").asText()).isEqualTo("APPROVED");
        assertThat(genAfterApprove.path("explanationVisible").asBoolean()).isTrue();

        // 学生撤回周报 → 不再展示；同一数据版本不能继续生成
        JsonNode revoked = expectOk(doPost(studentA, GROWTH + "/me/reviews/" + reviewAId + "/revoke", null));
        assertThat(revoked.path("status").asText()).isEqualTo("REVOKED");
        JsonNode afterRevoke = expectOk(doGet(studentA, GROWTH + "/me/reviews?weekStart=" + WEEK));
        assertThat(afterRevoke.path("explanationVisible").asBoolean()).isFalse();
        assertThat(afterRevoke.path("explanation").isNull()).isTrue();
        expectError(doPost(studentA, GROWTH + "/me/reviews/generate", map("weekStart", WEEK)), 409, "REVIEW_REVOKED");
        expectError(doPost(teacher1, GROWTH + "/teacher/reviews/" + reviewAId + "/review", map("decision", "APPROVE")),
                409, "ALREADY_REVIEWED");
        // 历史列表可追溯
        JsonNode history = expectOk(doGet(studentA, GROWTH + "/me/reviews/history"));
        assertThat(history.size()).isGreaterThanOrEqualTo(1);
        assertThat(history.get(0).path("status").asText()).isEqualTo("REVOKED");
        assertThat(history.get(0).path("explanationVisible").asBoolean()).isFalse();
    }

    @Test
    @Order(11)
    @DisplayName("A8/A10：4 人以下小班隐藏班级汇总；跨班/学生访问被拒绝；周报日期必须为周一且不能是未来周")
    void a8_classSummarySuppression() throws Exception {
        JsonNode summary = expectOk(doGet(teacher1, GROWTH + "/teacher/classes/1/growth-summary?weekStart=" + WEEK));
        assertThat(summary.path("suppressed").asBoolean()).isTrue();
        assertThat(summary.path("suppressReason").asText()).isEqualTo("SMALL_GROUP");
        assertThat(summary.path("participantCount").asInt()).isEqualTo(3);
        assertThat(summary.path("suppressMessage").asText()).contains("少于 5 人").contains("隐私");
        assertThat(summary.path("completionRate").isNull()).isTrue();
        assertThat(summary.path("commonFocusItems")).isEmpty();
        // 管理员治理视角：可见聚合汇总，但仍无个人明细，且小样本查看写入审计日志
        JsonNode adminSummary = expectOk(doGet(admin, GROWTH + "/teacher/classes/1/growth-summary?weekStart=" + WEEK));
        assertThat(adminSummary.path("suppressed").asBoolean()).isFalse();
        assertThat(adminSummary.path("suppressReason").isNull()).isTrue();
        assertThat(adminSummary.path("participantCount").asInt()).isEqualTo(3);
        assertThat(adminSummary.path("planCount").asInt()).isEqualTo(3);
        assertThat(adminSummary.path("notices").toString()).contains("管理员治理视角");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action='GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW' AND target_id=1",
                Integer.class)).isGreaterThanOrEqualTo(1);
        // 跨班/未授权教师与学生均被拒绝
        expectError(doGet(teacher2, GROWTH + "/teacher/classes/1/growth-summary?weekStart=" + WEEK), 403, "CLASS_FORBIDDEN");
        expectError(doGet(studentA, GROWTH + "/teacher/classes/1/growth-summary?weekStart=" + WEEK), 403, "FORBIDDEN");
        // 日期口径校验
        expectError(doGet(studentA, GROWTH + "/me/reviews?weekStart=2026-12-23"), 422, "VALIDATION_ERROR");
        expectError(doGet(studentA, GROWTH + "/me/reviews?weekStart=2026-12-28"), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/reviews/generate", map("weekStart", "2026-12-14")), 409, "NO_PLAN_FOR_WEEK");
        // 非学生访问学生端周报
        expectError(doGet(teacher1, GROWTH + "/me/reviews?weekStart=" + WEEK), 403, "FORBIDDEN");
    }

    // =====================================================================
    // P2 模板治理、学生乙调整/撤回、学生甲更正冻结
    // =====================================================================
    @Test
    @Order(12)
    @DisplayName("P2 模板治理：管理员录入提交、教师审核启用、启用后只读、下架阻止选用并冻结受影响计划")
    void p2_templateGovernance() throws Exception {
        Map<String, Object> tpl = map("code", templateCode, "name", "测试用原地高抬腿", "category", "速度",
                "targetItemCode", "run50", "venue", "TRACK", "equipment", List.of(), "difficulty", "BEGINNER",
                "description", "测试模板", "instructions", "原地高抬腿 3 组", "warmup", "活动踝关节", "cooldown", "慢走",
                "durationMinutes", 10, "intensityLow", 3, "intensityHigh", 4, "recoveryHours", 12,
                "alternatives", List.of("SPRINT_ARM"), "stopTips", "不适应立即停止", "source", "TEST");
        // 教师不能录入模板（仅管理员录入）
        expectError(doPost(teacher1, GROWTH + "/admin/templates", tpl), 403, "FORBIDDEN");
        JsonNode draft = expectOk(doPost(admin, GROWTH + "/admin/templates", tpl));
        assertThat(draft.path("status").asText()).isEqualTo("DRAFT");
        long tplId = draft.path("id").asLong();
        // 草稿可修改
        JsonNode updated = expectOk(doPut(admin, GROWTH + "/admin/templates/" + tplId,
                map("name", "测试用原地高抬腿（修订）", "category", "速度", "targetItemCode", "run50", "venue", "TRACK",
                        "equipment", List.of(), "difficulty", "BEGINNER", "description", "测试模板", "instructions", "原地高抬腿 3 组",
                        "warmup", "活动踝关节", "cooldown", "慢走", "durationMinutes", 10, "intensityLow", 3, "intensityHigh", 4,
                        "recoveryHours", 12, "alternatives", List.of("SPRINT_ARM"), "stopTips", "不适应立即停止", "source", "TEST")));
        assertThat(updated.path("name").asText()).contains("修订");
        // 提交审核 → 待审核；未待审核的启用模板不能再次修改
        JsonNode pending = expectOk(doPost(admin, GROWTH + "/admin/templates/" + tplId + "/submit", null));
        assertThat(pending.path("status").asText()).isEqualTo("PENDING");
        expectError(doPost(admin, GROWTH + "/admin/templates/" + tplId + "/submit", null), 409, "TEMPLATE_NOT_SUBMITTABLE");
        // 教师审核启用
        JsonNode enabled = expectOk(doPost(teacher1, GROWTH + "/teacher/templates/" + tplId + "/review",
                map("decision", "APPROVE", "comment", "动作与强度合适")));
        assertThat(enabled.path("status").asText()).isEqualTo("ENABLED");
        assertThat(enabled.path("reviewedBy").asLong()).isEqualTo(2L);
        // 启用后只读
        expectError(doPut(admin, GROWTH + "/admin/templates/" + tplId, tpl), 409, "TEMPLATE_READONLY");
        // 新模板已可被预览选用（TRACK 场地不兼容 ANY？ANY 模板对任意场地可用 → 出现在候选中且编号更大，排在 STARTS 之后）
        // 下架 → 阻止选用并冻结仍引用它的执行中计划（见后续学生丙用例）
        JsonNode disabled = expectOk(doPost(teacher1, GROWTH + "/teacher/templates/" + tplId + "/disable", null));
        assertThat(disabled.path("status").asText()).isEqualTo("DISABLED");
        expectError(doPost(teacher1, GROWTH + "/teacher/templates/" + tplId + "/disable", null), 409, "TEMPLATE_NOT_ENABLED");
        // 模板列表按状态筛选
        JsonNode enabledList = expectOk(doGet(admin, GROWTH + "/admin/templates?status=ENABLED"));
        assertThat(enabledList.size()).isGreaterThanOrEqualTo(8);
        JsonNode disabledList = expectOk(doGet(teacher1, GROWTH + "/teacher/templates?status=DISABLED"));
        List<String> codes = new ArrayList<>();
        disabledList.forEach(t -> codes.add(t.path("code").asText()));
        assertThat(codes).contains(templateCode, "JUMP_DEEP");
        // 管理员不能直接在教师端审核以外的地方跳过：学生调用模板接口 403
        expectError(doGet(studentA, GROWTH + "/teacher/templates"), 403, "FORBIDDEN");
    }

    @Test
    @Order(13)
    @DisplayName("P3/P0：撤回训练授权 → 生效计划冻结 CONSENT_WITHDRAWN，之后不能再打卡；重新授权后可再次预览")
    void p0_withdrawTrainingFreezesPlan() throws Exception {
        JsonNode curB = expectOk(doGet(studentB, GROWTH + "/me/plans/current"));
        List<Long> sessionIdsB = new ArrayList<>();
        curB.path("sessions").forEach(s -> sessionIdsB.add(s.path("id").asLong()));

        // 学生乙确认休息调整：取消第 2 次课
        JsonNode rest = expectOk(doPost(studentB, GROWTH + "/me/plans/" + planBId + "/adjustments",
                map("type", "REST", "sessionId", sessionIdsB.get(1), "note", "腿部酸痛，选择休息")));
        assertThat(rest.path("status").asText()).isEqualTo("APPROVED");
        // 已取消课次不能打卡/改期
        expectError(doPost(studentB, GROWTH + "/me/sessions/" + sessionIdsB.get(1) + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 4)), 409, "SESSION_CANCELLED");

        // 撤回训练授权
        JsonNode withdrawn = expectOk(doPost(studentB, GROWTH + "/me/consents/TRAINING/withdraw", null));
        assertThat(withdrawn.path("status").asText()).isEqualTo("WITHDRAWN");
        // 需要同意书校验的接口全部被拒
        expectError(doGet(studentB, GROWTH + "/me/plans/current"), 403, "CONSENT_REQUIRED");
        expectError(doPost(studentB, GROWTH + "/me/sessions/" + sessionIdsB.get(0) + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 4)), 403, "CONSENT_REQUIRED");
        // 数据库：计划被冻结为 CONSENT_WITHDRAWN；旧日志仍保留
        assertThat(jdbc.queryForObject("SELECT status FROM growth_plans WHERE id=?", String.class, planBId)).isEqualTo("FROZEN");
        assertThat(jdbc.queryForObject("SELECT freeze_reason FROM growth_plans WHERE id=?", String.class, planBId)).isEqualTo("CONSENT_WITHDRAWN");
        // 重新授权后可查看（计划仍保持冻结，需重新生成新计划）
        expectOk(doPost(studentB, GROWTH + "/me/consents/TRAINING/grant", map("version", "v1")));
        JsonNode frozen = expectOk(doGet(studentB, GROWTH + "/me/plans/current"));
        assertThat(frozen.path("status").asText()).isEqualTo("FROZEN");
        assertThat(frozen.path("freezeReason").asText()).isEqualTo("CONSENT_WITHDRAWN");
        assertThat(frozen.path("editable").asBoolean()).isFalse();
        expectError(doPost(studentB, GROWTH + "/me/sessions/" + sessionIdsB.get(2) + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 4)), 409, "PLAN_FROZEN");

        // 撤回画像授权：画像接口被拒；周报待复核记录被自动撤回（如有）
        JsonNode profileWithdraw = expectOk(doPost(studentC, GROWTH + "/me/consents/PROFILE/withdraw", null));
        assertThat(profileWithdraw.path("status").asText()).isEqualTo("WITHDRAWN");
        expectError(doGet(studentC, GROWTH + "/me/profile"), 403, "CONSENT_REQUIRED");
        expectOk(doPost(studentC, GROWTH + "/me/consents/PROFILE/grant", map("version", "v1")));
    }

    @Test
    @Order(14)
    @DisplayName("A6：成绩更正草稿不影响计划；发布新修订后旧计划冻结 SCORE_REVISED 且不能继续打卡")
    void a6_scoreRevisionFreezesPlan() throws Exception {
        // 草稿修订（未发布）：刷新计划仍为 ACTIVE
        jdbc.update("INSERT INTO tests (id, batch_id, student_id, revision, group_code, rule_set_id, status, attempt_type, " +
                "total, bonus_points, is_current) VALUES (110, 3, 4, 2, 'GROUP_X', 1, 'DRAFT', 'REGULAR', 86.0, 0, 0)");
        assertThat(expectOk(doGet(studentA, GROWTH + "/me/plans/current")).path("status").asText()).isEqualTo("ACTIVE");

        // 发布修订 2：草稿转正（旧修订归档为非当前）→ 计划冻结 SCORE_REVISED
        jdbc.update("UPDATE tests SET is_current = 0, archived_at = NOW(3) WHERE id = 103");
        jdbc.update("UPDATE tests SET status = 'PUBLISHED', is_current = 1, scored_at = NOW(3), published_at = NOW(3) WHERE id = 110");
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) VALUES " +
                "(110, 'run50', 8.00, 's', 2, 80.00, 32.0000), (110, 'jump', 205.00, 'cm', 6, 90.00, 54.0000)");
        jdbc.update("UPDATE tests SET total = 86.0 WHERE id = 110");

        JsonNode frozen = expectOk(doGet(studentA, GROWTH + "/me/plans/current"));
        assertThat(frozen.path("status").asText()).isEqualTo("FROZEN");
        assertThat(frozen.path("freezeReason").asText()).isEqualTo("SCORE_REVISED");
        assertThat(frozen.path("freezeReasonText").asText()).contains("成绩发生更正").contains("重新生成计划");
        assertThat(frozen.path("sessions")).hasSize(3); // 旧计划与日志仍可追溯
        assertThat(frozen.path("sessions").get(0).path("log").isNull()).isFalse();
        // 冻结后不能继续打卡、改期、调整
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionA3 + "/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 4)), 409, "PLAN_FROZEN");
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionA3 + "/reschedule",
                map("newDate", "2026-12-27", "slot", "EVENING")), 409, "PLAN_NOT_ACTIVE");
        expectError(doPost(studentA, GROWTH + "/me/plans/" + planAId + "/adjustments",
                map("type", "REST", "sessionId", sessionA3)), 409, "PLAN_NOT_ACTIVE");
        // 历史周报数据版本已变化（周报数据与最新计划不一致，提示重新生成）
        JsonNode weekly = expectOk(doGet(studentA, GROWTH + "/me/reviews?weekStart=" + WEEK));
        assertThat(weekly.path("notices").toString()).contains("数据版本");
        // 计划历史列表可查到冻结记录
        JsonNode history = expectOk(doGet(studentA, GROWTH + "/me/plans/history"));
        assertThat(history.get(0).path("status").asText()).isEqualTo("FROZEN");
    }

    @Test
    @Order(15)
    @DisplayName("P2 下架联动：下架 SPRINT_ARM → 学生丙执行中计划冻结 TEMPLATE_DISABLED；旧预览确认 409 TEMPLATE_CHANGED；新预览不再选用")
    void p2_disableTemplateFreezesAffectedPlans() throws Exception {
        // 找到 SPRINT_ARM（id=2, 版本 1）
        JsonNode templates = expectOk(doGet(teacher1, GROWTH + "/teacher/templates?status=ENABLED"));
        long armId = -1;
        for (JsonNode t : templates) {
            if ("SPRINT_ARM".equals(t.path("code").asText())) armId = t.path("id").asLong();
        }
        assertThat(armId).isGreaterThan(0);
        JsonNode disabled = expectOk(doPost(teacher1, GROWTH + "/teacher/templates/" + armId + "/disable", null));
        assertThat(disabled.path("status").asText()).isEqualTo("DISABLED");

        // 学生丙的计划含 SPRINT_ARM 课次 → 冻结
        JsonNode curC = expectOk(doGet(studentC, GROWTH + "/me/plans/current"));
        assertThat(curC.path("status").asText()).isEqualTo("FROZEN");
        assertThat(curC.path("freezeReason").asText()).isEqualTo("TEMPLATE_DISABLED");
        // 已确认课次仍展示模板快照内容
        assertThat(curC.path("sessions").get(1).path("name").asText()).isEqualTo("原地摆臂节奏练习");

        // 下架前生成的预览仍引用旧模板 → 确认时被拒
        expectError(doPost(studentC, GROWTH + "/me/plans/confirm",
                map("previewId", String.valueOf(previewC2), "idempotencyKey", "C-2")), 409, "TEMPLATE_CHANGED");

        // 下架后重新预览：不再选用 SPRINT_ARM（第 2 次课复用 SPRINT_STARTS）
        JsonNode repreview = expectOk(doPost(studentC, GROWTH + "/me/plans/preview", previewReq(2)));
        assertThat(repreview.path("feasible").asBoolean()).isTrue();
        List<String> codes = new ArrayList<>();
        repreview.path("sessions").forEach(s -> codes.add(s.path("templateCode").asText()));
        assertThat(codes).containsExactly("SPRINT_STARTS", "SPRINT_STARTS");
        // 已存在冻结计划不影响重新确认新计划（允许在冻结后重新生成）
        JsonNode newPlanC = expectOk(doPost(studentC, GROWTH + "/me/plans/confirm",
                map("previewId", repreview.path("previewId").asText(), "idempotencyKey", "C-REPLAN")));
        assertThat(newPlanC.path("status").asText()).isEqualTo("ACTIVE");
        assertThat(newPlanC.path("id").asLong()).isNotEqualTo(planCId);
        // 审计记录
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE action='GROWTH_PLAN_FREEZE' AND target_id=? AND reason='TEMPLATE_DISABLED'",
                Integer.class, planCId)).isEqualTo(1);
    }

    @Test
    @Order(16)
    @DisplayName("食物营养查询：食堂供应走菜品档案每份营养、自由输入走食物营养库并按份量折算；未收录不猜测；不落库不写审计；校验与授权门槛")
    void a7_nutritionEstimate() throws Exception {
        expectOk(doPost(studentA, GROWTH + "/me/consents/NUTRITION/grant", map("version", "v1")));
        long auditBefore = jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs", Long.class);
        long selectionsBefore = jdbc.queryForObject("SELECT COUNT(*) FROM meal_selections", Long.class);
        long reviewsBefore = jdbc.queryForObject("SELECT COUNT(*) FROM growth_reviews", Long.class);

        // 按食堂供应：米饭(offer 6) + 清炒青菜(7) + 香煎豆腐(11) 直接用菜品档案的每份营养成分表，不调用模型
        JsonNode offerEst = expectOk(doPost(studentA, GROWTH + "/me/meals/nutrition/estimate", map("offerIds", List.of(6, 7, 11))));
        assertThat(offerEst.path("mode").asText()).isEqualTo("OFFER");
        assertThat(offerEst.path("source").asText()).isEqualTo("LIBRARY");
        assertThat(offerEst.path("modelName").isNull()).isTrue();
        assertThat(offerEst.path("items")).hasSize(3);
        JsonNode riceItem = offerEst.path("items").get(0);
        assertThat(riceItem.path("name").asText()).isEqualTo("米饭");
        assertThat(riceItem.path("source").asText()).isEqualTo("DISH");
        assertThat(riceItem.path("sourceLabel").asText()).isEqualTo("菜品档案");
        assertThat(riceItem.path("energyKcal").asDouble()).isEqualTo(232.0);
        assertThat(riceItem.path("proteinG").asDouble()).isEqualTo(5.2);
        assertThat(riceItem.path("fatG").asDouble()).isEqualTo(0.6);
        assertThat(riceItem.path("carbG").asDouble()).isEqualTo(51.8);
        assertThat(riceItem.path("sodiumMg").asDouble()).isEqualTo(2.0);
        assertThat(riceItem.path("allergens").size()).isZero();
        assertThat(riceItem.path("allergenInfoComplete").asBoolean()).isTrue();
        JsonNode tofuItem = offerEst.path("items").get(2);
        assertThat(tofuItem.path("allergens").toString()).contains("SOY");
        assertThat(tofuItem.path("allergenLabels").toString()).contains("大豆");
        assertThat(tofuItem.path("allergenInfoComplete").asBoolean()).isTrue();
        assertThat(offerEst.path("notices").toString()).contains("过敏原提示仅取自菜品档案或后台食物营养库");
        assertThat(offerEst.path("totalEnergyKcal").asDouble()).isEqualTo(489.0);
        assertThat(offerEst.path("totalProteinG").asDouble()).isEqualTo(19.6);
        assertThat(offerEst.path("totalFatG").asDouble()).isEqualTo(15.6);
        assertThat(offerEst.path("totalCarbG").asDouble()).isEqualTo(62.3);
        assertThat(offerEst.path("totalSodiumMg").asDouble()).isEqualTo(892.0);
        assertThat(offerEst.path("notices").toString()).contains("不构成营养").contains("不影响推荐排序");

        // 自由输入（校内外食物均可）：米饭一碗按库中每 100 克×200g 折算、鸡胸肉 150 克按克数折算，未收录不给数值、不计入合计
        JsonNode textEst = expectOk(doPost(studentA, GROWTH + "/me/nutrition/lookup",
                map("foodText", "米饭一碗、鸡胸肉 150 克、神秘料理")));
        assertThat(textEst.path("mode").asText()).isEqualTo("TEXT");
        assertThat(textEst.path("source").asText()).isEqualTo("LIBRARY");
        assertThat(textEst.path("modelName").isNull()).isTrue();
        assertThat(textEst.path("items")).hasSize(3);
        JsonNode riceText = textEst.path("items").get(0);
        assertThat(riceText.path("source").asText()).isEqualTo("LIBRARY");
        assertThat(riceText.path("matchedName").asText()).isEqualTo("米饭");
        assertThat(riceText.path("grams").asDouble()).isEqualTo(200.0);
        assertThat(riceText.path("energyKcal").asDouble()).isEqualTo(232.0);
        assertThat(riceText.path("proteinG").asDouble()).isEqualTo(5.2);
        assertThat(riceText.path("carbG").asDouble()).isEqualTo(51.8);
        JsonNode chickenText = textEst.path("items").get(1);
        assertThat(chickenText.path("grams").asDouble()).isEqualTo(150.0);
        assertThat(chickenText.path("energyKcal").asDouble()).isEqualTo(190.0);
        assertThat(chickenText.path("proteinG").asDouble()).isEqualTo(31.0);
        assertThat(chickenText.path("fatG").asDouble()).isEqualTo(3.5);
        assertThat(textEst.path("items").get(2).path("known").asBoolean()).isFalse();
        assertThat(textEst.path("items").get(2).path("source").asText()).isEqualTo("UNKNOWN");
        assertThat(textEst.path("items").get(2).path("proteinG").isNull()).isTrue();
        assertThat(textEst.path("totalEnergyKcal").asDouble()).isEqualTo(422.0);
        assertThat(textEst.path("totalProteinG").asDouble()).isEqualTo(36.2);
        assertThat(textEst.path("totalFatG").asDouble()).isEqualTo(4.1);
        assertThat(textEst.path("totalCarbG").asDouble()).isEqualTo(52.8);
        assertThat(textEst.path("totalSodiumMg").asDouble()).isEqualTo(352.0);
        assertThat(textEst.path("notices").toString()).contains("不保存").contains("未计入合计").contains("食物营养库");
        assertThat(riceText.path("allergenInfoComplete").asBoolean()).isTrue();
        assertThat(textEst.path("items").get(2).path("allergenInfoComplete").asBoolean()).isFalse();

        // 学生端可浏览启用中的食物营养库（外出就餐/外卖组合用），仅返回启用记录且需要营养用途授权
        JsonNode studentFoods = expectOk(doGet(studentA, GROWTH + "/me/nutrition/foods?keyword=苹果"));
        assertThat(studentFoods.size()).isGreaterThanOrEqualTo(1);
        assertThat(studentFoods.get(0).path("name").asText()).isEqualTo("苹果");
        assertThat(studentFoods.get(0).path("enabled").asBoolean()).isTrue();
        assertThat(studentFoods.get(0).has("energyKcal100g")).isTrue();
        assertThat(studentFoods.get(0).has("servings")).isTrue();
        assertThat(studentFoods.get(0).has("allergenLabels")).isTrue();
        assertThat(expectOk(doGet(studentA, GROWTH + "/me/nutrition/foods?category=FRUIT")).size()).isGreaterThanOrEqualTo(1);
        expectError(doGet(studentA, GROWTH + "/me/nutrition/foods?category=NOPE"), 422, "VALIDATION_ERROR");

        // 查询不落库、不写审计，自由输入文本也不进入审计
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM meal_selections", Long.class)).isEqualTo(selectionsBefore);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM growth_reviews", Long.class)).isEqualTo(reviewsBefore);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs WHERE reason LIKE '%神秘料理%' OR reason LIKE '%鸡胸肉 150%'", Long.class)).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM audit_logs", Long.class)).isEqualTo(auditBefore);

        // 校验：二选一、上限、重复/不存在的供应、自由输入条数
        expectError(doPost(studentA, GROWTH + "/me/nutrition/lookup", map()), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/nutrition/lookup", map("offerIds", List.of(6), "foodText", "米饭")), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/nutrition/lookup", map("offerIds", List.of(6, 6))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/nutrition/lookup", map("offerIds", List.of(99999))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/nutrition/lookup", map("offerIds", List.of(1, 2, 3, 4, 5))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/nutrition/lookup",
                map("foodText", "米、面、蛋、肉、鱼、菜、果、奶、豆")), 422, "VALIDATION_ERROR");

        // 营养用途未授权 → 403 CONSENT_REQUIRED（撤回后请求，再恢复）
        expectOk(doPost(studentA, GROWTH + "/me/consents/NUTRITION/withdraw", null));
        expectError(doPost(studentA, GROWTH + "/me/nutrition/lookup", map("offerIds", List.of(6))), 403, "CONSENT_REQUIRED");
        expectError(doGet(studentA, GROWTH + "/me/nutrition/foods"), 403, "CONSENT_REQUIRED");
        expectOk(doPost(studentA, GROWTH + "/me/consents/NUTRITION/grant", map("version", "v1")));
    }

    @Test
    @Order(17)
    @DisplayName("模型路由热切换（V2.1 安全收紧）：学生/教师仅只读，管理员可切换并记录审计")
    void a8_modelRouteHotSwitch() throws Exception {
        // 未登录 → 401
        assertThat(mockMvc.perform(get(GROWTH + "/ai/model")).andReturn().getResponse().getStatus()).isEqualTo(401);
        assertThat(mockMvc.perform(post(GROWTH + "/ai/model")).andReturn().getResponse().getStatus()).isIn(401, 403);
        try {
            JsonNode state = expectOk(doGet(studentA, GROWTH + "/ai/model"));
            // 测试 profile 关闭外部模型；状态仍可查询，不含任何密钥字段
            assertThat(state.path("externalEnabled").asBoolean()).isFalse();
            assertThat(state.path("mode").asText()).isEqualTo("AUTO");
            assertThat(state.path("selectedKey").isNull()).isTrue();
            assertThat(state.path("options").get(0).path("key").asText()).isEqualTo("auto");
            assertThat(state.path("options").get(0).path("label").asText()).contains("自动路由");
            assertThat(state.toString()).doesNotContain("apiKey").doesNotContain("api-key").doesNotContain("sk-");

            // V2.1 P0 修复验证：学生与教师均无权全局切换模型（403 FORBIDDEN），且状态不被篡改
            JsonNode options = state.path("options");
            String switchKey = null;
            for (JsonNode option : options) {
                if (!"auto".equals(option.path("key").asText())) {
                    switchKey = option.path("key").asText();
                    break;
                }
            }
            String attemptedKey = switchKey != null ? switchKey : "auto";
            expectError(doPost(studentA, GROWTH + "/ai/model", map("key", attemptedKey)), 403, "FORBIDDEN");
            expectError(doPost(teacher1, GROWTH + "/ai/model", map("key", attemptedKey)), 403, "FORBIDDEN");
            JsonNode afterForbidden = expectOk(doGet(studentA, GROWTH + "/ai/model"));
            assertThat(afterForbidden.path("mode").asText()).isEqualTo("AUTO");
            assertThat(afterForbidden.path("selectedKey").isNull()).isTrue();

            long auditBefore = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM audit_logs WHERE action = 'MODEL_ROUTE_SWITCH'", Long.class);

            // 仅管理员可切换；若运行环境提供了可用备用模型（如系统环境变量 ZAI_API_KEY），切换后全局生效为 MANUAL
            if (switchKey != null) {
                JsonNode manual = expectOk(doPost(admin, GROWTH + "/ai/model", map("key", switchKey)));
                assertThat(manual.path("mode").asText()).isEqualTo("MANUAL");
                assertThat(manual.path("selectedKey").asText()).isEqualTo(switchKey);
                assertThat(manual.path("effectiveOrder")).hasSize(1);
                assertThat(manual.path("currentLabel").asText()).contains("手动指定");
                // 其他角色仅能读取同一全局状态
                JsonNode teacherView = expectOk(doGet(teacher1, GROWTH + "/ai/model"));
                assertThat(teacherView.path("mode").asText()).isEqualTo("MANUAL");
                assertThat(teacherView.path("selectedKey").asText()).isEqualTo(switchKey);
            }

            // 管理员恢复自动路由
            JsonNode auto = expectOk(doPost(admin, GROWTH + "/ai/model", map("key", "auto")));
            assertThat(auto.path("mode").asText()).isEqualTo("AUTO");
            assertThat(auto.path("selectedKey").isNull()).isTrue();
            assertThat(auto.path("effectiveOrder")).hasSize(options.size() - 1);

            long auditAfter = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM audit_logs WHERE action = 'MODEL_ROUTE_SWITCH'", Long.class);
            assertThat(auditAfter).isGreaterThan(auditBefore);

            // 未知模型 → 422；缺少 key → 422
            expectError(doPost(admin, GROWTH + "/ai/model", map("key", "no-such-model")), 422, "MODEL_ROUTE_UNAVAILABLE");
            expectError(doPost(admin, GROWTH + "/ai/model", map()), 422, "VALIDATION_ERROR");
        } finally {
            routeRegistry.switchTo("auto");
        }
    }

    @Test
    @Order(18)
    @DisplayName("V6/V8 增量表结构与数据库级安全约束：10 张 ext_ 表、单一默认模型、高风险转诊兜底")
    void v6_schemaAndSecurityGuards() {
        List<String> tables = jdbc.queryForList(
                "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'ext_%' ORDER BY TABLE_NAME",
                String.class);
        assertThat(tables).containsExactly(
                "ext_ai_audit_log",
                "ext_feature_flag",
                "ext_health_screening",
                "ext_llm_analysis_output",
                "ext_llm_provider_cfg",
                "ext_llm_switch_log",
                "ext_nutrition_advice",
                "ext_training_prescription",
                "ext_venue_cache",
                "ext_venue_placeholder_cfg");

        Integer placeholders = jdbc.queryForObject(
                "SELECT COUNT(*) FROM ext_venue_placeholder_cfg WHERE local_image_path LIKE '/static/placeholders/%'", Integer.class);
        assertThat(placeholders).isEqualTo(6);

        // 单一默认模型生成列唯一索引拦截两个 is_default=1
        try {
            jdbc.update("""
                    INSERT INTO ext_llm_provider_cfg
                    (provider_code, provider_name, base_url, model_name, api_key_cipher, is_default, is_enabled, health_status)
                    VALUES ('deepseek', 'DeepSeek', 'https://api.deepseek.com/v1', 'v6-test-a', 'cipher-a', 1, 1, 'HEALTHY')
                    """);
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO ext_llm_provider_cfg
                    (provider_code, provider_name, base_url, model_name, api_key_cipher, is_default, is_enabled, health_status)
                    VALUES ('zhipu', 'Zhipu', 'https://open.bigmodel.cn/api/paas/v4', 'v6-test-b', 'cipher-b', 1, 1, 'HEALTHY')
                    """))
                    .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
            int updated = jdbc.update(
                    "UPDATE ext_llm_provider_cfg SET health_status = 'UNHEALTHY' WHERE model_name = 'v6-test-a'");
            assertThat(updated).isEqualTo(1);
        } finally {
            jdbc.update("DELETE FROM ext_llm_provider_cfg WHERE model_name IN ('v6-test-a', 'v6-test-b')");
        }

        // 高风险个体 DB 级 CHECK 兜底：仅允许 REFERRAL_ONLY + 空处方 + 非空转诊建议
        Long studentId = jdbc.queryForObject("SELECT id FROM users WHERE login = 'student_a'", Long.class);
        Long testId = jdbc.queryForObject(
                "SELECT id FROM tests WHERE student_id = ? ORDER BY id DESC LIMIT 1", Long.class, studentId);
        try {
            org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO ext_training_prescription
                    (test_record_id, screening_level, fitt_vp_draft, referral_advice, state)
                    VALUES (?, 'HIGH', NULL, '请先前往校医院评估', 'APPROVED')
                    """, testId))
                    .isInstanceOf(org.springframework.dao.DataAccessException.class)
                    .hasMessageContaining("Check constraint");

            org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO ext_training_prescription
                    (test_record_id, screening_level, fitt_vp_draft, referral_advice, state)
                    VALUES (?, 'HIGH', '{"F":"3/w"}', '请先前往校医院评估', 'REFERRAL_ONLY')
                    """, testId))
                    .isInstanceOf(org.springframework.dao.DataAccessException.class)
                    .hasMessageContaining("Check constraint");

            org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.update("""
                    INSERT INTO ext_training_prescription
                    (test_record_id, screening_level, fitt_vp_draft, referral_advice, state)
                    VALUES (?, 'HIGH', NULL, NULL, 'REFERRAL_ONLY')
                    """, testId))
                    .isInstanceOf(org.springframework.dao.DataAccessException.class);

            int okRows = jdbc.update("""
                    INSERT INTO ext_training_prescription
                    (test_record_id, screening_level, fitt_vp_draft, referral_advice, state)
                    VALUES (?, 'HIGH', NULL, '请先前往校医院或医疗机构评估', 'REFERRAL_ONLY')
                    """, testId);
            assertThat(okRows).isEqualTo(1);
        } finally {
            jdbc.update("DELETE FROM ext_training_prescription WHERE test_record_id = ? AND screening_level = 'HIGH'", testId);
        }

        // 处方状态机 CHECK：APPROVED 必须有草案、复核人与复核时间
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO ext_training_prescription
                (test_record_id, screening_level, fitt_vp_draft, state)
                VALUES (?, 'LOW', '{\"F\":\"3/w\"}', 'APPROVED')
                """, testId))
                .isInstanceOf(org.springframework.dao.DataAccessException.class);
    }

    @Test
    @Order(19)
    @DisplayName("通用食物营养库：预置与管理员 CRUD、乐观锁、权限；大模型检索关闭时提示不可用；学生自由输入立即可查新入库食物（非写死）")
    void a11_foodLibrary() throws Exception {
        // 1) 权限：学生不能访问；教师只读；写入与模型检索仅管理员
        expectError(doGet(studentA, GROWTH + "/admin/foods"), 403, "FORBIDDEN");
        JsonNode teacherFoods = expectOk(doGet(teacher1, GROWTH + "/admin/foods"));
        assertThat(teacherFoods.size()).isGreaterThan(0);
        long seedFoodId = teacherFoods.get(0).path("id").asLong();
        expectError(doPost(teacher1, GROWTH + "/admin/foods", map("name", "教师新建食物")), 403, "FORBIDDEN");
        expectError(doPut(teacher1, GROWTH + "/admin/foods/" + seedFoodId, map("name", "教师修改食物")), 403, "FORBIDDEN");
        expectError(doPost(teacher1, GROWTH + "/admin/foods/llm-lookup", map("names", List.of("煎饼果子"))), 403, "FORBIDDEN");

        // 2) 管理员列表：菜品换算条目 + 校外常见食物（来自数据库迁移数据，不是代码写死）
        JsonNode foods = expectOk(doGet(admin, GROWTH + "/admin/foods"));
        assertThat(foods.size()).isGreaterThanOrEqualTo(45);
        JsonNode rice = null;
        for (JsonNode f : foods) {
            if ("米饭".equals(f.path("name").asText())) {
                rice = f;
            }
        }
        assertThat(rice).isNotNull();
        assertThat(rice.path("energyKcal100g").asDouble()).isEqualTo(116.0);
        assertThat(rice.path("proteinG100g").asDouble()).isEqualTo(2.6);
        assertThat(rice.path("defaultServingG").asInt()).isEqualTo(200);
        assertThat(rice.path("source").asText()).isEqualTo("SEED");
        assertThat(rice.path("sourceLabel").asText()).isEqualTo("预置数据");
        assertThat(rice.path("aliases").toString()).contains("白米饭");
        JsonNode fruit = expectOk(doGet(admin, GROWTH + "/admin/foods?category=FRUIT&keyword=苹果"));
        assertThat(fruit.size()).isEqualTo(1);
        assertThat(fruit.get(0).path("name").asText()).isEqualTo("苹果");
        assertThat(expectOk(doGet(admin, GROWTH + "/admin/foods?keyword=不存在食物xyz")).size()).isZero();

        // 3) 手动新建（每 100 克口径 + 份量）
        JsonNode created = expectOk(doPost(admin, GROWTH + "/admin/foods", map(
                "name", "螺蛳粉", "aliases", List.of("柳州螺蛳粉", "螺粉"), "category", "MIXED",
                "energyKcal100g", 128.0, "proteinG100g", 4.2, "fatG100g", 4.6, "carbG100g", 16.5, "sodiumMg100g", 350.0,
                "defaultServingG", 400, "servingLabel", "一碗",
                "servings", List.of(map("label", "碗", "grams", 400), map("label", "小碗", "grams", 300)),
                "allergens", List.of("GLUTEN", "PEANUT"), "allergenInfoComplete", true)));
        long foodId = created.path("id").asLong();
        assertThat(created.path("source").asText()).isEqualTo("ADMIN");
        assertThat(created.path("categoryLabel").asText()).isEqualTo("复合餐食");
        assertThat(created.path("allergenLabels").toString()).contains("含麸质谷物").contains("花生");

        // 重名 / 能量超范围 / 非法过敏原 / 缺必填 → 422
        expectError(doPost(admin, GROWTH + "/admin/foods", map("name", "螺蛳粉", "category", "MIXED",
                "energyKcal100g", 128.0, "proteinG100g", 4.2, "fatG100g", 4.6, "carbG100g", 16.5, "defaultServingG", 400)),
                422, "VALIDATION_ERROR");
        expectError(doPost(admin, GROWTH + "/admin/foods", map("name", "超能量食物", "category", "OTHER",
                "energyKcal100g", 950.0, "proteinG100g", 1.0, "fatG100g", 1.0, "carbG100g", 1.0, "defaultServingG", 100)),
                422, "VALIDATION_ERROR");
        expectError(doPost(admin, GROWTH + "/admin/foods", map("name", "坏过敏原", "category", "OTHER",
                "energyKcal100g", 100.0, "proteinG100g", 1.0, "fatG100g", 1.0, "carbG100g", 1.0, "defaultServingG", 100,
                "allergens", List.of("DUST"))), 422, "VALIDATION_ERROR");

        // 4) 学生自由输入立即可查（数据来自后台营养库而非代码写死）：螺蛳粉一碗(400g) → 512 千卡 / 蛋白 16.8 / 脂肪 18.4 / 碳水 66 / 钠 1400
        JsonNode est = expectOk(doPost(studentA, GROWTH + "/me/nutrition/lookup", map("foodText", "螺蛳粉一碗")));
        JsonNode item = est.path("items").get(0);
        assertThat(item.path("source").asText()).isEqualTo("LIBRARY");
        assertThat(item.path("sourceLabel").asText()).isEqualTo("食物营养库");
        assertThat(item.path("matchedName").asText()).isEqualTo("螺蛳粉");
        assertThat(item.path("grams").asDouble()).isEqualTo(400.0);
        assertThat(item.path("energyKcal").asDouble()).isEqualTo(512.0);
        assertThat(item.path("proteinG").asDouble()).isEqualTo(16.8);
        assertThat(item.path("fatG").asDouble()).isEqualTo(18.4);
        assertThat(item.path("carbG").asDouble()).isEqualTo(66.0);
        assertThat(item.path("sodiumMg").asDouble()).isEqualTo(1400.0);
        assertThat(item.path("allergens").toString()).contains("GLUTEN").contains("PEANUT");
        assertThat(item.path("allergenLabels").toString()).contains("含麸质谷物").contains("花生");
        assertThat(item.path("allergenInfoComplete").asBoolean()).isTrue();
        assertThat(est.path("totalEnergyKcal").asDouble()).isEqualTo(512.0);

        // 5) 修改：乐观锁冲突 409；正常更新后停用 → 学生查询不再匹配（未收录）
        expectError(doPut(admin, GROWTH + "/admin/foods/" + foodId, map("name", "螺蛳粉", "category", "MIXED",
                "energyKcal100g", 130.0, "proteinG100g", 4.2, "fatG100g", 4.6, "carbG100g", 16.5, "defaultServingG", 400,
                "expectedLockVersion", 99)), 409, "LOCK_CONFLICT");
        JsonNode updated = expectOk(doPut(admin, GROWTH + "/admin/foods/" + foodId, map("name", "螺蛳粉", "category", "MIXED",
                "energyKcal100g", 130.0, "proteinG100g", 4.2, "fatG100g", 4.6, "carbG100g", 16.5, "sodiumMg100g", 350.0,
                "defaultServingG", 400, "servingLabel", "一碗", "servings", List.of(map("label", "碗", "grams", 400)),
                "allergens", List.of("GLUTEN"), "enabled", false, "expectedLockVersion", created.path("lockVersion").asInt())));
        assertThat(updated.path("energyKcal100g").asDouble()).isEqualTo(130.0);
        assertThat(updated.path("enabled").asBoolean()).isFalse();
        assertThat(updated.path("lockVersion").asInt()).isEqualTo(1);
        JsonNode afterDisable = expectOk(doPost(studentA, GROWTH + "/me/nutrition/lookup", map("foodText", "螺蛳粉一碗")));
        assertThat(afterDisable.path("items").get(0).path("known").asBoolean()).isFalse();
        assertThat(afterDisable.path("items").get(0).path("source").asText()).isEqualTo("UNKNOWN");
        // 停用后学生端浏览食物营养库也不再返回该食物
        assertThat(expectOk(doGet(studentA, GROWTH + "/me/nutrition/foods?keyword=螺蛳粉")).size()).isZero();

        // 6) 大模型检索：测试环境外部模型关闭 → 422 MODEL_UNAVAILABLE；参数校验
        expectError(doPost(admin, GROWTH + "/admin/foods/llm-lookup", map("names", List.of("煎饼果子"))), 422, "MODEL_UNAVAILABLE");
        expectError(doPost(admin, GROWTH + "/admin/foods/llm-lookup", map("names", List.of())), 422, "VALIDATION_ERROR");
        expectError(doPost(admin, GROWTH + "/admin/foods/llm-lookup", map("names", List.of("兰州拉面", "兰州拉面"))), 422, "VALIDATION_ERROR");
        expectError(doPost(admin, GROWTH + "/admin/foods/llm-lookup", map("names", List.of("一", "二", "三", "四", "五", "六"))), 422, "VALIDATION_ERROR");
    }

    @Test
    @Order(99)
    @DisplayName("日期时间区间：周起始 + 精确到秒的可用区间校验、预览、确认与秒级改期")
    void exactDateTimeWindowsPreviewConfirmAndReschedule() throws Exception {
        Map<String, Object> base = map("focus", "run50", "weekStart", "2026-12-28", "venue", "TRACK",
                "maxMinutes", 20, "equipment", List.of(), "targetSessions", 2,
                "availabilityWindows", List.of(
                        map("startAt", "2026-12-29T19:00:15", "endAt", "2026-12-29T19:40:15"),
                        map("startAt", "2026-12-31T19:05:30", "endAt", "2026-12-31T19:45:30")));

        // 校验：非周一、结束不晚于开始、区间过短、超出计划周、重叠/同时段重复、早于当前时间、空列表
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-29",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of(
                        map("startAt", "2026-12-29T19:00:00", "endAt", "2026-12-29T19:40:00")))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-28",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of(
                        map("startAt", "2026-12-29T19:40:00", "endAt", "2026-12-29T19:00:00")))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-28",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of(
                        map("startAt", "2026-12-29T19:00:00", "endAt", "2026-12-29T19:10:00")))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-28",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of(
                        map("startAt", "2026-12-27T19:00:00", "endAt", "2026-12-27T19:40:00")))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-28",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of(
                        map("startAt", "2026-12-29T19:00:00", "endAt", "2026-12-29T20:00:00"),
                        map("startAt", "2026-12-29T19:30:00", "endAt", "2026-12-29T20:30:00")))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-28",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of(
                        map("startAt", "2026-12-29T09:00:00", "endAt", "2026-12-29T09:40:00"),
                        map("startAt", "2026-12-29T10:00:00", "endAt", "2026-12-29T10:40:00")))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-21",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of(
                        map("startAt", "2026-12-25T10:00:00", "endAt", "2026-12-25T10:40:00")))), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("focus", "run50", "weekStart", "2026-12-28",
                "venue", "TRACK", "maxMinutes", 20, "availabilityWindows", List.of())), 422, "VALIDATION_ERROR");

        // 合法预览：选定下周（2026-12-28 起）精确到秒的 2 个区间，不受本周旧计划影响
        JsonNode preview = expectOk(doPost(studentA, GROWTH + "/me/plans/preview", base));
        assertThat(preview.path("weekStart").asText()).isEqualTo("2026-12-28");
        assertThat(preview.path("feasible").asBoolean()).isTrue();
        JsonNode sessions = preview.path("sessions");
        assertThat(sessions).hasSize(2);
        assertThat(sessions.get(0).path("date").asText()).isEqualTo("2026-12-29");
        assertThat(sessions.get(0).path("startTime").asText()).isEqualTo("19:00:15");
        assertThat(sessions.get(1).path("date").asText()).isEqualTo("2026-12-31");
        assertThat(sessions.get(1).path("startTime").asText()).isEqualTo("19:05:30");

        JsonNode plan = expectOk(doPost(studentA, GROWTH + "/me/plans/confirm",
                map("previewId", preview.path("previewId").asText(), "idempotencyKey", "EXT-WINDOW-1")));
        assertThat(plan.path("weekStart").asText()).isEqualTo("2026-12-28");
        assertThat(plan.path("sessions").get(0).path("startTime").asText()).isEqualTo("19:00:15");
        assertThat(plan.path("sessions").get(1).path("startTime").asText()).isEqualTo("19:05:30");
        long sessionId = plan.path("sessions").get(0).path("id").asLong();

        // 秒级改期：改到 2026-12-30 08:15:45，校验过短/过去/缺结束时间
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionId + "/reschedule",
                map("startAt", "2026-12-30T08:15:45", "endAt", "2026-12-30T08:25:45")), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionId + "/reschedule",
                map("startAt", "2026-12-24T08:15:45", "endAt", "2026-12-24T08:45:45")), 422, "VALIDATION_ERROR");
        expectError(doPost(studentA, GROWTH + "/me/sessions/" + sessionId + "/reschedule",
                map("startAt", "2026-12-30T08:15:45")), 422, "VALIDATION_ERROR");
        JsonNode rescheduled = expectOk(doPost(studentA, GROWTH + "/me/sessions/" + sessionId + "/reschedule",
                map("startAt", "2026-12-30T08:15:45", "endAt", "2026-12-30T08:45:45")));
        assertThat(rescheduled.path("date").asText()).isEqualTo("2026-12-30");
        assertThat(rescheduled.path("slot").asText()).isEqualTo("MORNING");
        assertThat(rescheduled.path("startTime").asText()).isEqualTo("08:15:45");

        // 多周计划互不覆盖：默认仍优先展示本周计划，可通过 planId 查看新生成的未来周计划
        long futurePlanId = plan.path("id").asLong();
        JsonNode defaultCurrent = expectOk(doGet(studentA, GROWTH + "/me/plans/current"));
        Long currentWeekActiveId = jdbc.query(
                "SELECT id FROM growth_plans WHERE student_id=4 AND week_start=? AND status IN ('ACTIVE','PAUSED') ORDER BY version DESC LIMIT 1",
                rs -> rs.next() ? rs.getLong(1) : null, WEEK);
        if (currentWeekActiveId != null) {
            assertThat(defaultCurrent.path("id").asLong()).isEqualTo(currentWeekActiveId);
            assertThat(defaultCurrent.path("weekStart").asText()).isEqualTo(WEEK);
        }
        JsonNode selectedFuture = expectOk(doGet(studentA, GROWTH + "/me/plans/current?planId=" + futurePlanId));
        assertThat(selectedFuture.path("id").asLong()).isEqualTo(futurePlanId);
        assertThat(selectedFuture.path("weekStart").asText()).isEqualTo("2026-12-28");
        expectError(doGet(studentB, GROWTH + "/me/plans/current?planId=" + futurePlanId), 403, "PLAN_FORBIDDEN");
        expectError(doGet(studentA, GROWTH + "/me/plans/current?planId=99999999"), 404, "PLAN_NOT_FOUND");
    }

    @Test
    @Order(100)
    @DisplayName("计划过期：计划周已结束且无后续课次时自动转为 EXPIRED，禁止打卡/改期/调整/暂停/恢复；跨周改期课次仍可执行")
    void planAutoExpiresAfterWeekEnd() throws Exception {
        // 学生丙：上一周（2026-12-14 起）的 ACTIVE 计划，两个课次都已在固定测试日 2026-12-25 之前
        jdbc.update("INSERT INTO growth_plans(id, student_id, test_id, test_revision, batch_id, week_start, goal_item_code, " +
                        "goal_item_name, status, strategy_version, source_revision, version, lock_version, confirmed_at) " +
                        "VALUES(9001, 6, 106, 1, 2, '2026-12-14', 'run50', '50 米跑', 'ACTIVE', 'PLAN-STRATEGY-v1', " +
                        "'test:106:r1', 1, 0, '2026-12-14 09:00:00')");
        insertExpiredTestSession(9001, 9001, "2026-12-15", 2);
        insertExpiredTestSession(9002, 9001, "2026-12-17", 4);

        // 历史查询触发自动过期
        JsonNode history = expectOk(doGet(studentC, GROWTH + "/me/plans/history"));
        JsonNode expiredItem = null;
        for (JsonNode item : history) {
            if (item.path("id").asLong() == 9001) expiredItem = item;
        }
        assertThat(expiredItem).isNotNull();
        assertThat(expiredItem.path("status").asText()).isEqualTo("EXPIRED");
        assertThat(jdbc.queryForObject("SELECT status FROM growth_plans WHERE id=9001", String.class)).isEqualTo("EXPIRED");

        // 查看详情：只读，展示已过期原因
        JsonNode expiredView = expectOk(doGet(studentC, GROWTH + "/me/plans/current?planId=9001"));
        assertThat(expiredView.path("status").asText()).isEqualTo("EXPIRED");
        assertThat(expiredView.path("statusLabel").asText()).isEqualTo("已过期");
        assertThat(expiredView.path("editable").asBoolean()).isFalse();
        assertThat(expiredView.path("editableNote").asText()).contains("计划已过期").contains("不能继续打卡");
        assertThat(expiredView.path("notices").toString()).contains("自动过期");

        // 后端执行入口全部拦截
        expectError(doPost(studentC, GROWTH + "/me/sessions/9001/log",
                map("outcome", "DONE", "actualMinutes", 10, "rpe", 4)), 409, "PLAN_EXPIRED");
        expectError(doPost(studentC, GROWTH + "/me/sessions/9001/reschedule",
                map("newDate", "2026-12-26", "slot", "MORNING")), 409, "PLAN_EXPIRED");
        expectError(doPost(studentC, GROWTH + "/me/plans/9001/adjustments",
                map("type", "REST", "sessionId", 9001)), 409, "PLAN_EXPIRED");
        expectError(doPost(studentC, GROWTH + "/me/plans/9001/pause",
                map("reasonCode", "MANUAL")), 409, "PLAN_EXPIRED");

        // PAUSED 的过期计划同样不能申请恢复（即使已有旧暂停状态），也不会生成待审核恢复申请
        jdbc.update("UPDATE growth_plans SET status='PAUSED', pause_reason='MANUAL', pause_note='测试', lock_version=lock_version+1 WHERE id=9001");
        expectError(doPost(studentC, GROWTH + "/me/plans/9001/resume-request",
                map("note", "尝试恢复过期计划")), 409, "PLAN_EXPIRED");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM plan_adjustments WHERE plan_id=9001 AND type='RESUME'",
                Integer.class)).isZero();
        // 再次读取计划历史时，暂停中的过期计划会落库为 EXPIRED
        JsonNode historyAgain = expectOk(doGet(studentC, GROWTH + "/me/plans/history"));
        JsonNode expiredAgain = null;
        for (JsonNode item : historyAgain) {
            if (item.path("id").asLong() == 9001) expiredAgain = item;
        }
        assertThat(expiredAgain).isNotNull();
        assertThat(expiredAgain.path("status").asText()).isEqualTo("EXPIRED");
        assertThat(jdbc.queryForObject("SELECT status FROM growth_plans WHERE id=9001", String.class)).isEqualTo("EXPIRED");

        // 学生乙：上周计划有一节已改期至本周六（2026-12-26，仍未到期），暂不过期，仍可继续执行
        jdbc.update("INSERT INTO growth_plans(id, student_id, test_id, test_revision, batch_id, week_start, goal_item_code, " +
                        "goal_item_name, status, strategy_version, source_revision, version, lock_version, confirmed_at) " +
                        "VALUES(9002, 5, 105, 1, 2, '2026-12-14', 'run50', '50 米跑', 'ACTIVE', 'PLAN-STRATEGY-v1', " +
                        "'test:105:r1', 1, 0, '2026-12-14 09:00:00')");
        insertExpiredTestSession(9003, 9002, "2026-12-26", 6);
        JsonNode historyB = expectOk(doGet(studentB, GROWTH + "/me/plans/history"));
        JsonNode carryOver = null;
        for (JsonNode item : historyB) {
            if (item.path("id").asLong() == 9002) carryOver = item;
        }
        assertThat(carryOver).isNotNull();
        assertThat(carryOver.path("status").asText()).isEqualTo("ACTIVE");
        JsonNode carryView = expectOk(doGet(studentB, GROWTH + "/me/plans/current?planId=9002"));
        assertThat(carryView.path("editable").asBoolean()).isTrue();

        // 本周计划：所有课次日期已过且均已处理（取消或打卡），没有可执行课次时也自动过期
        jdbc.update("INSERT INTO growth_plans(id, student_id, test_id, test_revision, batch_id, week_start, goal_item_code, " +
                        "goal_item_name, status, strategy_version, source_revision, version, lock_version, confirmed_at) " +
                        "VALUES(9003, 4, 103, 1, 3, '2026-12-21', 'run50', '50 米跑', 'ACTIVE', 'PLAN-STRATEGY-v1', " +
                        "'test:103:r1', 99, 0, '2026-12-21 09:00:00')");
        jdbc.update("INSERT INTO plan_sessions(id, plan_id, session_date, week_day, slot, start_time, template_id, " +
                "template_code, template_version, template_snapshot, duration_minutes, intensity_low, intensity_high, " +
                "reason, status) VALUES(9004, 9003, '2026-12-23', 3, 'EVENING', '19:00:00', 1, 'SPRINT_STARTS', 1, " +
                "'{}', 15, 4, 6, '已处理课次测试', 'CANCELLED')");
        JsonNode historyHandled = expectOk(doGet(studentA, GROWTH + "/me/plans/history"));
        JsonNode handledItem = null;
        for (JsonNode item : historyHandled) {
            if (item.path("id").asLong() == 9003) handledItem = item;
        }
        assertThat(handledItem).isNotNull();
        assertThat(handledItem.path("status").asText()).isEqualTo("EXPIRED");

        // 清理测试夹具，避免影响其他测试类
        jdbc.update("DELETE FROM plan_sessions WHERE id IN (9001, 9002, 9003, 9004)");
        jdbc.update("DELETE FROM growth_plans WHERE id IN (9001, 9002, 9003)");
    }

    private void insertExpiredTestSession(long sessionId, long planId, String date, int weekDay) {
        jdbc.update("INSERT INTO plan_sessions(id, plan_id, session_date, week_day, slot, start_time, template_id, " +
                        "template_code, template_version, template_snapshot, duration_minutes, intensity_low, intensity_high, " +
                        "reason, status) VALUES(?, ?, ?, ?, 'EVENING', '19:00:00', 1, 'SPRINT_STARTS', 1, '{}', 15, 4, 6, " +
                        "'过期计划测试课次', 'SCHEDULED')",
                sessionId, planId, date, weekDay);
    }
}
