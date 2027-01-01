package com.healthcheck.growth;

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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 训练指南 → 周训练计划三步闭环验收（真实 MySQL 测试库 + Flyway clean/migrate + MockMvc）：
 * 1) 仅传 prescriptionId 即可按已审核指南一键生成预览（自动带入默认可用星期/晚上时段、次数、时长）；
 * 2) 指南运动类型、强度区间与安全提示写入每次训练的内容与注意事项；
 * 3) growth_plans 持久化 prescription_id/快照，打卡、周报与教师复查均可追溯。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PrescriptionPlanLinkIntegrationTest {

    private static final String CSRF = "X-XSRF-TOKEN";
    private static final String GROWTH = "/api/v1/growth";
    private static final String DEMO_PASSWORD = "Demo@1234";

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) {
        registry.add("app.growth.enabled", () -> "true");
        registry.add("app.ext-v2.enabled", () -> "true");
        registry.add("app.ext-v2.bootstrap-from-env", () -> "false");
        registry.add("app.ext-v2.crypto-key", () -> "test-ext-v2-secret-key-1234567890");
    }

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbc;

    private Session studentA;
    private Session teacher1;
    private long prescriptionId;
    private long planId;
    private String weekStart;

    private record Session(MockHttpSession session, String csrf) {
    }

    @BeforeAll
    void seed() throws Exception {
        flyway.clean();
        flyway.migrate();

        // student_a（users.id=4）在当前生效的已发布成绩上关联一份已通过教师复核的训练指南。
        publishTest(9001, 1, 4, "8.40", "190");
        jdbc.update("INSERT INTO ext_training_prescription(test_record_id, screening_level, fitt_vp_draft, state, " +
                        "reviewer_id, reviewer_name, reviewed_at, lock_version) VALUES (?, 'LOW', ?, 'APPROVED', 2, '测试教师', ?, 2)",
                9001L, """
                        {
                          "focusItems": ["run50"],
                          "frequency": {"sessionsPerWeek": 3},
                          "intensity": {"rpeLow": 4, "rpeHigh": 6, "note": "中等强度"},
                          "time": {"minutesLow": 20, "minutesHigh": 45},
                          "type": {
                            "aerobic": ["慢跑", "快走"],
                            "strength": ["自重深蹲"],
                            "flexibility": ["拉伸"]
                          },
                          "volume": "每周累计约 90 分钟中等强度活动",
                          "progression": "连续两周无不适后再小幅增加时长",
                          "safety": ["出现胸痛、头晕或关节剧痛立即停止并联系教师", "训练前充分热身 5 分钟"]
                        }
                        """, "2026-12-29 10:00:00");
        prescriptionId = jdbc.queryForObject("SELECT MAX(id) FROM ext_training_prescription", Long.class);

        studentA = login("student_a");
        teacher1 = login("teacher1");
        for (String purpose : List.of("PROFILE", "TRAINING")) {
            expectOk(doPost(studentA, GROWTH + "/me/consents/" + purpose + "/grant", map("version", "v1")));
        }
    }

    private void publishTest(long id, long batchId, long studentId, String run50, String jump) {
        BigDecimal r50 = new BigDecimal(run50);
        BigDecimal jp = new BigDecimal(jump);
        int r50Rule = r50.compareTo(new BigDecimal("8.00")) < 0 ? 1 : (r50.compareTo(new BigDecimal("9.00")) < 0 ? 2 : 3);
        BigDecimal r50Pts = r50Rule == 1 ? new BigDecimal("90.00") : (r50Rule == 2 ? new BigDecimal("80.00") : new BigDecimal("70.00"));
        int jpRule = jp.compareTo(new BigDecimal("180")) < 0 ? 4 : (jp.compareTo(new BigDecimal("200")) < 0 ? 5 : 6);
        BigDecimal jpPts = jpRule == 4 ? new BigDecimal("70.00") : (jpRule == 5 ? new BigDecimal("80.00") : new BigDecimal("90.00"));
        BigDecimal total = r50Pts.multiply(new BigDecimal("0.40")).add(jpPts.multiply(new BigDecimal("0.6000")))
                .setScale(1, RoundingMode.HALF_UP);
        jdbc.update("INSERT INTO tests (id, batch_id, student_id, revision, group_code, rule_set_id, status, attempt_type, total, " +
                        "bonus_points, grade, is_current, scored_at, published_at) VALUES (?,?,?,1,'DEMO',1,'PUBLISHED','REGULAR',?,0,'测试等级',1,?,?)",
                id, batchId, studentId, total, "2026-12-28 09:00:00", "2026-12-28 09:00:00");
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) VALUES (?,?,?,?,?,?,?)",
                id, "run50", r50, "s", r50Rule, r50Pts, r50Pts.multiply(new BigDecimal("0.40")).setScale(4, RoundingMode.HALF_UP));
        jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) VALUES (?,?,?,?,?,?,?)",
                id, "jump", jp, "cm", jpRule, jpPts, jpPts.multiply(new BigDecimal("0.6000")).setScale(4, RoundingMode.HALF_UP));
    }

    private Session login(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        MvcResult csrfResult = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        String token = json(csrfResult).path("token").asText();
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(map("login", login, "password", DEMO_PASSWORD)))).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        MockHttpSession authed = (MockHttpSession) result.getRequest().getSession(false);
        MvcResult csrf2 = mockMvc.perform(get("/api/v1/auth/csrf").session(authed)).andReturn();
        return new Session(authed, json(csrf2).path("token").asText());
    }

    private JsonNode json(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private Map<String, Object> map(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private MvcResult doGet(Session s, String path) throws Exception {
        return mockMvc.perform(get(path).session(s.session)).andReturn();
    }

    private MvcResult doPost(Session s, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder b = post(path).session(s.session).header(CSRF, s.csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(payload));
        return mockMvc.perform(b).andReturn();
    }

    private JsonNode expectOk(MvcResult r) throws Exception {
        assertThat(r.getResponse().getStatus())
                .as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);
        return json(r);
    }

    private JsonNode expectError(MvcResult r, int status, String code) throws Exception {
        assertThat(r.getResponse().getStatus())
                .as("body=%s", r.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(status);
        JsonNode node = json(r);
        assertThat(node.path("code").asText()).isEqualTo(code);
        return node;
    }

    @Test
    @DisplayName("按指南一键生成预览 → 确认落库 → 打卡/周报/教师复查全链路可追溯")
    void endToEndPrescriptionPlanTraceability() throws Exception {
        // 0) 安全门控：未通过复核与高风险转诊处方均不能用于生成计划。
        jdbc.update("INSERT INTO ext_training_prescription(test_record_id, screening_level, fitt_vp_draft, state) " +
                "VALUES (9001, 'LOW', JSON_OBJECT('focusItems', JSON_ARRAY('run50')), 'PENDING_REVIEW')");
        long pendingId = jdbc.queryForObject("SELECT MAX(id) FROM ext_training_prescription", Long.class);
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("prescriptionId", pendingId)),
                409, "PRESCRIPTION_NOT_APPROVED");
        jdbc.update("INSERT INTO ext_training_prescription(test_record_id, screening_level, fitt_vp_draft, referral_advice, state) " +
                "VALUES (9001, 'HIGH', NULL, '建议尽快就医评估', 'REFERRAL_ONLY')");
        long highId = jdbc.queryForObject("SELECT MAX(id) FROM ext_training_prescription", Long.class);
        expectError(doPost(studentA, GROWTH + "/me/plans/preview", map("prescriptionId", highId)),
                409, "PRESCRIPTION_HIGH_RISK");

        // 1) 一键预览：只传 prescriptionId，后端自动带入关注项目、次数、时长与默认可用星期/晚上时段。
        JsonNode preview = expectOk(doPost(studentA, GROWTH + "/me/plans/preview", map("prescriptionId", prescriptionId)));
        assertThat(preview.path("previewId").asText()).isNotBlank();
        assertThat(preview.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
        assertThat(preview.path("focusItemCode").asText()).isEqualTo("run50");
        assertThat(preview.path("targetSessions").asInt()).isEqualTo(3);
        assertThat(preview.path("feasible").asBoolean()).isTrue();
        JsonNode previewSource = preview.path("prescriptionSource");
        assertThat(previewSource.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
        assertThat(previewSource.path("reviewerName").asText()).isEqualTo("测试教师");
        assertThat(previewSource.path("contentSummary").asText()).contains("有氧：慢跑、快走", "力量：自重深蹲", "柔韧：拉伸");
        assertThat(previewSource.path("intensitySummary").asText()).contains("RPE 4–6", "中等强度");
        assertThat(previewSource.path("safety").toString()).contains("出现胸痛、头晕或关节剧痛立即停止并联系教师", "训练前充分热身 5 分钟");

        JsonNode sessions = preview.path("sessions");
        assertThat(sessions.size()).isEqualTo(3);
        // 默认可用星期：3 次/周 → 周一、周三、周五；默认时段：晚上（19:00）。
        for (int i = 0; i < sessions.size(); i++) {
            JsonNode s = sessions.get(i);
            assertThat(s.path("day").asInt()).isEqualTo(List.of(1, 3, 5).get(i));
            assertThat(s.path("slot").asText()).isEqualTo("EVENING");
            assertThat(s.path("startTime").asText()).isEqualTo("19:00");
            assertThat(s.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
            assertThat(s.path("prescriptionGuide").asText()).contains("有氧：慢跑、快走", "RPE 4–6");
            assertThat(s.path("description").asText()).contains("训练指南要点", "有氧：慢跑、快走", "RPE 4–6");
            assertThat(s.path("stopTips").asText()).contains("训练指南安全提示", "出现胸痛、头晕或关节剧痛立即停止并联系教师");
            assertThat(s.path("reason").asText()).contains("训练指南 #" + prescriptionId);
        }
        assertThat(preview.path("notes").toString()).contains("训练指南 #" + prescriptionId);
        assertThat(jdbc.queryForObject("SELECT prescription_id FROM plan_previews WHERE preview_no=?",
                Long.class, preview.path("previewId").asText())).isEqualTo(prescriptionId);
        assertThat(jdbc.queryForObject("SELECT prescription_snapshot IS NOT NULL FROM plan_previews WHERE preview_no=?",
                Integer.class, preview.path("previewId").asText())).isEqualTo(1);

        // 2) 确认计划：预览后指南若被重新复核（lock_version 变化）则拒绝确认并要求重新预览。
        jdbc.update("UPDATE ext_training_prescription SET lock_version = lock_version + 1 WHERE id = ?", prescriptionId);
        expectError(doPost(studentA, GROWTH + "/me/plans/confirm",
                map("previewId", preview.path("previewId").asText(), "idempotencyKey", "RX-K1")), 409, "PRESCRIPTION_CHANGED");
        jdbc.update("UPDATE ext_training_prescription SET lock_version = lock_version - 1 WHERE id = ?", prescriptionId);
        // 持久化 prescription_id 与快照，并把指南要点写入每条 plan_sessions 快照。
        JsonNode plan = expectOk(doPost(studentA, GROWTH + "/me/plans/confirm",
                map("previewId", preview.path("previewId").asText(), "idempotencyKey", "RX-K1")));
        planId = plan.path("id").asLong();
        weekStart = plan.path("weekStart").asText();
        assertThat(plan.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
        assertThat(plan.path("prescriptionSource").path("reviewerName").asText()).isEqualTo("测试教师");
        assertThat(plan.path("sessions").size()).isEqualTo(3);
        for (JsonNode s : plan.path("sessions")) {
            assertThat(s.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
            assertThat(s.path("prescriptionGuide").asText()).contains("运动类型", "RPE 4–6");
            assertThat(s.path("prescriptionSafety").toString()).contains("训练前充分热身 5 分钟");
            assertThat(s.path("description").asText()).contains("训练指南要点", "自重深蹲");
            assertThat(s.path("stopTips").asText()).contains("出现胸痛、头晕或关节剧痛立即停止并联系教师");
        }
        Map<String, Object> planRow = jdbc.queryForMap(
                "SELECT prescription_id, prescription_snapshot FROM growth_plans WHERE id=?", planId);
        assertThat(((Number) planRow.get("prescription_id")).longValue()).isEqualTo(prescriptionId);
        assertThat(planRow.get("prescription_snapshot")).isNotNull();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM plan_sessions WHERE plan_id=? " +
                        "AND JSON_UNQUOTE(JSON_EXTRACT(template_snapshot, '$.prescriptionId')) = ?",
                Integer.class, planId, String.valueOf(prescriptionId))).isEqualTo(3);

        // 3) 打卡：返回的课次仍可追溯到指南编号、指南要点与安全提示。
        long sessionId = plan.path("sessions").get(0).path("id").asLong();
        JsonNode logged = expectOk(doPost(studentA, GROWTH + "/me/sessions/" + sessionId + "/log",
                map("outcome", "DONE", "actualMinutes", 15, "rpe", 5, "discomfort", false)));
        JsonNode loggedSession = logged.path("session");
        assertThat(loggedSession.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
        assertThat(loggedSession.path("prescriptionGuide").asText()).contains("RPE 4–6");
        assertThat(loggedSession.path("prescriptionSafety").toString()).contains("出现胸痛、头晕或关节剧痛立即停止并联系教师");
        assertThat(loggedSession.path("description").asText()).contains("训练指南要点");
        assertThat(loggedSession.path("stopTips").asText()).contains("训练指南安全提示");

        // 4) 周报：返回来源快照 + 来源事实卡；学生生成周报后教师复查可见同一条来源卡。
        JsonNode weekly = expectOk(doGet(studentA, GROWTH + "/me/reviews?weekStart=" + weekStart));
        assertThat(weekly.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
        assertThat(weekly.path("prescriptionSource").path("prescriptionId").asLong()).isEqualTo(prescriptionId);
        JsonNode cards = weekly.path("cards");
        JsonNode sourceCard = null;
        for (JsonNode card : cards) {
            if ("CARD_PRESCRIPTION_SOURCE".equals(card.path("code").asText())) {
                sourceCard = card;
            }
        }
        assertThat(sourceCard).isNotNull();
        assertThat(sourceCard.path("body").asText())
                .contains("#" + prescriptionId, "测试教师", "RPE 4–6", "出现胸痛、头晕或关节剧痛立即停止并联系教师");
        assertThat(weekly.path("sessions").get(0).path("prescriptionId").asLong()).isEqualTo(prescriptionId);

        JsonNode generated = expectOk(doPost(studentA, GROWTH + "/me/reviews/generate", map("weekStart", weekStart)));
        long reviewId = generated.path("reviewId").asLong();
        assertThat(reviewId).isPositive();
        JsonNode pending = expectOk(doGet(teacher1, GROWTH + "/teacher/reviews?classId=1&status=PENDING_REVIEW"));
        JsonNode foundReview = null;
        for (JsonNode r : pending) {
            if (r.path("id").asLong() == reviewId) {
                foundReview = r;
            }
        }
        assertThat(foundReview).isNotNull();
        assertThat(foundReview.path("prescriptionId").asLong()).isEqualTo(prescriptionId);
        assertThat(foundReview.path("prescriptionSource").path("contentSummary").asText()).contains("有氧：慢跑、快走");
        boolean teacherSourceCard = false;
        for (JsonNode card : foundReview.path("cards")) {
            if ("CARD_PRESCRIPTION_SOURCE".equals(card.path("code").asText())
                    && card.path("body").asText().contains("#" + prescriptionId)) {
                teacherSourceCard = true;
            }
        }
        assertThat(teacherSourceCard).isTrue();
    }
}
