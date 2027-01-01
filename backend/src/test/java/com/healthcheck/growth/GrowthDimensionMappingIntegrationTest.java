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
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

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
 * V31 五维映射对齐国标 2014 大学组的接口验证（真实 MySQL 测试库 health_check_test）。
 * 覆盖男子 UG1_M、女子 UG3_F、女子缺项配置计数，以及国标专属映射不串性别。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {"app.growth.enabled=true"})
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class GrowthDimensionMappingIntegrationTest {

    private static final String CSRF = "X-XSRF-TOKEN";
    private static final String GROWTH = "/api/v1/growth";
    private static final String DEMO_PASSWORD = "Demo@1234";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbc;

    private long gbRuleSetId;
    private Session studentA;
    private Session studentB;

    private record Session(MockHttpSession session, String csrf) {
    }

    @BeforeAll
    void migrateAndLogin() throws Exception {
        flyway.clean();
        flyway.migrate();
        gbRuleSetId = jdbc.queryForObject(
                "SELECT id FROM rule_sets WHERE code = 'GB_2014' AND version = 1", Long.class);
        jdbc.update("INSERT INTO batches (id, class_id, name, term, rule_set_id, mode, status, created_by) VALUES " +
                "(9001, 1, '国标大学组画像测试批次', '2026-2027 学年第一学期', ?, 'FORMAL', 'OPEN', 2), " +
                "(9002, 1, '国标大学组画像缺项测试批次', '2026-2027 学年第一学期', ?, 'FORMAL', 'OPEN', 2)",
                gbRuleSetId, gbRuleSetId);
        studentA = login("student_a");
        studentB = login("student_b");
        for (Session s : List.of(studentA, studentB)) {
            MvcResult grant = mockMvc.perform(post(GROWTH + "/me/consents/PROFILE/grant")
                    .session(s.session).header(CSRF, s.csrf)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"version\":\"v1\"}")).andReturn();
            assertThat(grant.getResponse().getStatus()).isEqualTo(200);
        }
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("token").asText();
    }

    private Session login(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"login\":\"" + login + "\",\"password\":\"" + DEMO_PASSWORD + "\"}")).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s", login).isEqualTo(200);
        MockHttpSession authed = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(authed, fetchCsrf(authed));
    }

    private JsonNode getProfile(Session student, long testId) throws Exception {
        MvcResult result = mockMvc.perform(get(GROWTH + "/me/profile?testId=" + testId).session(student.session)).andReturn();
        assertThat(result.getResponse().getStatus())
                .as("profile body=%s", result.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .isEqualTo(200);
        return objectMapper.readTree(result.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    /** 按 GB_2014 真实 rules 区间写入一条已发布体测及其 results，模拟教师已完成录入、复核与发布。 */
    private void insertPublishedGbTest(long testId, long batchId, long studentId, String groupCode,
                                       Map<String, BigDecimal> values) {
        BigDecimal weightedTotal = BigDecimal.ZERO;
        List<Map<String, Object>> pendingResults = new java.util.ArrayList<>();
        for (Map.Entry<String, BigDecimal> entry : values.entrySet()) {
            String itemCode = entry.getKey();
            BigDecimal value = entry.getValue();
            List<Map<String, Object>> rules = jdbc.queryForList(
                    "SELECT id, unit, points, weight FROM rules WHERE rule_set_id = ? AND group_code = ? " +
                            "AND item_code = ? AND range_lower <= ? AND (range_upper IS NULL OR ? < range_upper)",
                    gbRuleSetId, groupCode, itemCode, value, value);
            assertThat(rules).as("GB_2014 %s %s 命中唯一区间", groupCode, itemCode).hasSize(1);
            Map<String, Object> rule = rules.get(0);
            BigDecimal points = (BigDecimal) rule.get("points");
            BigDecimal weight = (BigDecimal) rule.get("weight");
            weightedTotal = weightedTotal.add(points.multiply(weight));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("itemCode", itemCode);
            row.put("value", value);
            row.put("unit", rule.get("unit"));
            row.put("ruleId", rule.get("id"));
            row.put("points", points);
            row.put("contribution", points.multiply(weight).setScale(4, RoundingMode.HALF_UP));
            pendingResults.add(row);
        }
        jdbc.update("INSERT INTO tests (id, batch_id, student_id, revision, group_code, rule_set_id, status, " +
                        "attempt_type, total, bonus_points, grade, is_current, scored_at, published_at) " +
                        "VALUES (?, ?, ?, 1, ?, ?, 'PUBLISHED', 'REGULAR', ?, 0, '及格', 1, NOW(3), NOW(3))",
                testId, batchId, studentId, groupCode, gbRuleSetId, weightedTotal.setScale(1, RoundingMode.HALF_UP));
        for (Map<String, Object> row : pendingResults) {
            jdbc.update("INSERT INTO results (test_id, item_code, value, unit, rule_id, points, contribution) " +
                            "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    testId, row.get("itemCode"), row.get("value"), row.get("unit"),
                    row.get("ruleId"), row.get("points"), row.get("contribution"));
        }
    }

    private Map<String, BigDecimal> maleFullValues() {
        Map<String, BigDecimal> values = new LinkedHashMap<>();
        values.put("bmi", new BigDecimal("21.0"));
        values.put("vital_capacity", new BigDecimal("5040"));
        values.put("run50", new BigDecimal("6.8"));
        values.put("sit_reach", new BigDecimal("17.7"));
        values.put("jump", new BigDecimal("248.0"));
        values.put("pullup", new BigDecimal("19"));
        values.put("run1000", new BigDecimal("243"));
        return values;
    }

    private Map<String, BigDecimal> femaleFullValues() {
        Map<String, BigDecimal> values = new LinkedHashMap<>();
        values.put("bmi", new BigDecimal("20.5"));
        values.put("vital_capacity", new BigDecimal("3600"));
        values.put("run50", new BigDecimal("8.2"));
        values.put("sit_reach", new BigDecimal("18.5"));
        values.put("jump", new BigDecimal("190.0"));
        values.put("situp", new BigDecimal("45"));
        values.put("run800", new BigDecimal("210"));
        return values;
    }

    private Map<String, JsonNode> dimensionsByCode(JsonNode profile) {
        Map<String, JsonNode> dims = new LinkedHashMap<>();
        profile.path("dimensions").forEach(d -> dims.put(d.path("code").asText(), d));
        return dims;
    }

    private List<String> itemCodes(JsonNode dimension) {
        return dimension.path("evidences").findValuesAsText("itemCode");
    }

    @Test
    @DisplayName("男子 UG1_M：速度/爆发力/耐力/柔韧性/力量全部已测，耐力=1000米+肺活量，力量=引体向上")
    void maleGbProfileMapsAllFiveDimensions() throws Exception {
        insertPublishedGbTest(5001, 9001, 4, "UG1_M", maleFullValues());
        JsonNode profile = getProfile(studentA, 5001);

        Map<String, JsonNode> dims = dimensionsByCode(profile);
        assertThat(dims.keySet()).containsExactly("SPEED", "EXPLOSIVE", "ENDURANCE", "FLEXIBILITY", "STRENGTH");
        for (JsonNode d : dims.values()) {
            assertThat(d.path("status").asText()).as(d.path("code").asText()).isEqualTo("MEASURED");
            assertThat(d.path("measuredItems").asInt()).as(d.path("code").asText()).isPositive();
        }

        assertThat(itemCodes(dims.get("SPEED"))).containsExactly("run50");
        assertThat(itemCodes(dims.get("EXPLOSIVE"))).containsExactly("jump");
        assertThat(itemCodes(dims.get("FLEXIBILITY"))).containsExactly("sit_reach");
        assertThat(itemCodes(dims.get("STRENGTH"))).containsExactly("pullup");

        JsonNode endurance = dims.get("ENDURANCE");
        assertThat(endurance.path("configuredItems").asInt()).isEqualTo(2);
        assertThat(endurance.path("measuredItems").asInt()).isEqualTo(2);
        assertThat(itemCodes(endurance)).containsExactly("run1000", "vital_capacity");
        assertThat(endurance.path("directionNote").asText()).isEqualTo("按各项目分别判定");
        assertThat(endurance.path("evidences").findValuesAsText("itemCode")).doesNotContain("run800", "situp");

        JsonNode strength = dims.get("STRENGTH");
        assertThat(strength.path("configuredItems").asInt()).isEqualTo(1);
        assertThat(strength.path("measuredItems").asInt()).isEqualTo(1);
        assertThat(strength.path("directionNote").asText()).isEqualTo("越高越好（距离/次数类）");

        List<String> strengthItems = profile.path("strengthItems").findValuesAsText("itemCode");
        assertThat(strengthItems).containsExactly("vital_capacity", "pullup").doesNotHaveDuplicates();
        List<String> focusItems = profile.path("focusCandidates").findValuesAsText("itemCode");
        assertThat(focusItems).containsExactly("run1000").doesNotHaveDuplicates();

        JsonNode body = profile.path("bodyDimensions");
        assertThat(body).hasSize(1);
        assertThat(body.get(0).path("code").asText()).isEqualTo("BODY");
        assertThat(itemCodes(body.get(0))).containsExactly("bmi");
    }

    @Test
    @DisplayName("女子 UG3_F：800米+肺活量计入耐力，仰卧起坐计入力量，不混入男子 1000 米/引体向上")
    void femaleGbProfileUsesGenderSpecificMappings() throws Exception {
        insertPublishedGbTest(5002, 9001, 5, "UG3_F", femaleFullValues());
        JsonNode profile = getProfile(studentB, 5002);

        Map<String, JsonNode> dims = dimensionsByCode(profile);
        assertThat(dims.keySet()).containsExactly("SPEED", "EXPLOSIVE", "ENDURANCE", "FLEXIBILITY", "STRENGTH");
        for (JsonNode d : dims.values()) {
            assertThat(d.path("status").asText()).as(d.path("code").asText()).isEqualTo("MEASURED");
        }

        JsonNode endurance = dims.get("ENDURANCE");
        assertThat(endurance.path("configuredItems").asInt()).isEqualTo(2);
        assertThat(endurance.path("measuredItems").asInt()).isEqualTo(2);
        assertThat(itemCodes(endurance)).containsExactly("run800", "vital_capacity");
        assertThat(endurance.path("directionNote").asText()).isEqualTo("按各项目分别判定");

        JsonNode strength = dims.get("STRENGTH");
        assertThat(strength.path("configuredItems").asInt()).isEqualTo(1);
        assertThat(strength.path("measuredItems").asInt()).isEqualTo(1);
        assertThat(itemCodes(strength)).containsExactly("situp");

        assertThat(profile.path("dimensions").findValuesAsText("itemCode"))
                .doesNotContain("run1000", "pullup")
                .contains("run800", "situp", "vital_capacity");
    }

    @Test
    @DisplayName("女子 UG1_F 缺肺活量：耐力按专属配置计 1/2 项为已测部分，不把 '*' 的 run1000 算进分母")
    void partialFemaleEnduranceCountsOnlyGroupSpecificMappings() throws Exception {
        Map<String, BigDecimal> values = femaleFullValues();
        values.remove("vital_capacity");
        insertPublishedGbTest(5003, 9002, 6, "UG1_F", values);
        Session studentC = login("student_c");
        MvcResult grant = mockMvc.perform(post(GROWTH + "/me/consents/PROFILE/grant")
                .session(studentC.session).header(CSRF, studentC.csrf)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"version\":\"v1\"}")).andReturn();
        assertThat(grant.getResponse().getStatus()).isEqualTo(200);

        JsonNode profile = getProfile(studentC, 5003);
        JsonNode endurance = dimensionsByCode(profile).get("ENDURANCE");
        assertThat(endurance.path("status").asText()).isEqualTo("PARTIAL");
        assertThat(endurance.path("statusLabel").asText()).isEqualTo("已测部分");
        assertThat(endurance.path("configuredItems").asInt()).isEqualTo(2);
        assertThat(endurance.path("measuredItems").asInt()).isEqualTo(1);
        assertThat(itemCodes(endurance)).containsExactly("run800");
        assertThat(endurance.path("note").asText()).contains("已测 1/2 项");
    }
}
