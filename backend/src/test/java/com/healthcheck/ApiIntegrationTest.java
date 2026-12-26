package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.ResultRecord;
import com.healthcheck.domain.Rule;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.mapper.AuditMapper;
import com.healthcheck.mapper.ResultMapper;
import com.healthcheck.mapper.RuleMapper;
import com.healthcheck.mapper.TestMapper;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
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
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 真实 MySQL 测试库（health_check_test）上的端到端接口测试，按 T01~T06 与权限/免测/规则治理逐项验证。
 * 运行前通过 Flyway clean + migrate 清空独立测试库，绝不触碰开发库。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ApiIntegrationTest {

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
    private TestMapper testMapper;
    @Autowired
    private ResultMapper resultMapper;
    @Autowired
    private RuleMapper ruleMapper;
    @Autowired
    private AuditMapper auditMapper;

    private Session admin;
    private Session teacher;
    private Session teacher2;
    private Session studentA;
    private Session studentB;
    private Session studentC;

    private long testAId;
    private long testBId;
    private long reportAId;
    private long reportBId;
    private long testARev2Id;
    private long reportARev2Id;
    private int testARev2Version;

    @BeforeAll
    void resetTestDatabase() {
        flyway.clean();
        flyway.migrate();
    }

    // =====================================================================
    // 基础工具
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
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session))
                .andExpect(status().isOk()).andReturn();
        return body(result).get("token").asText();
    }

    private MvcResult attemptLogin(String login, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        return mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", password)))).andReturn();
    }

    private Session login(String login, String password) throws Exception {
        MvcResult result = attemptLogin(login, password);
        assertThat(result.getResponse().getStatus()).as("login %s", login).isEqualTo(200);
        MockHttpSession session = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(session, fetchCsrf(session));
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
        return mockMvc.perform(put(path).session(session.session).header(CSRF_HEADER, session.csrf)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload))).andReturn();
    }

    private MvcResult doPatch(Session session, String path, Object payload) throws Exception {
        return mockMvc.perform(patch(path).session(session.session).header(CSRF_HEADER, session.csrf)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload))).andReturn();
    }

    private MvcResult doDelete(Session session, String path) throws Exception {
        return mockMvc.perform(delete(path).session(session.session).header(CSRF_HEADER, session.csrf)).andReturn();
    }

    private MvcResult previewCsv(Session session, long batchId, String csv) throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "scores.csv", "text/csv",
                csv.getBytes(StandardCharsets.UTF_8));
        return mockMvc.perform(multipart("/api/v1/batches/{id}/preview", batchId).file(file)
                .session(session.session).header(CSRF_HEADER, session.csrf)).andReturn();
    }

    private JsonNode awaitReport(Session session, long reportId) throws Exception {
        for (int i = 0; i < 100; i++) {
            MvcResult result = doGet(session, "/api/v1/reports/" + reportId);
            assertThat(result.getResponse().getStatus()).isEqualTo(200);
            JsonNode node = body(result);
            if (!"PENDING".equals(node.path("status").asText())) {
                return node;
            }
            Thread.sleep(100);
        }
        throw new AssertionError("报告任务在 10 秒内未完成: " + reportId);
    }

    private List<String> fieldNames(JsonNode errorBody) {
        List<String> fields = new ArrayList<>();
        errorBody.path("fieldErrors").forEach(n -> fields.add(n.path("field").asText()));
        return fields;
    }

    private JsonNode item(JsonNode detail, String itemCode) {
        for (JsonNode n : detail.path("results")) {
            if (itemCode.equals(n.path("itemCode").asText())) {
                return n;
            }
        }
        throw new AssertionError("未找到评分项 " + itemCode);
    }

    private JsonNode reportItem(JsonNode report, String itemCode) {
        for (JsonNode n : report.path("content").path("resolved").path("facts")) {
            // F1=run50, F2=jump（演示规则 facts 顺序固定）
            if ((itemCode.equals("run50") && "F1".equals(n.path("code").asText()))
                    || (itemCode.equals("jump") && "F2".equals(n.path("code").asText()))) {
                return n;
            }
        }
        throw new AssertionError("未找到报告事实 " + itemCode);
    }

    private List<Map<String, Object>> validDemoRules(String weightScale) {
        double runWeight = Double.parseDouble(weightScale.equals("a") ? "0.4" : "0.5");
        double jumpWeight = Double.parseDouble(weightScale.equals("a") ? "0.6" : "0.5");
        return List.of(
                ruleRow("DEMO", "run50", "s", 0.0, 8.0, 90.0, runWeight),
                ruleRow("DEMO", "run50", "s", 8.0, 9.0, 80.0, runWeight),
                ruleRow("DEMO", "run50", "s", 9.0, null, 70.0, runWeight),
                ruleRow("DEMO", "jump", "cm", 0.0, 180.0, 70.0, jumpWeight),
                ruleRow("DEMO", "jump", "cm", 180.0, 200.0, 80.0, jumpWeight),
                ruleRow("DEMO", "jump", "cm", 200.0, null, 90.0, jumpWeight));
    }

    private Map<String, Object> ruleRow(String group, String item, String unit, Double lower, Double upper,
                                        double points, double weight) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("groupCode", group);
        row.put("itemCode", item);
        row.put("unit", unit);
        row.put("lower", lower);
        row.put("upper", upper);
        row.put("points", points);
        row.put("weight", weight);
        return row;
    }

    // =====================================================================
    // 第一阶段：认证、CSRF、会话恢复、401/403
    // =====================================================================
    @Test
    @Order(1)
    @DisplayName("第一阶段：未登录 401、缺失 CSRF 403、登录/退出/会话恢复与角色越权 403")
    void stage1_authenticationSessionAndRbac() throws Exception {
        // 未登录访问受保护接口 -> 401 JSON
        MvcResult unauthorized = mockMvc.perform(get("/api/v1/batches")).andReturn();
        assertThat(unauthorized.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(unauthorized).path("code").asText()).isEqualTo("UNAUTHORIZED");
        assertThat(body(unauthorized).has("fieldErrors")).isTrue();

        // 有会话但缺少 CSRF 令牌的写请求 -> 403 CSRF_INVALID
        MockHttpSession noCsrfSession = new MockHttpSession();
        String token = fetchCsrf(noCsrfSession);
        assertThat(token).isNotBlank();
        MvcResult noCsrf = mockMvc.perform(post("/api/v1/sessions").session(noCsrfSession)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", "student_a", "password", "Demo@1234")))).andReturn();
        assertThat(noCsrf.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(noCsrf).path("code").asText()).isEqualTo("CSRF_INVALID");

        // 错误口令 -> 401 INVALID_CREDENTIALS
        MvcResult wrongPassword = attemptLogin("student_a", "WrongPass!123");
        assertThat(wrongPassword.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(wrongPassword).path("code").asText()).isEqualTo("INVALID_CREDENTIALS");

        // 真实 MySQL 查询当前用户
        admin = login("admin", "Demo@1234");
        teacher = login("teacher1", "Demo@1234");
        teacher2 = login("teacher2", "Demo@1234");
        studentA = login("student_a", "Demo@1234");
        studentB = login("student_b", "Demo@1234");

        JsonNode me = body(doGet(studentA, "/api/v1/me"));
        assertThat(me.path("id").asLong()).isEqualTo(4L);
        assertThat(me.path("login").asText()).isEqualTo("student_a");
        assertThat(me.path("displayName").asText()).isEqualTo("学生甲");
        assertThat(me.path("role").asText()).isEqualTo("STUDENT");
        // 会话恢复：持久会话 Cookie 的后续请求仍返回同一用户
        assertThat(body(doGet(studentA, "/api/v1/me")).path("login").asText()).isEqualTo("student_a");
        assertThat(body(doGet(teacher, "/api/v1/me")).path("role").asText()).isEqualTo("TEACHER");

        // 越权：未授权教师访问班级/批次 -> 403
        MvcResult teacher2Class = doGet(teacher2, "/api/v1/classes/1/members");
        assertThat(teacher2Class.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(teacher2Class).path("code").asText()).isEqualTo("CLASS_FORBIDDEN");
        assertThat(doGet(teacher2, "/api/v1/batches/1").getResponse().getStatus()).isEqualTo(403);
        assertThat(doGet(teacher2, "/api/v1/batches/1/tests").getResponse().getStatus()).isEqualTo(403);
        // 已授权教师可访问
        assertThat(doGet(teacher, "/api/v1/classes/1/members").getResponse().getStatus()).isEqualTo(200);

        // 越权：学生访问教学管理与班级成员接口 -> 403
        assertThat(doGet(studentA, "/api/v1/batches").getResponse().getStatus()).isEqualTo(403);
        assertThat(doGet(studentA, "/api/v1/admin/users").getResponse().getStatus()).isEqualTo(403);
        assertThat(doGet(studentA, "/api/v1/classes/1/members").getResponse().getStatus()).isEqualTo(403);
        assertThat(doGet(studentA, "/api/v1/me/tests").getResponse().getStatus()).isEqualTo(200);
        assertThat(body(doGet(studentA, "/api/v1/me/tests")).size()).isZero();

        // 账号停用后无法登录，重新启用后恢复
        JsonNode disabled = body(doPatch(admin, "/api/v1/admin/users/6/enabled", map("enabled", false)));
        assertThat(disabled.path("enabled").asBoolean()).isFalse();
        MvcResult disabledLogin = attemptLogin("student_c", "Demo@1234");
        assertThat(disabledLogin.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(disabledLogin).path("code").asText()).isEqualTo("ACCOUNT_DISABLED");
        assertThat(body(doPatch(admin, "/api/v1/admin/users/6/enabled", map("enabled", true))).path("enabled").asBoolean()).isTrue();
        studentC = login("student_c", "Demo@1234");

        // 退出后会话失效；退出后重新登录可用
        Session temp = login("student_b", "Demo@1234");
        assertThat(doDelete(temp, "/api/v1/sessions/current").getResponse().getStatus()).isEqualTo(204);
        assertThat(doGet(temp, "/api/v1/me").getResponse().getStatus()).isEqualTo(401);
        studentB = login("student_b", "Demo@1234");

        // 已登录会话在账号被管理员停用后，下一次请求立即失效并返回 401
        assertThat(body(doPatch(admin, "/api/v1/admin/users/5/enabled", map("enabled", false))).path("enabled").asBoolean()).isFalse();
        MvcResult disabledSession = doGet(studentB, "/api/v1/me/tests");
        assertThat(disabledSession.getResponse().getStatus()).isEqualTo(401);
        assertThat(body(disabledSession).path("code").asText()).isEqualTo("ACCOUNT_DISABLED");
        assertThat(body(doPatch(admin, "/api/v1/admin/users/5/enabled", map("enabled", true))).path("enabled").asBoolean()).isTrue();
        studentB = login("student_b", "Demo@1234");

        // 账号管理：服务端分页、角色筛选、账号/姓名检索与分页参数校验
        JsonNode userPage = body(doGet(admin, "/api/v1/admin/users?page=1&size=2"));
        assertThat(userPage.path("items").size()).isEqualTo(2);
        assertThat(userPage.path("total").asLong()).isEqualTo(6L);
        assertThat(userPage.path("page").asInt()).isEqualTo(1);
        assertThat(userPage.path("size").asInt()).isEqualTo(2);
        assertThat(userPage.path("totalPages").asInt()).isEqualTo(3);
        assertThat(userPage.path("items").get(0).path("role").asText()).isEqualTo("ADMIN");
        assertThat(body(doGet(admin, "/api/v1/admin/users?page=4&size=2")).path("items").size()).isZero();
        JsonNode teacherPage = body(doGet(admin, "/api/v1/admin/users?role=teacher&page=1&size=20"));
        assertThat(teacherPage.path("total").asLong()).isEqualTo(2L);
        assertThat(teacherPage.path("items").size()).isEqualTo(2);
        teacherPage.path("items").forEach(n -> assertThat(n.path("role").asText()).isEqualTo("TEACHER"));
        JsonNode keywordPage = body(doGet(admin, "/api/v1/admin/users?keyword=STUDENT_A&page=1&size=20"));
        assertThat(keywordPage.path("total").asLong()).isEqualTo(1L);
        assertThat(keywordPage.path("items").get(0).path("login").asText()).isEqualTo("student_a");
        MvcResult badUserPage = doGet(admin, "/api/v1/admin/users?page=0&size=20");
        assertThat(badUserPage.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(badUserPage).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(doGet(admin, "/api/v1/admin/users?page=1&size=101").getResponse().getStatus()).isEqualTo(422);
    }

    // =====================================================================
    // 第二阶段：CSV 预检/幂等导入 + T01/T02/T03 + 报告 T04
    // =====================================================================
    @Test
    @Order(2)
    @DisplayName("T03 冲突 CSV 预检按行报错并返回重复行号；说明行号从 2 开始")
    void t03_csvPreviewReportsRowErrorsAndDuplicateLineNumbers() throws Exception {
        String conflictCsv = """
                student_login,item_code,value,unit
                student_a,run50,8.0,s
                student_a,jump,205,m
                student_a,run50,7.9,s
                student_x,jump,200,cm
                """;
        MvcResult result = previewCsv(teacher, 1, conflictCsv);
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode preview = body(result);
        assertThat(preview.path("status").asText()).isEqualTo("INVALID");
        assertThat(preview.path("totalRows").asInt()).isEqualTo(4);
        assertThat(preview.path("validRows").asInt()).isZero();
        assertThat(preview.path("errors").size()).isGreaterThanOrEqualTo(4);

        List<JsonNode> duplicateErrors = new ArrayList<>();
        JsonNode unitError = null;
        JsonNode loginError = null;
        for (JsonNode err : preview.path("errors")) {
            if ("item_code".equals(err.path("field").asText()) && err.path("relatedRowNumbers").size() == 2) {
                duplicateErrors.add(err);
            }
            if (err.path("rowNumber").asInt() == 3 && "unit".equals(err.path("field").asText())) {
                unitError = err;
            }
            if (err.path("rowNumber").asInt() == 5 && "student_login".equals(err.path("field").asText())) {
                loginError = err;
            }
        }
        // T03：同一学生同一项目冲突值，返回两条记录所在行号 2 与 4
        assertThat(duplicateErrors).hasSize(2);
        assertThat(duplicateErrors).extracting(e -> e.path("rowNumber").asInt()).containsExactlyInAnyOrder(2, 4);
        for (JsonNode err : duplicateErrors) {
            assertThat(err.path("relatedRowNumbers")).extracting(JsonNode::asInt).containsExactly(2, 4);
        }
        // 单位填 m：提示修正，不静默换算
        assertThat(unitError).isNotNull();
        assertThat(unitError.path("message").asText()).contains("cm").contains("m").contains("禁止静默换算");
        assertThat(loginError).isNotNull();
        assertThat(loginError.path("message").asText()).contains("student_x");

        // 有错误的预检禁止确认导入
        MvcResult commitInvalid = doPost(teacher, "/api/v1/batches/1/commit",
                map("previewId", preview.path("previewId").asText(), "digest", preview.path("digest").asText()));
        assertThat(commitInvalid.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(commitInvalid).path("code").asText()).isEqualTo("PREVIEW_HAS_ERRORS");
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM tests", Integer.class)).isZero();
    }

    @Test
    @Order(3)
    @DisplayName("T03 幂等提交：同一预检编号重复提交只产生一组明细，摘要/归属校验生效")
    void t03_importCommitIsIdempotentAndVerifiesDigestAndOwner() throws Exception {
        String validCsv = """
                student_login,item_code,value,unit
                student_a,run50,8.0,s
                student_a,jump,205,cm
                student_b,run50,7.9,s
                student_b,jump,190,cm
                """;
        MvcResult result = previewCsv(teacher, 1, validCsv);
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        JsonNode preview = body(result);
        assertThat(preview.path("status").asText()).isEqualTo("READY");
        assertThat(preview.path("validRows").asInt()).isEqualTo(4);
        assertThat(preview.path("errors").size()).isZero();
        String previewId = preview.path("previewId").asText();
        String digest = preview.path("digest").asText();
        assertThat(digest).hasSize(64);

        // 摘要不一致 -> 409
        MvcResult badDigest = doPost(teacher, "/api/v1/batches/1/commit",
                map("previewId", previewId, "digest", "0".repeat(64)));
        assertThat(badDigest.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(badDigest).path("code").asText()).isEqualTo("PREVIEW_DIGEST_MISMATCH");

        // 预检编号归属校验：其他账号（此处为可访问该班级的管理员）使用该编号 -> 403
        MvcResult otherTeacher = doPost(admin, "/api/v1/batches/1/commit",
                map("previewId", previewId, "digest", digest));
        assertThat(otherTeacher.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(otherTeacher).path("code").asText()).isEqualTo("PREVIEW_FORBIDDEN");
        // 未授权班级的教师直接访问该批次 -> 403 CLASS_FORBIDDEN
        MvcResult unauthorizedTeacher = doPost(teacher2, "/api/v1/batches/1/commit",
                map("previewId", previewId, "digest", digest));
        assertThat(unauthorizedTeacher.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(unauthorizedTeacher).path("code").asText()).isEqualTo("CLASS_FORBIDDEN");

        // 正确提交
        MvcResult committed = doPost(teacher, "/api/v1/batches/1/commit", map("previewId", previewId, "digest", digest));
        assertThat(committed.getResponse().getStatus()).isEqualTo(200);
        JsonNode commitResult = body(committed);
        assertThat(commitResult.path("createdTests").asInt()).isEqualTo(2);
        assertThat(commitResult.path("updatedTests").asInt()).isZero();
        assertThat(commitResult.path("importedRows").asInt()).isEqualTo(4);
        assertThat(commitResult.path("replayed").asBoolean()).isFalse();
        assertThat(commitResult.path("testIds").size()).isEqualTo(2);
        testAId = commitResult.path("testIds").get(0).asLong();
        testBId = commitResult.path("testIds").get(1).asLong();

        // 重复提交同一预检编号：返回原结果，不产生新明细
        MvcResult replay = doPost(teacher, "/api/v1/batches/1/commit", map("previewId", previewId, "digest", digest));
        assertThat(replay.getResponse().getStatus()).isEqualTo(200);
        JsonNode replayBody = body(replay);
        assertThat(replayBody.path("replayed").asBoolean()).isTrue();
        assertThat(replayBody.path("importedRows").asInt()).isEqualTo(4);
        assertThat(replayBody.path("testIds")).isEqualTo(commitResult.path("testIds"));
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM tests", Integer.class)).isEqualTo(2);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM results", Integer.class)).isEqualTo(4);

        // CSV 模板下载
        MvcResult template = doGet(teacher, "/api/v1/batches/1/csv-template");
        assertThat(template.getResponse().getStatus()).isEqualTo(200);
        String templateText = template.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(templateText).contains("student_login,item_code,value,unit");
        assertThat(templateText).contains("student_a,run50,,s");
    }

    @Test
    @Order(4)
    @DisplayName("T01 评分边界：8.0/205 得 86.0，7.9/205 得 90.0，并核对规则编号与贡献值")
    void t01_scoringBoundaryPersistsRuleIdAndContribution() throws Exception {
        // student_a: 8.0 秒 与 205 厘米 -> 86.0
        MvcResult scoreA = doPost(teacher, "/api/v1/tests/" + testAId + "/score", null);
        assertThat(scoreA.getResponse().getStatus()).isEqualTo(200);
        JsonNode detailA = body(scoreA);
        assertThat(detailA.path("status").asText()).isEqualTo("SCORED");
        assertThat(new BigDecimal(detailA.path("total").asText())).isEqualByComparingTo("86.0");

        JsonNode runA = item(detailA, "run50");
        assertThat(runA.path("ruleId").isNull()).isFalse();
        assertThat(new BigDecimal(runA.path("points").asText())).isEqualByComparingTo("80");
        assertThat(new BigDecimal(runA.path("weight").asText())).isEqualByComparingTo("0.40");
        assertThat(new BigDecimal(runA.path("contribution").asText())).isEqualByComparingTo("32.0000");
        JsonNode jumpA = item(detailA, "jump");
        assertThat(new BigDecimal(jumpA.path("points").asText())).isEqualByComparingTo("90");
        assertThat(new BigDecimal(jumpA.path("weight").asText())).isEqualByComparingTo("0.60");
        assertThat(new BigDecimal(jumpA.path("contribution").asText())).isEqualByComparingTo("54.0000");

        // 数据库持久化的规则编号与命中区间一致
        ResultRecord savedRun = resultMapper.findByTestAndItem(testAId, "run50");
        assertThat(savedRun.getRuleId()).isNotNull();
        Rule hitRunRule = ruleMapper.findById(savedRun.getRuleId());
        assertThat(hitRunRule.getRangeLower()).isEqualByComparingTo("8.00");
        assertThat(hitRunRule.getRangeUpper()).isEqualByComparingTo("9.00");
        assertThat(hitRunRule.getPoints()).isEqualByComparingTo("80.00");
        assertThat(savedRun.getPoints()).isEqualByComparingTo("80.00");
        assertThat(savedRun.getContribution()).isEqualByComparingTo("32.0000");
        ResultRecord savedJump = resultMapper.findByTestAndItem(testAId, "jump");
        Rule hitJumpRule = ruleMapper.findById(savedJump.getRuleId());
        assertThat(hitJumpRule.getRangeLower()).isEqualByComparingTo("200.00");
        assertThat(hitJumpRule.getRangeUpper()).isNull();
        assertThat(savedJump.getPoints()).isEqualByComparingTo("90.00");
        assertThat(savedJump.getContribution()).isEqualByComparingTo("54.0000");
        TestRecord savedTest = testMapper.findById(testAId);
        assertThat(savedTest.getTotal()).isEqualByComparingTo("86.0");
        assertThat(savedTest.getRuleSetId()).isEqualTo(1L);
        assertThat(savedTest.getStatus()).isEqualTo("SCORED");

        // 复测 7.9 秒 -> 90.0（修改录入值回到草稿后重新计算）
        MvcResult updated = doPut(teacher, "/api/v1/tests/" + testAId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 7.9, "unit", "s"),
                map("itemCode", "jump", "value", 205, "unit", "cm"))));
        assertThat(updated.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(updated).path("status").asText()).isEqualTo("DRAFT");
        assertThat(body(updated).path("total").isNull()).isTrue();

        MvcResult scoreAgain = doPost(teacher, "/api/v1/tests/" + testAId + "/score", null);
        assertThat(scoreAgain.getResponse().getStatus()).isEqualTo(200);
        JsonNode detailAgain = body(scoreAgain);
        assertThat(new BigDecimal(detailAgain.path("total").asText())).isEqualByComparingTo("90.0");
        JsonNode runAgain = item(detailAgain, "run50");
        assertThat(new BigDecimal(runAgain.path("points").asText())).isEqualByComparingTo("90");
        assertThat(new BigDecimal(runAgain.path("contribution").asText())).isEqualByComparingTo("36.0000");
        assertThat(ruleMapper.findById(resultMapper.findByTestAndItem(testAId, "run50").getRuleId()).getRangeUpper())
                .isEqualByComparingTo("8.00");

        // 恢复为 T01 主样例 8.0 秒 / 205 厘米 -> 86.0，后续报告、复核、发布与更正均基于此版本
        assertThat(doPut(teacher, "/api/v1/tests/" + testAId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 8.0, "unit", "s"),
                map("itemCode", "jump", "value", 205, "unit", "cm")))).getResponse().getStatus()).isEqualTo(200);
        assertThat(new BigDecimal(body(doPost(teacher, "/api/v1/tests/" + testAId + "/score", null)).path("total").asText()))
                .isEqualByComparingTo("86.0");

        // student_b: 7.9 秒 + 190 厘米 -> 36 + 48 = 84.0
        MvcResult scoreB = doPost(teacher, "/api/v1/tests/" + testBId + "/score", null);
        assertThat(scoreB.getResponse().getStatus()).isEqualTo(200);
        assertThat(new BigDecimal(body(scoreB).path("total").asText())).isEqualByComparingTo("84.0");
    }

    @Test
    @Order(5)
    @DisplayName("T02 缺项、单位错误、精度校验与不可发布；缺项总分为空且无零分替代")
    void t02_missingItemsUnitMismatchAndPrecisionGuards() throws Exception {
        MvcResult created = doPost(teacher, "/api/v1/batches/1/tests", map("studentId", 6));
        assertThat(created.getResponse().getStatus()).isEqualTo(200);
        long testCId = body(created).path("id").asLong();
        assertThat(body(created).path("status").asText()).isEqualTo("DRAFT");

        // 单位填 m -> 422 字段错误，禁止静默换算，不产生任何明细
        MvcResult wrongUnit = doPut(teacher, "/api/v1/tests/" + testCId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 8.0, "unit", "s"),
                map("itemCode", "jump", "value", 205, "unit", "m"))));
        assertThat(wrongUnit.getResponse().getStatus()).isEqualTo(422);
        JsonNode wrongUnitBody = body(wrongUnit);
        assertThat(wrongUnitBody.path("code").asText()).isEqualTo("VALIDATION_ERROR");
        assertThat(fieldNames(wrongUnitBody)).contains("jump.unit");
        JsonNode jumpUnitErr = null;
        for (JsonNode f : wrongUnitBody.path("fieldErrors")) {
            if ("jump.unit".equals(f.path("field").asText())) {
                jumpUnitErr = f;
            }
        }
        assertThat(jumpUnitErr).isNotNull();
        assertThat(jumpUnitErr.path("message").asText()).contains("cm").contains("m").contains("禁止自动换算");
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM results WHERE test_id = ?", Integer.class, testCId)).isZero();

        // 精度超过两位小数 -> 422
        MvcResult tooPrecise = doPut(teacher, "/api/v1/tests/" + testCId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 8.001, "unit", "s"))));
        assertThat(tooPrecise.getResponse().getStatus()).isEqualTo(422);
        assertThat(fieldNames(body(tooPrecise))).contains("run50");

        // 零分/负值 -> 422
        assertThat(doPut(teacher, "/api/v1/tests/" + testCId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 0, "unit", "s")))).getResponse().getStatus()).isEqualTo(422);

        // 只录入跑步 -> 保存草稿成功，但总分空、指出缺少立定跳远
        MvcResult onlyRun = doPut(teacher, "/api/v1/tests/" + testCId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 8.0, "unit", "s"))));
        assertThat(onlyRun.getResponse().getStatus()).isEqualTo(200);
        JsonNode draft = body(onlyRun);
        assertThat(draft.path("status").asText()).isEqualTo("DRAFT");
        assertThat(draft.path("total").isNull()).isTrue();
        assertThat(draft.path("missingItems")).extracting(JsonNode::asText).containsExactly("jump");
        assertThat(item(draft, "run50").path("points").isNull()).isTrue();

        // 计算评分 -> 422 MISSING_ITEMS，指出缺少立定跳远
        MvcResult scoreMissing = doPost(teacher, "/api/v1/tests/" + testCId + "/score", null);
        assertThat(scoreMissing.getResponse().getStatus()).isEqualTo(422);
        JsonNode missingBody = body(scoreMissing);
        assertThat(missingBody.path("code").asText()).isEqualTo("MISSING_ITEMS");
        assertThat(missingBody.path("message").asText()).contains("缺少必测项目").contains("立定跳远");
        assertThat(fieldNames(missingBody)).containsExactly("jump");

        // 数据库中总分为空，不能用 0 分代替；无法复核/发布/生成报告
        JsonNode afterMissing = body(doGet(teacher, "/api/v1/tests/" + testCId));
        assertThat(afterMissing.path("total").isNull()).isTrue();
        assertThat(afterMissing.path("status").asText()).isEqualTo("DRAFT");
        assertThat(resultMapper.findByTestAndItem(testCId, "run50").getPoints()).isNull();
        assertThat(doPost(teacher, "/api/v1/tests/" + testCId + "/review", map("expectedVersion", afterMissing.path("lockVersion").asInt()))
                .getResponse().getStatus()).isEqualTo(409);
        MvcResult publishDraft = doPost(teacher, "/api/v1/tests/" + testCId + "/publish", map("expectedVersion", afterMissing.path("lockVersion").asInt()));
        assertThat(publishDraft.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(publishDraft).path("code").asText()).isEqualTo("TEST_NOT_PUBLISHABLE");
        assertThat(doPost(teacher, "/api/v1/tests/" + testCId + "/reports", null).getResponse().getStatus()).isEqualTo(409);

        // 清理该草稿
        assertThat(doDelete(teacher, "/api/v1/tests/" + testCId).getResponse().getStatus()).isEqualTo(204);
        assertThat(doGet(teacher, "/api/v1/tests/" + testCId).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @Order(6)
    @DisplayName("模型默认关闭：报告任务独立完成并回退模板，原始分数保持不变")
    void reportTaskDefaultTemplateFallbackKeepsScoresUnchanged() throws Exception {
        JsonNode before = body(doGet(teacher, "/api/v1/tests/" + testAId));
        BigDecimal totalBefore = new BigDecimal(before.path("total").asText());

        MvcResult task = doPost(teacher, "/api/v1/tests/" + testAId + "/reports", null);
        assertThat(task.getResponse().getStatus()).isEqualTo(200);
        reportAId = body(task).path("reportId").asLong();
        assertThat(body(task).path("status").asText()).isEqualTo("PENDING");

        JsonNode report = awaitReport(teacher, reportAId);
        assertThat(report.path("status").asText()).isEqualTo("FALLBACK");
        assertThat(report.path("fallbackReason").asText()).isEqualTo("EXTERNAL_DISABLED");
        assertThat(report.path("modelName").asText()).isEqualTo("template-v1");
        assertThat(report.path("promptVersion").asText()).isEqualTo("v1");
        assertThat(report.path("content").path("source").asText()).isEqualTo("TEMPLATE");
        assertThat(report.path("content").path("focus").asText()).isEqualTo("run50");
        assertThat(report.path("content").path("strength").asText()).isEqualTo("jump");
        assertThat(report.path("content").path("facts")).extracting(JsonNode::asText).containsExactly("F1", "F2");
        assertThat(report.path("content").path("summary").asText()).contains("立定跳远").contains("50 米跑");
        assertThat(report.path("content").path("resolved").path("facts").get(0).path("text").asText()).isEqualTo("50 米跑：80.0 分");
        assertThat(report.path("content").path("resolved").path("facts").get(1).path("text").asText()).isEqualTo("立定跳远：90.0 分");
        assertThat(report.path("content").path("resolved").path("tipText").asText()).isNotBlank();
        assertThat(report.path("reviewedAt").isNull()).isTrue();

        // 原始分数与规则命中保持不变
        JsonNode after = body(doGet(teacher, "/api/v1/tests/" + testAId));
        assertThat(new BigDecimal(after.path("total").asText())).isEqualByComparingTo(totalBefore);
        assertThat(after.path("results")).isEqualTo(before.path("results"));
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM reports WHERE test_id = ? AND status IN ('COMPLETED','FALLBACK')",
                Integer.class, testAId)).isEqualTo(1);
    }

    @Test
    @Order(7)
    @DisplayName("T04 学生甲/乙互相越权 403 且无内容；未发布报告不出现在学生列表与报告接口")
    void t04_reportAccessControlAndStudentIsolation() throws Exception {
        // 发布前：学生列表为空，学生查看本人未发布报告、乙查看甲报告均 403 且不泄露内容
        assertThat(body(doGet(studentA, "/api/v1/me/tests")).size()).isZero();
        MvcResult ownUnpublished = doGet(studentA, "/api/v1/reports/" + reportAId);
        assertThat(ownUnpublished.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(ownUnpublished).path("code").asText()).isEqualTo("REPORT_NOT_PUBLISHED");
        assertThat(ownUnpublished.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("resolved").doesNotContain("引用事实").doesNotContain("立定跳远");

        MvcResult otherStudent = doGet(studentB, "/api/v1/reports/" + reportAId);
        assertThat(otherStudent.getResponse().getStatus()).isEqualTo(403);
        assertThat(otherStudent.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("resolved").doesNotContain("立定跳远").doesNotContain("summary");
        assertThat(doGet(studentB, "/api/v1/me/tests/" + testAId).getResponse().getStatus()).isEqualTo(403);
        assertThat(doGet(studentB, "/api/v1/me/tests/" + testAId).getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("86.0").doesNotContain("立定跳远");

        // 未授权教师读取报告/成绩 -> 403，且无内容
        MvcResult teacher2Report = doGet(teacher2, "/api/v1/reports/" + reportAId);
        assertThat(teacher2Report.getResponse().getStatus()).isEqualTo(403);
        assertThat(teacher2Report.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .doesNotContain("resolved").doesNotContain("立定跳远");
        assertThat(doGet(teacher2, "/api/v1/tests/" + testAId).getResponse().getStatus()).isEqualTo(403);

        // 授权教师可以查看报告预览
        assertThat(doGet(teacher, "/api/v1/reports/" + reportAId).getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    @Order(8)
    @DisplayName("复核与发布：版本校验、报告预览确认后发布，学生仅见本人当前已发布数据")
    void reviewAndPublishWithVersionChecks() throws Exception {
        JsonNode detail = body(doGet(teacher, "/api/v1/tests/" + testAId));
        int version = detail.path("lockVersion").asInt();

        // 错误版本号 -> 409 VERSION_CONFLICT
        MvcResult staleReview = doPost(teacher, "/api/v1/tests/" + testAId + "/review",
                map("expectedVersion", version - 1, "comment", "复核通过"));
        assertThat(staleReview.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(staleReview).path("code").asText()).isEqualTo("VERSION_CONFLICT");

        // 复核 -> REVIEWED，报告记录复核人 previewed
        MvcResult reviewed = doPost(teacher, "/api/v1/tests/" + testAId + "/review",
                map("expectedVersion", version, "comment", "评分依据与报告预览核对无误"));
        assertThat(reviewed.getResponse().getStatus()).isEqualTo(200);
        JsonNode reviewedBody = body(reviewed);
        assertThat(reviewedBody.path("status").asText()).isEqualTo("REVIEWED");
        assertThat(reviewedBody.path("reviewedAt").isNull()).isFalse();
        assertThat(reviewedBody.path("report").path("reviewedAt").isNull()).isFalse();
        assertThat(reviewedBody.path("report").path("status").asText()).isEqualTo("FALLBACK");
        // 复核后仍不向学生展示
        assertThat(body(doGet(studentA, "/api/v1/me/tests")).size()).isZero();
        assertThat(doGet(studentA, "/api/v1/reports/" + reportAId).getResponse().getStatus()).isEqualTo(403);

        // 错误版本号发布 -> 409；正确发布 -> PUBLISHED 且 isCurrent=true
        int reviewedVersion = reviewedBody.path("lockVersion").asInt();
        MvcResult stalePublish = doPost(teacher, "/api/v1/tests/" + testAId + "/publish",
                map("expectedVersion", reviewedVersion - 1));
        assertThat(stalePublish.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(stalePublish).path("code").asText()).isEqualTo("VERSION_CONFLICT");

        MvcResult published = doPost(teacher, "/api/v1/tests/" + testAId + "/publish",
                map("expectedVersion", reviewedVersion));
        assertThat(published.getResponse().getStatus()).isEqualTo(200);
        JsonNode publishedBody = body(published);
        assertThat(publishedBody.path("status").asText()).isEqualTo("PUBLISHED");
        assertThat(publishedBody.path("isCurrent").asBoolean()).isTrue();
        assertThat(publishedBody.path("total").asText()).isEqualTo("86.0");

        // 学生甲：列表仅本人一条；详情与报告可读，技术错误详情被隐藏
        JsonNode myTests = body(doGet(studentA, "/api/v1/me/tests"));
        assertThat(myTests.size()).isEqualTo(1);
        assertThat(myTests.get(0).path("id").asLong()).isEqualTo(testAId);
        assertThat(myTests.get(0).path("total").asText()).isEqualTo("86.0");
        assertThat(myTests.get(0).path("reportStatus").asText()).isEqualTo("FALLBACK");
        MvcResult studentDetail = doGet(studentA, "/api/v1/me/tests/" + testAId);
        assertThat(studentDetail.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(studentDetail).path("results").size()).isEqualTo(2);
        JsonNode studentDetailJson = body(studentDetail);
        JsonNode run50Item = item(studentDetailJson, "run50");
        assertThat(run50Item.path("category").asText()).isEqualTo("速度");
        assertThat(run50Item.path("valueType").asText()).isEqualTo("DECIMAL");
        assertThat(run50Item.path("decimalPlaces").asInt()).isEqualTo(1);
        assertThat(run50Item.path("direction").asText()).isEqualTo("LOWER_BETTER");
        assertThat(run50Item.path("sexScope").asText()).isEqualTo("ALL");
        assertThat(run50Item.path("stageScope").asText()).isEqualTo("ALL");
        assertThat(run50Item.path("standardSource").asText()).contains("国家学生体质健康标准");
        assertThat(studentDetailJson.path("report").path("content").path("source").asText()).isEqualTo("TEMPLATE");
        JsonNode ownReport = body(doGet(studentA, "/api/v1/reports/" + reportAId));
        assertThat(ownReport.path("content").path("resolved").path("tipText").asText()).isNotBlank();
        assertThat(ownReport.path("errorDetail").isNull()).isTrue();

        // 学生乙仍看不到甲的任何内容；越权访问甲报告 403 且无内容
        assertThat(body(doGet(studentB, "/api/v1/me/tests")).size()).isZero();
        MvcResult crossReport = doGet(studentB, "/api/v1/reports/" + reportAId);
        assertThat(crossReport.getResponse().getStatus()).isEqualTo(403);
        assertThat(crossReport.getResponse().getContentAsString(StandardCharsets.UTF_8)).doesNotContain("resolved");
        assertThat(doGet(studentB, "/api/v1/me/tests/" + testAId).getResponse().getStatus()).isEqualTo(403);

        // 学生乙完成自己的报告、复核、发布
        reportBId = body(doPost(teacher, "/api/v1/tests/" + testBId + "/reports", null)).path("reportId").asLong();
        JsonNode reportB = awaitReport(teacher, reportBId);
        assertThat(reportB.path("status").asText()).isEqualTo("FALLBACK");
        // 此时学生乙可查看甲报告的越权仍被拒绝
        assertThat(doGet(studentB, "/api/v1/reports/" + reportAId).getResponse().getStatus()).isEqualTo(403);

        JsonNode detailB = body(doGet(teacher, "/api/v1/tests/" + testBId));
        assertThat(doPost(teacher, "/api/v1/tests/" + testBId + "/review",
                map("expectedVersion", detailB.path("lockVersion").asInt(), "comment", "复核通过")).getResponse().getStatus()).isEqualTo(200);
        JsonNode reviewedB = body(doGet(teacher, "/api/v1/tests/" + testBId));
        MvcResult publishedB = doPost(teacher, "/api/v1/tests/" + testBId + "/publish",
                map("expectedVersion", reviewedB.path("lockVersion").asInt()));
        assertThat(publishedB.getResponse().getStatus()).isEqualTo(200);
        assertThat(new BigDecimal(body(publishedB).path("total").asText())).isEqualByComparingTo("84.0");

        // 学生甲请求乙的报告 -> 403 且无成绩内容（T04 核心用例）
        MvcResult aRequestsB = doGet(studentA, "/api/v1/reports/" + reportBId);
        assertThat(aRequestsB.getResponse().getStatus()).isEqualTo(403);
        String forbiddenText = aRequestsB.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(forbiddenText).doesNotContain("resolved").doesNotContain("summary").doesNotContain("立定跳远").doesNotContain("84.0");
        assertThat(doGet(studentA, "/api/v1/me/tests/" + testBId).getResponse().getStatus()).isEqualTo(403);

        // 学生甲列表仍只有自己的记录
        JsonNode myTestsA = body(doGet(studentA, "/api/v1/me/tests"));
        assertThat(myTestsA.size()).isEqualTo(1);
        assertThat(myTestsA.get(0).path("id").asLong()).isEqualTo(testAId);
        // 学生乙列表只有自己的记录
        JsonNode myTestsB = body(doGet(studentB, "/api/v1/me/tests"));
        assertThat(myTestsB.size()).isEqualTo(1);
        assertThat(myTestsB.get(0).path("id").asLong()).isEqualTo(testBId);
    }

    // =====================================================================
    // T06 更正修订与并发发布
    // =====================================================================
    @Test
    @Order(9)
    @DisplayName("T06 更正：创建新修订，新修订发布前不覆盖旧版；旧版与旧报告可追溯")
    void t06_revisionDoesNotOverrideOldVersionBeforePublish() throws Exception {
        // 更正原因必填
        MvcResult missingReason = doPost(teacher, "/api/v1/tests/" + testAId + "/revisions", map("reason", " "));
        assertThat(missingReason.getResponse().getStatus()).isEqualTo(422);
        assertThat(fieldNames(body(missingReason))).contains("reason");

        // 创建修订 2 草稿，复制原始录入值，不复制评分
        MvcResult created = doPost(teacher, "/api/v1/tests/" + testAId + "/revisions",
                map("reason", "现场计时记录复核后更正 50 米跑成绩"));
        assertThat(created.getResponse().getStatus()).isEqualTo(200);
        JsonNode revision = body(created);
        testARev2Id = revision.path("id").asLong();
        assertThat(testARev2Id).isNotEqualTo(testAId);
        assertThat(revision.path("revision").asInt()).isEqualTo(2);
        assertThat(revision.path("status").asText()).isEqualTo("DRAFT");
        assertThat(revision.path("baseTestId").asLong()).isEqualTo(testAId);
        assertThat(revision.path("total").isNull()).isTrue();
        assertThat(revision.path("results").size()).isEqualTo(2);
        assertThat(item(revision, "run50").path("points").isNull()).isTrue();
        assertThat(new BigDecimal(item(revision, "run50").path("value").asText())).isEqualByComparingTo("8.0");
        JsonNode chain = revision.path("revisions");
        assertThat(chain.size()).isEqualTo(2);
        // 修订链按修订号倒序返回：新草稿在前，旧发布版在后且仍为当前发布版
        assertThat(chain.get(0).path("id").asLong()).isEqualTo(testARev2Id);
        assertThat(chain.get(0).path("status").asText()).isEqualTo("DRAFT");
        assertThat(chain.get(1).path("id").asLong()).isEqualTo(testAId);
        assertThat(chain.get(1).path("status").asText()).isEqualTo("PUBLISHED");
        assertThat(chain.get(1).path("isCurrent").asBoolean()).isTrue();

        // 学生端仍看到旧版 86.0
        JsonNode studentList = body(doGet(studentA, "/api/v1/me/tests"));
        assertThat(studentList.size()).isEqualTo(1);
        assertThat(studentList.get(0).path("id").asLong()).isEqualTo(testAId);
        assertThat(studentList.get(0).path("total").asText()).isEqualTo("86.0");
        assertThat(studentList.get(0).path("revision").asInt()).isEqualTo(1);

        // 更正 run50 为 7.9 -> 总分 90.0；生成报告并复核，但尚未发布
        assertThat(doPut(teacher, "/api/v1/tests/" + testARev2Id + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 7.9, "unit", "s"),
                map("itemCode", "jump", "value", 205, "unit", "cm")))).getResponse().getStatus()).isEqualTo(200);
        JsonNode scored = body(doPost(teacher, "/api/v1/tests/" + testARev2Id + "/score", null));
        assertThat(new BigDecimal(scored.path("total").asText())).isEqualByComparingTo("90.0");
        assertThat(new BigDecimal(item(scored, "run50").path("contribution").asText())).isEqualByComparingTo("36.0000");

        reportARev2Id = body(doPost(teacher, "/api/v1/tests/" + testARev2Id + "/reports", null)).path("reportId").asLong();
        JsonNode newReport = awaitReport(teacher, reportARev2Id);
        assertThat(newReport.path("status").asText()).isEqualTo("FALLBACK");
        assertThat(newReport.path("testId").asLong()).isEqualTo(testARev2Id);
        // 新报告的 facts 为 90.0/90.0，且与原报告不同
        JsonNode newDetail = body(doGet(teacher, "/api/v1/tests/" + testARev2Id));
        MvcResult reviewed = doPost(teacher, "/api/v1/tests/" + testARev2Id + "/review",
                map("expectedVersion", newDetail.path("lockVersion").asInt(), "comment", "更正复核通过"));
        assertThat(reviewed.getResponse().getStatus()).isEqualTo(200);
        testARev2Version = body(reviewed).path("lockVersion").asInt();

        // 新修订已复核但未发布 -> 学生仍看旧版；旧报告仍绑定旧修订
        JsonNode stillOld = body(doGet(studentA, "/api/v1/me/tests"));
        assertThat(stillOld.size()).isEqualTo(1);
        assertThat(stillOld.get(0).path("id").asLong()).isEqualTo(testAId);
        assertThat(stillOld.get(0).path("total").asText()).isEqualTo("86.0");
        assertThat(body(doGet(teacher, "/api/v1/reports/" + reportAId)).path("testId").asLong()).isEqualTo(testAId);
        assertThat(body(doGet(teacher, "/api/v1/reports/" + reportARev2Id)).path("testId").asLong()).isEqualTo(testARev2Id);

        // 存在进行中的修订时，禁止再次创建修订
        MvcResult activeExists = doPost(teacher, "/api/v1/tests/" + testAId + "/revisions", map("reason", "重复创建"));
        assertThat(activeExists.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(activeExists).path("code").asText()).isEqualTo("ACTIVE_REVISION_EXISTS");
    }

    @Test
    @Order(10)
    @DisplayName("T06 并发发布：两次并发发布只有一次成功，另一次返回 409 版本冲突；旧版归档且唯一当前版")
    void t06_concurrentPublishOnlyOneSucceeds() throws Exception {
        Session pubSession1 = login("teacher1", "Demo@1234");
        Session pubSession2 = login("teacher1", "Demo@1234");
        String payload = json(map("expectedVersion", testARev2Version));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch gate = new CountDownLatch(1);
        List<Future<MvcResult>> futures = new ArrayList<>();
        try {
            for (Session session : List.of(pubSession1, pubSession2)) {
                futures.add(pool.submit(() -> {
                    gate.await(5, TimeUnit.SECONDS);
                    return mockMvc.perform(post("/api/v1/tests/" + testARev2Id + "/publish")
                            .session(session.session).header(CSRF_HEADER, session.csrf)
                            .contentType(MediaType.APPLICATION_JSON).content(payload)).andReturn();
                }));
            }
            gate.countDown();
            List<MvcResult> results = new ArrayList<>();
            for (Future<MvcResult> future : futures) {
                results.add(future.get(20, TimeUnit.SECONDS));
            }
            results.sort(Comparator.comparingInt(r -> r.getResponse().getStatus()));
            assertThat(results).hasSize(2);
            assertThat(results.get(0).getResponse().getStatus()).as("first concurrent publish").isEqualTo(200);
            assertThat(results.get(1).getResponse().getStatus()).as("second concurrent publish").isEqualTo(409);
            JsonNode conflict = body(results.get(1));
            assertThat(conflict.path("code").asText()).isEqualTo("VERSION_CONFLICT");
            assertThat(fieldNames(conflict)).isEmpty();
        } finally {
            pool.shutdownNow();
        }

        // 数据库状态：新修订为唯一当前发布版；旧版归档且可追溯；旧报告仍绑定旧版
        TestRecord newCurrent = testMapper.findById(testARev2Id);
        assertThat(newCurrent.getStatus()).isEqualTo("PUBLISHED");
        assertThat(newCurrent.getIsCurrent()).isTrue();
        assertThat(newCurrent.getTotal()).isEqualByComparingTo("90.0");
        assertThat(newCurrent.getLockVersion()).isEqualTo(testARev2Version + 1);
        TestRecord oldArchived = testMapper.findById(testAId);
        assertThat(oldArchived.getStatus()).isEqualTo("ARCHIVED");
        assertThat(oldArchived.getIsCurrent()).isFalse();
        assertThat(oldArchived.getArchivedAt()).isNotNull();
        assertThat(oldArchived.getTotal()).isEqualByComparingTo("86.0");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM tests WHERE batch_id = 1 AND student_id = 4 AND is_current = 1 AND status = 'PUBLISHED'",
                Integer.class)).isEqualTo(1);
        // 唯一约束：被归档旧版 current_marker 为空，允许历史多条归档
        assertThat(testMapper.findCurrentPublished(1L, 4L).getId()).isEqualTo(testARev2Id);

        // 归档旧版仍可通过教师接口追溯，包含完整修订链；旧报告没有被替换成新成绩
        JsonNode archivedDetail = body(doGet(teacher, "/api/v1/tests/" + testAId));
        assertThat(archivedDetail.path("status").asText()).isEqualTo("ARCHIVED");
        assertThat(archivedDetail.path("isCurrent").asBoolean()).isFalse();
        assertThat(archivedDetail.path("total").asText()).isEqualTo("86.0");
        assertThat(archivedDetail.path("revisions").size()).isEqualTo(2);
        JsonNode oldReportView = body(doGet(teacher, "/api/v1/reports/" + reportAId));
        assertThat(oldReportView.path("testId").asLong()).isEqualTo(testAId);
        assertThat(oldReportView.path("status").asText()).isEqualTo("FALLBACK");

        // 学生端现在只看到新修订 90.0；旧版不可再通过学生接口访问
        JsonNode studentList = body(doGet(studentA, "/api/v1/me/tests"));
        assertThat(studentList.size()).isEqualTo(1);
        assertThat(studentList.get(0).path("id").asLong()).isEqualTo(testARev2Id);
        assertThat(studentList.get(0).path("total").asText()).isEqualTo("90.0");
        assertThat(studentList.get(0).path("revision").asInt()).isEqualTo(2);
        assertThat(doGet(studentA, "/api/v1/me/tests/" + testAId).getResponse().getStatus()).isEqualTo(403);
        JsonNode studentNewDetail = body(doGet(studentA, "/api/v1/me/tests/" + testARev2Id));
        assertThat(studentNewDetail.path("publishedAt").isNull()).isFalse();
        assertThat(studentNewDetail.path("report").path("testId").asLong()).isEqualTo(testARev2Id);

        // 再次发布已发布版本（无论是否携带旧版本号）-> 409 VERSION_CONFLICT
        MvcResult again = doPost(teacher, "/api/v1/tests/" + testARev2Id + "/publish",
                map("expectedVersion", testARev2Version));
        assertThat(again.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(again).path("code").asText()).isEqualTo("VERSION_CONFLICT");
        MvcResult againWithoutVersion = doPost(teacher, "/api/v1/tests/" + testARev2Id + "/publish", map());
        assertThat(againWithoutVersion.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(againWithoutVersion).path("code").asText()).isEqualTo("VERSION_CONFLICT");

        // 审计日志可追溯：修订创建、发布、旧版归档
        assertThat(auditMapper.findRecent(300).stream().map(a -> a.getAction()).toList())
                .contains("TEST_REVISION_CREATED", "TEST_PUBLISHED", "TEST_ARCHIVED");
    }

    // =====================================================================
    // 免测审核、补测、班级统计
    // =====================================================================
    @Test
    @Order(11)
    @DisplayName("免测可见范围、审核流程、班级汇总口径与关闭批次后的补测")
    void exemptionVisibilityClassStatsAndMakeup() throws Exception {
        JsonNode before = body(doGet(teacher, "/api/v1/batches/1"));
        assertThat(before.path("stats").path("totalStudents").asInt()).isEqualTo(3);
        assertThat(before.path("stats").path("exemptCount").asInt()).isZero();
        assertThat(before.path("stats").path("expectedCount").asInt()).isEqualTo(3);
        assertThat(before.path("stats").path("testedCount").asInt()).isEqualTo(2);
        assertThat(before.path("stats").path("pendingMakeupCount").asInt()).isEqualTo(1);

        // 学生甲不能替学生丙申请 -> 403
        assertThat(doPost(studentA, "/api/v1/batches/1/exemptions",
                map("studentId", 6, "reason", "越权代申请")).getResponse().getStatus()).isEqualTo(403);

        // 学生丙提交免测申请
        MvcResult applied = doPost(studentC, "/api/v1/batches/1/exemptions",
                map("reason", "因伤遵医嘱需暂停剧烈运动，申请免测。"));
        assertThat(applied.getResponse().getStatus()).isEqualTo(200);
        long exemptionId = body(applied).path("id").asLong();
        assertThat(body(applied).path("status").asText()).isEqualTo("PENDING");
        // 重复申请冲突
        MvcResult duplicateApply = doPost(studentC, "/api/v1/batches/1/exemptions", map("reason", "重复申请"));
        assertThat(duplicateApply.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(duplicateApply).path("code").asText()).isEqualTo("EXEMPTION_PENDING");

        // 可见范围：仅本人、本班授权教师、管理员
        assertThat(body(doGet(studentC, "/api/v1/me/exemptions")).size()).isEqualTo(1);
        assertThat(body(doGet(studentA, "/api/v1/me/exemptions")).size()).isZero();
        assertThat(doGet(studentA, "/api/v1/batches/1/exemptions").getResponse().getStatus()).isEqualTo(403);
        assertThat(doGet(teacher2, "/api/v1/batches/1/exemptions").getResponse().getStatus()).isEqualTo(403);
        assertThat(doPost(teacher2, "/api/v1/exemptions/" + exemptionId + "/review", map("approved", true))
                .getResponse().getStatus()).isEqualTo(403);
        JsonNode teacherList = body(doGet(teacher, "/api/v1/batches/1/exemptions"));
        assertThat(teacherList.size()).isEqualTo(1);
        assertThat(teacherList.get(0).path("studentLogin").asText()).isEqualTo("student_c");
        assertThat(doGet(admin, "/api/v1/admin/exemptions?status=PENDING").getResponse().getStatus()).isEqualTo(200);

        JsonNode pendingStats = body(doGet(teacher, "/api/v1/batches/1"));
        assertThat(pendingStats.path("stats").path("pendingExemptionCount").asInt()).isEqualTo(1);

        // 批准免测 -> 统计口径变化：应测 = 3-1 = 2，已测 2，待补测 0
        MvcResult approved = doPost(teacher, "/api/v1/exemptions/" + exemptionId + "/review",
                map("approved", true, "comment", "材料齐全，同意免测。"));
        assertThat(approved.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(approved).path("status").asText()).isEqualTo("APPROVED");
        assertThat(body(approved).path("reviewedByName").asText()).isEqualTo("王老师");
        // 重复审核冲突
        assertThat(doPost(teacher, "/api/v1/exemptions/" + exemptionId + "/review", map("approved", false))
                .getResponse().getStatus()).isEqualTo(409);

        JsonNode afterApprove = body(doGet(teacher, "/api/v1/batches/1"));
        assertThat(afterApprove.path("stats").path("exemptCount").asInt()).isEqualTo(1);
        assertThat(afterApprove.path("stats").path("expectedCount").asInt()).isEqualTo(2);
        assertThat(afterApprove.path("stats").path("testedCount").asInt()).isEqualTo(2);
        assertThat(afterApprove.path("stats").path("pendingMakeupCount").asInt()).isZero();
        assertThat(afterApprove.path("stats").path("pendingExemptionCount").asInt()).isZero();
        // 已批准免测的学生不能再建档或发布
        MvcResult blocked = doPost(teacher, "/api/v1/batches/1/tests", map("studentId", 6));
        assertThat(blocked.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(blocked).path("code").asText()).isEqualTo("EXEMPTION_APPROVED");

        // 关闭批次：禁止 CSV 预检与常规建档
        JsonNode closed = body(doPatch(teacher, "/api/v1/batches/1/status", map("status", "CLOSED")));
        assertThat(closed.path("status").asText()).isEqualTo("CLOSED");
        MvcResult closedPreview = previewCsv(teacher, 1, "student_login,item_code,value,unit\nstudent_c,run50,8.0,s\n");
        assertThat(closedPreview.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(closedPreview).path("code").asText()).isEqualTo("BATCH_CLOSED");

        // 管理员创建新学生并加入班级（新增应测与待补测人数）
        MvcResult createdUser = doPost(admin, "/api/v1/admin/users", map(
                "login", "student_d", "displayName", "学生丁", "role", "STUDENT", "password", "Demo@1234"));
        assertThat(createdUser.getResponse().getStatus()).isEqualTo(200);
        long studentDId = body(createdUser).path("id").asLong();
        assertThat(body(createdUser).path("role").asText()).isEqualTo("STUDENT");
        MvcResult added = doPost(admin, "/api/v1/admin/classes/1/students", map("userId", studentDId));
        assertThat(added.getResponse().getStatus()).isEqualTo(200);
        // 学生只能归属一个班级
        MvcResult duplicateMember = doPost(admin, "/api/v1/admin/classes/1/students", map("userId", studentDId));
        assertThat(duplicateMember.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(duplicateMember).path("code").asText()).isEqualTo("ALREADY_MEMBER");

        JsonNode statsWithNewStudent = body(doGet(teacher, "/api/v1/batches/1"));
        assertThat(statsWithNewStudent.path("stats").path("totalStudents").asInt()).isEqualTo(4);
        assertThat(statsWithNewStudent.path("stats").path("expectedCount").asInt()).isEqualTo(3);
        assertThat(statsWithNewStudent.path("stats").path("pendingMakeupCount").asInt()).isEqualTo(1);

        // 关闭批次后常规建档 409，补测建档允许
        MvcResult regularClosed = doPost(teacher, "/api/v1/batches/1/tests",
                map("studentId", studentDId, "attemptType", "REGULAR"));
        assertThat(regularClosed.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(regularClosed).path("code").asText()).isEqualTo("BATCH_CLOSED");
        MvcResult makeup = doPost(teacher, "/api/v1/batches/1/tests",
                map("studentId", studentDId, "attemptType", "MAKEUP"));
        assertThat(makeup.getResponse().getStatus()).isEqualTo(200);
        long makeupId = body(makeup).path("id").asLong();
        assertThat(body(makeup).path("attemptType").asText()).isEqualTo("MAKEUP");
        assertThat(body(makeup).path("status").asText()).isEqualTo("DRAFT");

        assertThat(doPut(teacher, "/api/v1/tests/" + makeupId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 8.5, "unit", "s"),
                map("itemCode", "jump", "value", 195, "unit", "cm")))).getResponse().getStatus()).isEqualTo(200);
        JsonNode scoredMakeup = body(doPost(teacher, "/api/v1/tests/" + makeupId + "/score", null));
        assertThat(new BigDecimal(scoredMakeup.path("total").asText())).isEqualByComparingTo("80.0");
        long makeupReportId = body(doPost(teacher, "/api/v1/tests/" + makeupId + "/reports", null)).path("reportId").asLong();
        assertThat(awaitReport(teacher, makeupReportId).path("status").asText()).isEqualTo("FALLBACK");
        JsonNode makeupDetail = body(doGet(teacher, "/api/v1/tests/" + makeupId));
        assertThat(doPost(teacher, "/api/v1/tests/" + makeupId + "/review",
                map("expectedVersion", makeupDetail.path("lockVersion").asInt(), "comment", "补测复核通过")).getResponse().getStatus()).isEqualTo(200);
        JsonNode makeupReviewed = body(doGet(teacher, "/api/v1/tests/" + makeupId));
        MvcResult makeupPublished = doPost(teacher, "/api/v1/tests/" + makeupId + "/publish",
                map("expectedVersion", makeupReviewed.path("lockVersion").asInt()));
        assertThat(makeupPublished.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(makeupPublished).path("attemptType").asText()).isEqualTo("MAKEUP");
        assertThat(body(makeupPublished).path("status").asText()).isEqualTo("PUBLISHED");

        JsonNode finalStats = body(doGet(teacher, "/api/v1/batches/1"));
        assertThat(finalStats.path("stats").path("totalStudents").asInt()).isEqualTo(4);
        assertThat(finalStats.path("stats").path("exemptCount").asInt()).isEqualTo(1);
        assertThat(finalStats.path("stats").path("expectedCount").asInt()).isEqualTo(3);
        assertThat(finalStats.path("stats").path("testedCount").asInt()).isEqualTo(3);
        assertThat(finalStats.path("stats").path("pendingMakeupCount").asInt()).isZero();

        // 新学生登录并查看本人已发布的补测成绩
        Session studentD = login("student_d", "Demo@1234");
        JsonNode dTests = body(doGet(studentD, "/api/v1/me/tests"));
        assertThat(dTests.size()).isEqualTo(1);
        assertThat(dTests.get(0).path("attemptType").asText()).isEqualTo("MAKEUP");
        assertThat(dTests.get(0).path("total").asText()).isEqualTo("80.0");

        // 下载模板应跳过已批准免测学生
        MvcResult template = doGet(teacher, "/api/v1/batches/1/csv-template");
        String templateText = template.getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(templateText).contains("student_d,run50,,s").doesNotContain("student_c,");
    }

    // =====================================================================
    // 规则版本校验、复制修订、正式配置与审计
    // =====================================================================
    @Test
    @Order(12)
    @DisplayName("规则治理：启用前校验区间/权重/样例，启用版本只读，复制修订；正式配置缺失禁止发布")
    void ruleGovernanceValidationVersioningAndFormalGate() throws Exception {
        // 演示规则校验通过
        JsonNode demoValidation = body(doPost(admin, "/api/v1/admin/rule-sets/1/validate", null));
        assertThat(demoValidation.path("valid").asBoolean()).isTrue();
        assertThat(demoValidation.path("issues").size()).isZero();
        assertThat(demoValidation.path("samples").size()).isEqualTo(6);
        assertThat(demoValidation.path("samples")).allMatch(s -> s.path("passed").asBoolean());
        assertThat(new BigDecimal(demoValidation.path("weightSums").get(0).path("totalWeight").asText()))
                .isEqualByComparingTo("1.0000");

        // 已启用版本只读
        MvcResult readonlyUpdate = doPut(admin, "/api/v1/admin/rule-sets/1", map(
                "code", "DEMO_2024", "name", "试图修改已启用版本", "source", "x", "scope", "x",
                "isDemo", true, "formalConfig", null, "notes", "", "rules", validDemoRules("a")));
        assertThat(readonlyUpdate.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(readonlyUpdate).path("code").asText()).isEqualTo("RULE_SET_READONLY");

        // 复制为新版本 -> DRAFT v2
        MvcResult cloned = doPost(admin, "/api/v1/admin/rule-sets/1/clone", null);
        assertThat(cloned.getResponse().getStatus()).isEqualTo(200);
        JsonNode clone = body(cloned);
        long cloneId = clone.path("id").asLong();
        assertThat(clone.path("status").asText()).isEqualTo("DRAFT");
        assertThat(clone.path("version").asInt()).isEqualTo(2);
        assertThat(clone.path("code").asText()).isEqualTo("DEMO_2024");
        assertThat(clone.path("rules").size()).isEqualTo(6);

        // 编辑草稿：制造空档 + 权重合计 0.9 -> 校验不通过，禁止启用
        List<Map<String, Object>> broken = List.of(
                ruleRow("DEMO", "run50", "s", 0.0, 8.0, 90.0, 0.5),
                ruleRow("DEMO", "run50", "s", 9.0, null, 70.0, 0.5),
                ruleRow("DEMO", "jump", "cm", 0.0, 200.0, 80.0, 0.4),
                ruleRow("DEMO", "jump", "cm", 200.0, null, 90.0, 0.4));
        MvcResult updated = doPut(admin, "/api/v1/admin/rule-sets/" + cloneId, map(
                "code", "DEMO_2024", "name", "演示规则修订草稿", "source", "管理员修订", "scope", "DEMO",
                "isDemo", true, "formalConfig", null, "notes", "", "rules", broken));
        assertThat(updated.getResponse().getStatus()).isEqualTo(200);
        JsonNode invalidValidation = body(doPost(admin, "/api/v1/admin/rule-sets/" + cloneId + "/validate", null));
        assertThat(invalidValidation.path("valid").asBoolean()).isFalse();
        List<String> issueCodes = new ArrayList<>();
        invalidValidation.path("issues").forEach(i -> issueCodes.add(i.path("code").asText()));
        assertThat(issueCodes).contains("INTERVAL_GAP", "WEIGHT_SUM");
        MvcResult blockedPublish = doPost(admin, "/api/v1/admin/rule-sets/" + cloneId + "/publish", null);
        assertThat(blockedPublish.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(blockedPublish).path("code").asText()).isEqualTo("RULE_VALIDATION_FAILED");
        assertThat(fieldNames(body(blockedPublish))).isNotEmpty();

        // 修正空档但权重仍为 0.9 -> 仅权重问题
        List<Map<String, Object>> gapFixed = List.of(
                ruleRow("DEMO", "run50", "s", 0.0, 8.0, 90.0, 0.5),
                ruleRow("DEMO", "run50", "s", 8.0, 9.0, 80.0, 0.5),
                ruleRow("DEMO", "run50", "s", 9.0, null, 70.0, 0.5),
                ruleRow("DEMO", "jump", "cm", 0.0, 200.0, 80.0, 0.4),
                ruleRow("DEMO", "jump", "cm", 200.0, null, 90.0, 0.4));
        assertThat(doPut(admin, "/api/v1/admin/rule-sets/" + cloneId, map(
                "code", "DEMO_2024", "name", "演示规则修订草稿", "source", "管理员修订", "scope", "DEMO",
                "isDemo", true, "formalConfig", null, "notes", "", "rules", gapFixed)).getResponse().getStatus()).isEqualTo(200);
        JsonNode weightValidation = body(doPost(admin, "/api/v1/admin/rule-sets/" + cloneId + "/validate", null));
        assertThat(weightValidation.path("valid").asBoolean()).isFalse();
        assertThat(weightValidation.path("issues").size()).isGreaterThanOrEqualTo(1);
        assertThat(weightValidation.path("issues").get(0).path("code").asText()).isEqualTo("WEIGHT_SUM");

        // 修正权重为 1.0 -> 校验通过并启用 v2；v1 保持只读且未被修改
        List<Map<String, Object>> fixed = List.of(
                ruleRow("DEMO", "run50", "s", 0.0, 8.0, 90.0, 0.5),
                ruleRow("DEMO", "run50", "s", 8.0, 9.0, 80.0, 0.5),
                ruleRow("DEMO", "run50", "s", 9.0, null, 70.0, 0.5),
                ruleRow("DEMO", "jump", "cm", 0.0, 200.0, 80.0, 0.5),
                ruleRow("DEMO", "jump", "cm", 200.0, null, 90.0, 0.5));
        assertThat(doPut(admin, "/api/v1/admin/rule-sets/" + cloneId, map(
                "code", "DEMO_2024", "name", "演示规则修订草稿", "source", "管理员修订", "scope", "DEMO",
                "isDemo", true, "formalConfig", null, "notes", "", "rules", fixed)).getResponse().getStatus()).isEqualTo(200);
        MvcResult publishedV2 = doPost(admin, "/api/v1/admin/rule-sets/" + cloneId + "/publish", null);
        assertThat(publishedV2.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(publishedV2).path("status").asText()).isEqualTo("ENABLED");
        // 启用后再次编辑 -> 409
        assertThat(doPut(admin, "/api/v1/admin/rule-sets/" + cloneId, map(
                "code", "DEMO_2024", "name", "启用后再改", "source", "x", "scope", "x",
                "isDemo", true, "formalConfig", null, "notes", "", "rules", fixed)).getResponse().getStatus()).isEqualTo(409);
        JsonNode originalRuleSet = body(doGet(admin, "/api/v1/admin/rule-sets/1"));
        assertThat(originalRuleSet.path("rules").size()).isEqualTo(6);
        JsonNode originalRunFirst = null;
        for (JsonNode r : originalRuleSet.path("rules")) {
            if ("run50".equals(r.path("itemCode").asText()) && new BigDecimal(r.path("lower").asText()).compareTo(BigDecimal.ZERO) == 0) {
                originalRunFirst = r;
            }
        }
        assertThat(originalRunFirst).isNotNull();
        assertThat(new BigDecimal(originalRunFirst.path("points").asText())).isEqualByComparingTo("90");

        // 正式规则缺少配置：禁止发布；启用前草稿不能建批次
        MvcResult formalDraftResult = doPost(admin, "/api/v1/admin/rule-sets", map(
                "code", "FORMAL_T1", "name", "正式规则（待确认）", "source", "学校评分标准确认稿",
                "scope", "2026 级本科男生", "isDemo", false, "formalConfig", null, "notes", "正式配置待补充",
                "rules", validDemoRules("a")));
        assertThat(formalDraftResult.getResponse().getStatus()).isEqualTo(200);
        long formalId = body(formalDraftResult).path("id").asLong();
        JsonNode formalInvalid = body(doPost(admin, "/api/v1/admin/rule-sets/" + formalId + "/validate", null));
        assertThat(formalInvalid.path("valid").asBoolean()).isFalse();
        assertThat(formalInvalid.path("issues")).anyMatch(i -> "FORMAL_CONFIG".equals(i.path("code").asText()));
        MvcResult formalBlocked = doPost(admin, "/api/v1/admin/rule-sets/" + formalId + "/publish", null);
        assertThat(formalBlocked.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(formalBlocked).path("code").asText()).isEqualTo("RULE_VALIDATION_FAILED");
        assertThat(fieldNames(body(formalBlocked))).anyMatch(f -> f.contains("FORMAL_CONFIG"));
        MvcResult batchWithDraft = doPost(teacher, "/api/v1/classes/1/batches", map(
                "name", "错误批次", "term", "2026-2027", "ruleSetId", formalId));
        assertThat(batchWithDraft.getResponse().getStatus()).isEqualTo(422);
        assertThat(body(batchWithDraft).path("code").asText()).isEqualTo("RULE_SET_NOT_ENABLED");

        // 补全正式配置（封顶/加分上限/等级/加分/派生指标数组）后校验通过并启用
        Map<String, Object> formalConfig = map(
                "maxBonus", 2, "cap", 100,
                "grades", List.of(map("minTotal", 100, "grade", "优秀"), map("minTotal", 0, "grade", "合格")),
                "bonus", List.of(map("itemCode", "run50", "minPoints", 90, "bonusPoints", 2)),
                "derived", List.of());
        MvcResult formalUpdated = doPut(admin, "/api/v1/admin/rule-sets/" + formalId, map(
                "code", "FORMAL_T1", "name", "正式规则（待确认）", "source", "学校评分标准确认稿",
                "scope", "2026 级本科男生", "isDemo", false,
                "formalConfig", json(formalConfig), "notes", "正式配置已补充",
                "rules", validDemoRules("a")));
        assertThat(formalUpdated.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(doPost(admin, "/api/v1/admin/rule-sets/" + formalId + "/validate", null)).path("valid").asBoolean()).isTrue();
        MvcResult formalPublished = doPost(admin, "/api/v1/admin/rule-sets/" + formalId + "/publish", null);
        assertThat(formalPublished.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(formalPublished).path("status").asText()).isEqualTo("ENABLED");
        // 使用正式规则创建批次 -> FORMAL 模式，且演示/正式标识正确
        MvcResult formalBatch = doPost(teacher, "/api/v1/classes/1/batches", map(
                "name", "正式规则验证批次", "term", "2026-2027 学年第一学期", "ruleSetId", formalId));
        assertThat(formalBatch.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(formalBatch).path("mode").asText()).isEqualTo("FORMAL");
        assertThat(body(formalBatch).path("isDemo").asBoolean()).isFalse();
        assertThat(body(formalBatch).path("ruleSetCode").asText()).isEqualTo("FORMAL_T1");

        // 审计日志可查询，且不包含整份模型内容
        MvcResult audit = doGet(admin, "/api/v1/admin/audit?limit=300");
        assertThat(audit.getResponse().getStatus()).isEqualTo(200);
        JsonNode logs = body(audit);
        assertThat(logs.size()).isGreaterThan(10);
        assertThat(logs).anyMatch(l -> "RULE_SET_PUBLISH".equals(l.path("action").asText()));
        assertThat(logs).anyMatch(l -> "EXEMPTION_APPROVE".equals(l.path("action").asText()));
        assertThat(audit.getResponse().getContentAsString(StandardCharsets.UTF_8)).doesNotContain("resolved").doesNotContain("引用事实");
    }

    @Test
    @Order(13)
    @DisplayName("历史可比性与趋势：同规则版本才可比；不兼容记录并列展示并说明原因")
    void studentComparisonTrendAndIncomparability() throws Exception {
        // 学生甲目前只有一条当前发布成绩（修订 2），趋势仅 1 个可比点
        JsonNode singleTrend = body(doGet(studentA, "/api/v1/me/trend?baseTestId=" + testARev2Id));
        assertThat(singleTrend.path("comparableCount").asInt()).isEqualTo(1);
        assertThat(singleTrend.path("points").size()).isEqualTo(1);
        assertThat(new BigDecimal(singleTrend.path("points").get(0).path("total").asText())).isEqualByComparingTo("90.0");

        // 使用同一规则版本 v1 新建历史对照批次，由教师端发布一条 80.0 分记录
        MvcResult historyBatch = doPost(teacher, "/api/v1/classes/1/batches", map(
                "name", "2025-2026 学年春季学期模拟体测（历史对照）", "term", "2025-2026 学年第二学期", "ruleSetId", 1));
        assertThat(historyBatch.getResponse().getStatus()).isEqualTo(200);
        long historyBatchId = body(historyBatch).path("id").asLong();
        assertThat(body(historyBatch).path("mode").asText()).isEqualTo("DEMO");

        MvcResult historyTest = doPost(teacher, "/api/v1/batches/" + historyBatchId + "/tests", map("studentId", 4));
        assertThat(historyTest.getResponse().getStatus()).isEqualTo(200);
        long historyTestId = body(historyTest).path("id").asLong();
        assertThat(doPut(teacher, "/api/v1/tests/" + historyTestId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 8.2, "unit", "s"),
                map("itemCode", "jump", "value", 190, "unit", "cm")))).getResponse().getStatus()).isEqualTo(200);
        JsonNode historyScored = body(doPost(teacher, "/api/v1/tests/" + historyTestId + "/score", null));
        assertThat(new BigDecimal(historyScored.path("total").asText())).isEqualByComparingTo("80.0");
        long historyReportId = body(doPost(teacher, "/api/v1/tests/" + historyTestId + "/reports", null)).path("reportId").asLong();
        awaitReport(teacher, historyReportId);
        JsonNode historyReviewed = body(doPost(teacher, "/api/v1/tests/" + historyTestId + "/review",
                map("expectedVersion", body(doGet(teacher, "/api/v1/tests/" + historyTestId)).path("lockVersion").asInt(),
                        "comment", "复核通过")));
        assertThat(historyReviewed.path("status").asText()).isEqualTo("REVIEWED");
        assertThat(doPost(teacher, "/api/v1/tests/" + historyTestId + "/publish",
                map("expectedVersion", historyReviewed.path("lockVersion").asInt())).getResponse().getStatus()).isEqualTo(200);

        // 两次同规则版本、同分组、同项目定义的成绩可比，趋势 2 个点，差值 -10.0
        MvcResult comparison = doGet(studentA, "/api/v1/me/comparison?baseTestId=" + historyTestId + "&otherTestId=" + testARev2Id);
        assertThat(comparison.getResponse().getStatus()).isEqualTo(200);
        JsonNode cmp = body(comparison);
        assertThat(cmp.path("comparable").asBoolean()).isTrue();
        assertThat(new BigDecimal(cmp.path("baseTotal").asText())).isEqualByComparingTo("80.0");
        assertThat(new BigDecimal(cmp.path("otherTotal").asText())).isEqualByComparingTo("90.0");
        assertThat(new BigDecimal(cmp.path("totalDelta").asText())).isEqualByComparingTo("10.0");
        assertThat(cmp.path("items").size()).isEqualTo(2);
        JsonNode runDelta = null;
        for (JsonNode i : cmp.path("items")) {
            if ("run50".equals(i.path("itemCode").asText())) {
                runDelta = i;
            }
        }
        assertThat(runDelta).isNotNull();
        assertThat(new BigDecimal(runDelta.path("pointsDelta").asText())).isEqualByComparingTo("10.0");

        JsonNode trend = body(doGet(studentA, "/api/v1/me/trend?baseTestId=" + historyTestId));
        assertThat(trend.path("comparableCount").asInt()).isEqualTo(2);
        assertThat(trend.path("excludedCount").asInt()).isZero();
        assertThat(trend.path("points").size()).isEqualTo(2);
        // 按发布时间升序排列（修订 2 先前发布 -> 90.0，历史对照批次刚刚发布 -> 80.0）
        assertThat(new BigDecimal(trend.path("points").get(0).path("total").asText())).isEqualByComparingTo("90.0");
        assertThat(new BigDecimal(trend.path("points").get(1).path("total").asText())).isEqualByComparingTo("80.0");
        assertThat(trend.path("points").get(0).path("publishedAt").asText())
                .isLessThanOrEqualTo(trend.path("points").get(1).path("publishedAt").asText());

        // 不可比较：用刚启用的 DEMO_2024 v2 批次发布一条学生甲成绩，再与 v1 比较
        JsonNode v2List = body(doGet(admin, "/api/v1/rule-sets"));
        long v2Id = -1;
        for (JsonNode rs : v2List) {
            if ("DEMO_2024".equals(rs.path("code").asText()) && rs.path("version").asInt() == 2) {
                v2Id = rs.path("id").asLong();
            }
        }
        assertThat(v2Id).isPositive();
        MvcResult v2Batch = doPost(teacher, "/api/v1/classes/1/batches", map(
                "name", "规则 v2 对照批次", "term", "2026-2027 学年第二学期", "ruleSetId", v2Id));
        assertThat(v2Batch.getResponse().getStatus()).isEqualTo(200);
        long v2BatchId = body(v2Batch).path("id").asLong();
        long v2TestId = body(doPost(teacher, "/api/v1/batches/" + v2BatchId + "/tests", map("studentId", 4))).path("id").asLong();
        assertThat(doPut(teacher, "/api/v1/tests/" + v2TestId + "/results", map("results", List.of(
                map("itemCode", "run50", "value", 8.0, "unit", "s"),
                map("itemCode", "jump", "value", 205, "unit", "cm")))).getResponse().getStatus()).isEqualTo(200);
        assertThat(doPost(teacher, "/api/v1/tests/" + v2TestId + "/score", null).getResponse().getStatus()).isEqualTo(200);
        awaitReport(teacher, body(doPost(teacher, "/api/v1/tests/" + v2TestId + "/reports", null)).path("reportId").asLong());
        JsonNode v2Reviewed = body(doPost(teacher, "/api/v1/tests/" + v2TestId + "/review",
                map("expectedVersion", body(doGet(teacher, "/api/v1/tests/" + v2TestId)).path("lockVersion").asInt(), "comment", "同意")));
        assertThat(doPost(teacher, "/api/v1/tests/" + v2TestId + "/publish",
                map("expectedVersion", v2Reviewed.path("lockVersion").asInt())).getResponse().getStatus()).isEqualTo(200);

        MvcResult incompatible = doGet(studentA, "/api/v1/me/comparison?baseTestId=" + testARev2Id + "&otherTestId=" + v2TestId);
        assertThat(incompatible.getResponse().getStatus()).isEqualTo(200);
        JsonNode badCmp = body(incompatible);
        assertThat(badCmp.path("comparable").asBoolean()).isFalse();
        assertThat(badCmp.path("reason").asText()).contains("评分规则版本不同");
        assertThat(badCmp.path("items").size()).isEqualTo(2);
        assertThat(badCmp.path("items").get(0).path("basePoints").isNull()).isFalse();

        // 以 v1 成绩为基准的趋势只纳入 2 条可比记录（v2 与另一 v1 不混入），排除规则版本不同的记录
        JsonNode mixedTrend = body(doGet(studentA, "/api/v1/me/trend?baseTestId=" + historyTestId));
        assertThat(mixedTrend.path("comparableCount").asInt()).isEqualTo(2);
        assertThat(mixedTrend.path("excludedCount").asInt()).isEqualTo(1);
        assertThat(mixedTrend.path("points").size()).isEqualTo(2);
        assertThat(mixedTrend.path("excluded").get(0).path("reason").asText()).contains("评分规则版本不同");
    }
    @Test
    @Order(14)
    void nationalCsvEntryAndScoreAgree() throws Exception {
        jdbcTemplate.update("UPDATE users SET sex='MALE', grade='UG1' WHERE login='student_a'");
        long gb = jdbcTemplate.queryForObject("SELECT id FROM rule_sets WHERE code='GB_2014' AND version=1", Long.class);
        long batch = body(doPost(teacher, "/api/v1/classes/1/batches",
                map("name", "精度测试", "term", "测试学期", "ruleSetId", gb))).path("id").asLong();
        String csv = """
                student_login,item_code,value,unit
                student_a,run50,6.79,s
                student_a,jump,273.99,cm
                student_a,weight,70,kg
                student_a,height,175.15,cm
                student_a,vital_capacity,5040.9,mL
                student_a,sit_reach,-1.25,cm
                student_a,pullup,19,次
                student_a,run1000,197,s
                """;
        assertThat(body(previewCsv(teacher, batch, csv.replace("6.79", "6.791"))).path("status").asText()).isEqualTo("INVALID");
        JsonNode preview = body(previewCsv(teacher, batch, csv));
        assertThat(preview.path("status").asText()).isEqualTo("READY");
        JsonNode commit = body(doPost(teacher, "/api/v1/batches/" + batch + "/commit",
                map("previewId", preview.path("previewId").asText(), "digest", preview.path("digest").asText())));
        String path = "/api/v1/tests/" + commit.path("testIds").get(0).asLong();
        JsonNode saved = body(doGet(teacher, path));
        assertThat(item(saved, "run50").path("value").decimalValue()).isEqualByComparingTo("6.8");
        assertThat(item(saved, "jump").path("value").decimalValue()).isEqualByComparingTo("273");
        assertThat(item(saved, "height").path("value").decimalValue()).isEqualByComparingTo("175.2");
        JsonNode edited = body(doPut(teacher, path + "/results",
                map("results", java.util.stream.StreamSupport.stream(saved.path("results").spliterator(), false)
                        .filter(row -> !"bmi".equals(row.path("itemCode").asText()))
                        .map(row -> map("itemCode", row.path("itemCode").asText(), "value",
                                "run50".equals(row.path("itemCode").asText()) ? 6.79 : row.path("value").asDouble(),
                                "unit", row.path("unit").asText())).toList())));
        assertThat(item(edited, "run50").path("value").decimalValue()).isEqualByComparingTo("6.8");
        assertThat(item(body(doPost(teacher, path + "/score", null)), "run50").path("points").decimalValue())
                .isEqualByComparingTo("95");
    }
    @Test
    @Order(15)
    void staffApplyWithinClassOnly() throws Exception {
        long batch = body(doPost(teacher, "/api/v1/classes/1/batches",
                map("name", "代申请测试", "term", "测试学期", "ruleSetId", 1))).path("id").asLong();
        String path = "/api/v1/batches/" + batch + "/exemptions";
        var request = map("studentId", 4, "reason", "合成夹具");
        assertThat(doPost(teacher2, path, request).getResponse().getStatus()).isEqualTo(403);
        assertThat(doPost(teacher, path, map("studentId", 999999, "reason", "测试")).getResponse().getStatus()).isEqualTo(422);
        assertThat(body(doPost(teacher, path, request)).path("status").asText()).isEqualTo("PENDING");
        assertThat(doPost(teacher, path, request).getResponse().getStatus()).isEqualTo(409);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM tests WHERE batch_id=?", Integer.class, batch)).isZero();
    }
    @Test
    @Order(16)
    void unknownApiPreservesAuthenticationAndSecurityHeaders() throws Exception {
        String path = "/api/v1/unmapped-test-route";
        assertThat(mockMvc.perform(get(path)).andReturn().getResponse().getStatus()).isEqualTo(401);
        MvcResult missing = doGet(login("teacher1", "Demo@1234"), path);
        assertThat(missing.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(missing).path("code").asText()).isEqualTo("NOT_FOUND");
        assertThat(body(missing).path("message").asText()).isNotBlank();
        assertThat(body(missing).path("fieldErrors").isArray()).isTrue();
        assertThat(missing.getResponse().getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
        assertThat(missing.getResponse().getHeader("X-Frame-Options")).isEqualTo("DENY");
        assertThat(missing.getResponse().getHeader("Cache-Control")).contains("no-store");
    }
}
