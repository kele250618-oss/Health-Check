package com.healthcheck;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.UserMapper;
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
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * EXAM-03 成绩确认、公示与申诉集成测试（AC-01~AC-16）。
 * 真实 MySQL 测试库；Flyway clean + migrate 后自建已发布成绩夹具；不触碰开发库。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class ScoreAppealIntegrationTest {

    private static final String CSRF_HEADER = "X-XSRF-TOKEN";
    private static final String PASSWORD = "Demo@1234";
    private static final long BATCH_ID = 1L;

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;
    @Autowired
    private JdbcTemplate jdbcTemplate;
    @Autowired
    private UserMapper userMapper;
    @Autowired
    private PasswordEncoder passwordEncoder;

    private record Session(MockHttpSession session, String csrf) {
    }

    private Session admin;
    private Session teacher1;
    private Session teacher2;
    private Session studentA;
    private Session studentB;
    private Session studentC;
    private Session extra1;
    private Session extra2;

    private long studentAId;
    private long studentBId;
    private long studentCId;
    private long teacher1Id;
    private long adminId;
    private long testA;
    private long testB;
    private long testExtra1;
    private long testExtra2;
    private long appealA;
    private long appealExtra1;
    private long appealExtra2;
    private long appealB;
    private long revisionB;
    private long testC;
    private long appealC;
    private long revisionC;

    @BeforeAll
    void setUp() throws Exception {
        flyway.clean();
        flyway.migrate();
        admin = login("admin", PASSWORD);
        teacher1 = login("teacher1", PASSWORD);
        teacher2 = login("teacher2", PASSWORD);
        studentA = login("student_a", PASSWORD);
        studentB = login("student_b", PASSWORD);
        studentC = login("student_c", PASSWORD);
        adminId = userId("admin");
        teacher1Id = userId("teacher1");
        studentAId = userId("student_a");
        studentBId = userId("student_b");
        studentCId = userId("student_c");

        // 学生甲/乙与两个临时学生：当前已发布版本；学生丙留空用于 AC-01 与 AC-15。
        testA = insertPublishedTest(studentAId);
        testB = insertPublishedTest(studentBId);
        createTempStudent("appeal_extra1", "申诉临时学生一");
        createTempStudent("appeal_extra2", "申诉临时学生二");
        extra1 = login("appeal_extra1", PASSWORD);
        extra2 = login("appeal_extra2", PASSWORD);
        testExtra1 = insertPublishedTest(userId("appeal_extra1"));
        testExtra2 = insertPublishedTest(userId("appeal_extra2"));
    }

    // ==================== AC-01 ====================

    @Test
    @Order(1)
    @DisplayName("AC-01 学生无当前发布成绩时返回空数组")
    void ac01_noPublishedReturnsEmpty() throws Exception {
        MvcResult result = doGet(studentC, "/api/v1/me/score-publicity");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(result).isArray()).isTrue();
        assertThat(body(result)).isEmpty();
    }

    // ==================== AC-02 / AC-03 ====================

    @Test
    @Order(2)
    @DisplayName("AC-02/AC-03 公示期默认 7 天、确认幂等并写审计")
    void ac02_ac03_publicityAndConfirmIdempotent() throws Exception {
        MvcResult listed = doGet(studentA, "/api/v1/me/score-publicity");
        assertThat(listed.getResponse().getStatus()).isEqualTo(200);
        JsonNode rows = body(listed);
        assertThat(rows.size()).isEqualTo(1);
        JsonNode row = rows.get(0);
        assertThat(row.path("testId").asLong()).isEqualTo(testA);
        assertThat(row.path("inPublicityWindow").asBoolean()).isTrue();
        assertThat(row.path("confirmed").asBoolean()).isFalse();
        assertThat(row.path("canConfirm").asBoolean()).isTrue();
        assertThat(row.path("canAppeal").asBoolean()).isTrue();
        assertThat(row.path("canWithdraw").asBoolean()).isFalse();
        assertThat(row.path("appeal").isNull()).isTrue();
        LocalDateTime publishedAt = LocalDateTime.parse(row.path("publishedAt").asText());
        LocalDateTime publicityEndsAt = LocalDateTime.parse(row.path("publicityEndsAt").asText());
        assertThat(Duration.between(publishedAt, publicityEndsAt).toDays()).isEqualTo(7);

        MvcResult first = doPost(studentA, "/api/v1/me/tests/" + testA + "/confirmation", null);
        assertThat(first.getResponse().getStatus()).isEqualTo(200);
        JsonNode confirmed = body(first);
        assertThat(confirmed.path("confirmed").asBoolean()).isTrue();
        assertThat(confirmed.path("canConfirm").asBoolean()).isFalse();
        assertThat(confirmed.path("canAppeal").asBoolean()).isTrue();
        assertThat(confirmed.path("confirmedAt").isNull()).isFalse();
        assertThat(countConfirmations(testA, studentAId)).isEqualTo(1);
        assertThat(auditCount("SCORE_CONFIRMED", testA)).isEqualTo(1);

        MvcResult second = doPost(studentA, "/api/v1/me/tests/" + testA + "/confirmation", null);
        assertThat(second.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(second).path("confirmed").asBoolean()).isTrue();
        assertThat(countConfirmations(testA, studentAId)).isEqualTo(1);
        assertThat(auditCount("SCORE_CONFIRMED", testA)).isEqualTo(1);
    }

    // ==================== AC-04 ====================

    @Test
    @Order(3)
    @DisplayName("AC-04 公示期已过：标记不可用，直接确认/申诉返回 409 PUBLICITY_WINDOW_CLOSED")
    void ac04_expiredWindowBlocks() throws Exception {
        jdbcTemplate.update("UPDATE tests SET published_at = DATE_SUB(NOW(3), INTERVAL 8 DAY) WHERE id = ?", testB);
        try {
            JsonNode row = onlyPublicityRow(studentB, testB);
            assertThat(row.path("inPublicityWindow").asBoolean()).isFalse();
            assertThat(row.path("canConfirm").asBoolean()).isFalse();
            assertThat(row.path("canAppeal").asBoolean()).isFalse();

            MvcResult confirm = doPost(studentB, "/api/v1/me/tests/" + testB + "/confirmation", null);
            assertThat(confirm.getResponse().getStatus()).isEqualTo(409);
            assertThat(body(confirm).path("code").asText()).isEqualTo("PUBLICITY_WINDOW_CLOSED");

            MvcResult appeal = doPost(studentB, "/api/v1/me/tests/" + testB + "/appeals",
                    map("reason", "公示期已过仍尝试提交申诉用于验证窗口关闭"));
            assertThat(appeal.getResponse().getStatus()).isEqualTo(409);
            assertThat(body(appeal).path("code").asText()).isEqualTo("PUBLICITY_WINDOW_CLOSED");
            assertThat(countAppeals(testB, studentBId)).isZero();
        } finally {
            jdbcTemplate.update("UPDATE tests SET published_at = NOW(3) WHERE id = ?", testB);
        }
    }

    // ==================== AC-05 / AC-06 ====================

    @Test
    @Order(4)
    @DisplayName("AC-05 已确认后仍可申诉；AC-06 申诉理由 10~500 字校验且失败不落库")
    void ac05_ac06_confirmThenAppealAndReasonValidation() throws Exception {
        String rawReason = "  50 米跑原始成绩与预期不一致，申请复核  ";
        MvcResult submitted = doPost(studentA, "/api/v1/me/tests/" + testA + "/appeals",
                map("reason", rawReason));
        assertThat(submitted.getResponse().getStatus()).isEqualTo(200);
        JsonNode appeal = body(submitted);
        appealA = appeal.path("id").asLong();
        assertThat(appeal.path("status").asText()).isEqualTo("PENDING");
        assertThat(appeal.path("reason").asText()).isEqualTo(rawReason.trim());
        assertThat(appeal.path("batchId").asLong()).isEqualTo(BATCH_ID);
        assertThat(countConfirmations(testA, studentAId)).isEqualTo(1);
        assertThat(countAppeals(testA, studentAId)).isEqualTo(1);
        assertThat(auditCount("SCORE_APPEAL_SUBMITTED", appealA)).isEqualTo(1);
        assertThat(notificationCount(teacher1Id, "SCORE_APPEAL_SUBMITTED",
                "/teacher/batches/" + BATCH_ID + "?tab=appeals")).isEqualTo(1);
        JsonNode afterAppeal = onlyPublicityRow(studentA, testA);
        assertThat(afterAppeal.path("canAppeal").asBoolean()).isFalse();
        assertThat(afterAppeal.path("canWithdraw").asBoolean()).isTrue();
        assertThat(afterAppeal.path("appeal").path("id").asLong()).isEqualTo(appealA);

        int auditBefore = countAuditAction("SCORE_APPEAL_SUBMITTED");
        int noticeBefore = notificationCount(teacher1Id, "SCORE_APPEAL_SUBMITTED",
                "/teacher/batches/" + BATCH_ID + "?tab=appeals");
        for (String bad : List.of("", "123456789", "x".repeat(501))) {
            MvcResult invalid = doPost(studentB, "/api/v1/me/tests/" + testB + "/appeals",
                    map("reason", bad));
            assertThat(invalid.getResponse().getStatus()).as("invalid reason length=%s", bad.length()).isEqualTo(422);
            assertThat(body(invalid).path("code").asText()).isEqualTo("VALIDATION_ERROR");
            assertThat(body(invalid).path("fieldErrors")).isNotEmpty();
        }
        assertThat(countAppeals(testB, studentBId)).isZero();
        assertThat(countAuditAction("SCORE_APPEAL_SUBMITTED")).isEqualTo(auditBefore);
        assertThat(notificationCount(teacher1Id, "SCORE_APPEAL_SUBMITTED",
                "/teacher/batches/" + BATCH_ID + "?tab=appeals")).isEqualTo(noticeBefore);
    }

    // ==================== AC-07 / AC-09 ====================

    @Test
    @Order(5)
    @DisplayName("AC-07/AC-09 重复申诉、撤回与撤回后再次提交均被正确拒绝")
    void ac07_ac09_duplicateWithdrawAndResubmit() throws Exception {
        MvcResult duplicate = doPost(studentA, "/api/v1/me/tests/" + testA + "/appeals",
                map("reason", "重复提交申诉用于验证唯一约束与错误码"));
        assertThat(duplicate.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(duplicate).path("code").asText()).isEqualTo("APPEAL_ALREADY_EXISTS");
        assertThat(countAppeals(testA, studentAId)).isEqualTo(1);

        MvcResult withdrawn = doPost(studentA, "/api/v1/me/score-appeals/" + appealA + "/withdraw", null);
        assertThat(withdrawn.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(withdrawn).path("status").asText()).isEqualTo("WITHDRAWN");
        assertThat(body(withdrawn).path("resolvedAt").isNull()).isFalse();
        assertThat(auditCount("SCORE_APPEAL_WITHDRAWN", appealA)).isEqualTo(1);

        MvcResult again = doPost(studentA, "/api/v1/me/score-appeals/" + appealA + "/withdraw", null);
        assertThat(again.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(again).path("code").asText()).isEqualTo("APPEAL_NOT_PENDING");

        MvcResult resubmit = doPost(studentA, "/api/v1/me/tests/" + testA + "/appeals",
                map("reason", "撤回后再次提交申诉应被唯一约束拒绝"));
        assertThat(resubmit.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(resubmit).path("code").asText()).isEqualTo("APPEAL_ALREADY_EXISTS");
        assertThat(countAppeals(testA, studentAId)).isEqualTo(1);
        assertThat(countConfirmations(testA, studentAId)).isEqualTo(1);
    }

    // ==================== AC-08 ====================

    @Test
    @Order(6)
    @DisplayName("AC-08 学生访问/操作他人成绩或申诉返回 404，不泄露存在性")
    void ac08_otherStudentIsolation() throws Exception {
        MvcResult confirmOther = doPost(studentB, "/api/v1/me/tests/" + testA + "/confirmation", null);
        assertThat(confirmOther.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(confirmOther).path("code").asText()).isEqualTo("TEST_NOT_FOUND");

        MvcResult appealOther = doPost(studentB, "/api/v1/me/tests/" + testA + "/appeals",
                map("reason", "尝试对他人成绩提交申诉应返回不存在"));
        assertThat(appealOther.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(appealOther).path("code").asText()).isEqualTo("TEST_NOT_FOUND");

        MvcResult withdrawOther = doPost(studentB, "/api/v1/me/score-appeals/" + appealA + "/withdraw", null);
        assertThat(withdrawOther.getResponse().getStatus()).isEqualTo(404);
        assertThat(body(withdrawOther).path("code").asText()).isEqualTo("APPEAL_NOT_FOUND");
        assertThat(countAppeals(testA, studentAId)).isEqualTo(1);
    }

    // ==================== AC-11 的证据准备 + AC-10 ====================

    @Test
    @Order(7)
    @DisplayName("AC-10 教师/管理员批次申诉列表：权限、状态与关键词筛选")
    void ac10_staffListFiltersAndAuthorization() throws Exception {
        appealExtra1 = submitAppeal(extra1, testExtra1, "申诉临时学生一的成绩复核理由，用于教师驳回与列表筛选");
        appealExtra2 = submitAppeal(extra2, testExtra2, "申诉临时学生二的成绩复核理由，用于管理员驳回与列表筛选");

        MvcResult teacherList = doGet(teacher1, "/api/v1/batches/" + BATCH_ID + "/score-appeals");
        assertThat(teacherList.getResponse().getStatus()).isEqualTo(200);
        JsonNode teacherRows = body(teacherList);
        assertThat(teacherRows.size()).isGreaterThanOrEqualTo(3);
        assertThat(teacherRows.findValuesAsText("status")).contains("WITHDRAWN", "PENDING");
        assertThat(teacherRows.findValuesAsText("studentLogin")).contains("appeal_extra1", "appeal_extra2");

        MvcResult adminList = doGet(admin, "/api/v1/batches/" + BATCH_ID + "/score-appeals");
        assertThat(adminList.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(adminList).size()).isEqualTo(teacherRows.size());

        MvcResult pending = doGet(teacher1, "/api/v1/batches/" + BATCH_ID + "/score-appeals?status=PENDING");
        assertThat(pending.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(pending).size()).isEqualTo(2);
        assertThat(body(pending).findValuesAsText("status")).containsOnly("PENDING");

        MvcResult keyword = doGet(teacher1, "/api/v1/batches/" + BATCH_ID + "/score-appeals?keyword=appeal_extra1");
        assertThat(keyword.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(keyword).size()).isEqualTo(1);
        assertThat(body(keyword).get(0).path("studentLogin").asText()).isEqualTo("appeal_extra1");

        MvcResult teacher2List = doGet(teacher2, "/api/v1/batches/" + BATCH_ID + "/score-appeals");
        assertThat(teacher2List.getResponse().getStatus()).isEqualTo(403);
    }

    // ==================== AC-11 ====================

    @Test
    @Order(8)
    @DisplayName("AC-11 教师/管理员驳回：意见 2~500 字、状态/通知/审计与权限")
    void ac11_rejectWithNoteAndNotification() throws Exception {
        for (String bad : List.of("", "x", "x".repeat(501))) {
            MvcResult invalid = doPost(teacher1, "/api/v1/score-appeals/" + appealExtra1 + "/reject",
                    map("note", bad));
            assertThat(invalid.getResponse().getStatus()).as("invalid note length=%s", bad.length()).isEqualTo(422);
            assertThat(body(invalid).path("code").asText()).isEqualTo("VALIDATION_ERROR");
        }
        assertThat(appealStatus(appealExtra1)).isEqualTo("PENDING");

        MvcResult rejected = doPost(teacher1, "/api/v1/score-appeals/" + appealExtra1 + "/reject",
                map("note", "材料不足，维持原成绩"));
        assertThat(rejected.getResponse().getStatus()).isEqualTo(200);
        JsonNode rejectedBody = body(rejected);
        assertThat(rejectedBody.path("status").asText()).isEqualTo("REJECTED");
        assertThat(rejectedBody.path("resolutionNote").asText()).isEqualTo("材料不足，维持原成绩");
        assertThat(rejectedBody.path("resolvedBy").asLong()).isEqualTo(teacher1Id);
        assertThat(rejectedBody.path("resolvedByName").asText()).isEqualTo("王老师");
        assertThat(rejectedBody.path("resolvedAt").isNull()).isFalse();
        assertThat(auditCount("SCORE_APPEAL_REJECTED", appealExtra1)).isEqualTo(1);
        assertThat(notificationCount(userId("appeal_extra1"), "SCORE_APPEAL_REJECTED",
                "/student/history?tab=appeals")).isEqualTo(1);

        // 管理员也可处理（处理另一条 PENDING 申诉）
        MvcResult rejectedByAdmin = doPost(admin, "/api/v1/score-appeals/" + appealExtra2 + "/reject",
                map("note", "管理员复核后维持原成绩"));
        assertThat(rejectedByAdmin.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(rejectedByAdmin).path("status").asText()).isEqualTo("REJECTED");
        assertThat(body(rejectedByAdmin).path("resolvedBy").asLong()).isEqualTo(adminId);
        assertThat(notificationCount(userId("appeal_extra2"), "SCORE_APPEAL_REJECTED",
                "/student/history?tab=appeals")).isEqualTo(1);
    }

    // ==================== AC-13 / AC-12 ====================

    @Test
    @Order(9)
    @DisplayName("AC-13 已存在进行中修订时受理返回 409，申诉保持 PENDING")
    void ac13_activeRevisionConflict() throws Exception {
        appealB = submitAppeal(studentB, testB, "学生乙对 50 米跑成绩有疑问，申请复核并等待处理");
        MvcResult manualRevision = doPost(teacher1, "/api/v1/tests/" + testB + "/revisions",
                map("reason", "教师独立发起的成绩更正"));
        assertThat(manualRevision.getResponse().getStatus()).isEqualTo(200);
        long conflictRevisionId = body(manualRevision).path("id").asLong();

        MvcResult accept = doPost(teacher1, "/api/v1/score-appeals/" + appealB + "/accept",
                map("note", "同意受理，进入更正流程"));
        assertThat(accept.getResponse().getStatus()).isEqualTo(409);
        assertThat(body(accept).path("code").asText()).isEqualTo("ACTIVE_REVISION_EXISTS");
        assertThat(appealStatus(appealB)).isEqualTo("PENDING");
        assertThat(countRevisions(testB, studentBId)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM tests WHERE id = ?", String.class, conflictRevisionId))
                .isEqualTo("DRAFT");

        MvcResult deleted = doDelete(teacher1, "/api/v1/tests/" + conflictRevisionId);
        assertThat(deleted.getResponse().getStatus()).isEqualTo(204);
        assertThat(countRevisions(testB, studentBId)).isZero();
    }

    @Test
    @Order(10)
    @DisplayName("AC-12 受理申诉：创建 DRAFT 更正修订、状态/通知/审计正确")
    void ac12_acceptCreatesRevision() throws Exception {
        MvcResult accepted = doPost(teacher1, "/api/v1/score-appeals/" + appealB + "/accept",
                map("note", "同意受理，进入更正流程"));
        assertThat(accepted.getResponse().getStatus()).isEqualTo(200);
        JsonNode acceptedBody = body(accepted);
        revisionB = acceptedBody.path("revisionTestId").asLong();
        JsonNode appeal = acceptedBody.path("appeal");
        assertThat(appeal.path("status").asText()).isEqualTo("ACCEPTED");
        assertThat(appeal.path("revisionTestId").asLong()).isEqualTo(revisionB);
        assertThat(appeal.path("revisionTestRevision").asInt()).isEqualTo(2);
        assertThat(appeal.path("revisionTestStatus").asText()).isEqualTo("DRAFT");
        assertThat(appeal.path("resolutionNote").asText()).isEqualTo("同意受理，进入更正流程");
        assertThat(auditCount("SCORE_APPEAL_ACCEPTED", appealB)).isEqualTo(1);
        assertThat(notificationCount(studentBId, "SCORE_APPEAL_ACCEPTED",
                "/student/history?tab=appeals")).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT status FROM tests WHERE id = ? AND base_test_id = ? AND revision = 2",
                String.class, revisionB, testB)).isEqualTo("DRAFT");
        assertThat(jdbcTemplate.queryForObject("SELECT is_current FROM tests WHERE id = ?", Integer.class, testB))
                .isEqualTo(1);
    }

    // ==================== AC-14 ====================

    @Test
    @Order(11)
    @DisplayName("AC-14 更正修订评分复核发布后：旧版归档、新版当前、ACCEPTED 申诉自动 CORRECTED")
    void ac14_publishRevisionCorrectsAcceptedAppeal() throws Exception {
        prepareRevisionForPublish(revisionB, "88.0", "良好", teacher1Id);
        MvcResult published = doPost(teacher1, "/api/v1/tests/" + revisionB + "/publish", map());
        assertThat(published.getResponse().getStatus()).isEqualTo(200);

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM tests WHERE id = ?", String.class, testB))
                .isEqualTo("ARCHIVED");
        assertThat(jdbcTemplate.queryForObject("SELECT is_current FROM tests WHERE id = ?", Integer.class, testB))
                .isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM tests WHERE id = ?", String.class, revisionB))
                .isEqualTo("PUBLISHED");
        assertThat(jdbcTemplate.queryForObject("SELECT is_current FROM tests WHERE id = ?", Integer.class, revisionB))
                .isEqualTo(1);

        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT status, revision_test_id, resolved_at, resolution_note, resolved_by FROM score_appeals WHERE id = ?",
                appealB);
        assertThat(row.get("status")).isEqualTo("CORRECTED");
        assertThat(((Number) row.get("revision_test_id")).longValue()).isEqualTo(revisionB);
        assertThat(row.get("resolved_at")).isNotNull();
        assertThat(row.get("resolution_note")).isEqualTo("同意受理，进入更正流程");
        assertThat(((Number) row.get("resolved_by")).longValue()).isEqualTo(teacher1Id);
        assertThat(auditCount("SCORE_APPEAL_CORRECTED", appealB)).isEqualTo(1);
        assertThat(notificationCount(studentBId, "SCORE_APPEAL_CORRECTED",
                "/student/history?tab=appeals")).isEqualTo(1);
    }

    // ==================== AC-15 ====================

    @Test
    @Order(12)
    @DisplayName("AC-15 教师独立创建修订发布时：旧成绩上 PENDING 申诉同样自动 CORRECTED 并通知")
    void ac15_independentRevisionCorrectsPendingAppeal() throws Exception {
        testC = insertPublishedTest(studentCId);
        appealC = submitAppeal(studentC, testC, "学生丙对成绩有疑问，申请复核等待教师处理");
        assertThat(appealStatus(appealC)).isEqualTo("PENDING");

        MvcResult manualRevision = doPost(teacher1, "/api/v1/tests/" + testC + "/revisions",
                map("reason", "教师独立发现录入错误并创建更正修订"));
        assertThat(manualRevision.getResponse().getStatus()).isEqualTo(200);
        revisionC = body(manualRevision).path("id").asLong();
        prepareRevisionForPublish(revisionC, "90.0", "优秀", teacher1Id);
        MvcResult published = doPost(teacher1, "/api/v1/tests/" + revisionC + "/publish", map());
        assertThat(published.getResponse().getStatus()).isEqualTo(200);

        Map<String, Object> row = jdbcTemplate.queryForMap(
                "SELECT status, revision_test_id, resolved_at, resolution_note, resolved_by FROM score_appeals WHERE id = ?",
                appealC);
        assertThat(row.get("status")).isEqualTo("CORRECTED");
        assertThat(((Number) row.get("revision_test_id")).longValue()).isEqualTo(revisionC);
        assertThat(row.get("resolved_at")).isNotNull();
        assertThat(row.get("resolution_note")).isEqualTo("更正成绩已发布");
        assertThat(row.get("resolved_by")).isNull();
        assertThat(auditCount("SCORE_APPEAL_CORRECTED", appealC)).isEqualTo(1);
        assertThat(notificationCount(studentCId, "SCORE_APPEAL_CORRECTED",
                "/student/history?tab=appeals")).isEqualTo(1);
    }

    // ==================== AC-16 ====================

    @Test
    @Order(13)
    @DisplayName("AC-16 未登录 401、角色越权 403、未授权教师 403、CSRF 缺失拦截")
    void ac16_authRoleAndCsrf() throws Exception {
        assertThat(mockMvc.perform(get("/api/v1/me/score-publicity")).andReturn().getResponse().getStatus())
                .isEqualTo(401);
        assertThat(mockMvc.perform(get("/api/v1/batches/" + BATCH_ID + "/score-appeals")).andReturn()
                .getResponse().getStatus()).isEqualTo(401);

        assertThat(doGet(studentA, "/api/v1/batches/" + BATCH_ID + "/score-appeals").getResponse().getStatus())
                .isEqualTo(403);
        assertThat(doPost(studentA, "/api/v1/score-appeals/" + appealExtra1 + "/reject",
                map("note", "学生越权处理")).getResponse().getStatus()).isEqualTo(403);
        assertThat(doPost(studentA, "/api/v1/score-appeals/" + appealExtra1 + "/accept",
                map("note", "学生越权处理")).getResponse().getStatus()).isEqualTo(403);

        assertThat(doGet(teacher2, "/api/v1/batches/" + BATCH_ID + "/score-appeals").getResponse().getStatus())
                .isEqualTo(403);
        assertThat(doPost(teacher2, "/api/v1/score-appeals/" + appealExtra1 + "/reject",
                map("note", "未授权教师处理")).getResponse().getStatus()).isEqualTo(403);
        assertThat(doPost(teacher2, "/api/v1/score-appeals/" + appealExtra1 + "/accept",
                map("note", "未授权教师处理")).getResponse().getStatus()).isEqualTo(403);

        // 缺少 CSRF 头：现有安全链应直接拦截（不进入业务）
        MvcResult noCsrf = mockMvc.perform(post("/api/v1/me/tests/" + testA + "/confirmation")
                .session(studentA.session)).andReturn();
        assertThat(noCsrf.getResponse().getStatus()).isEqualTo(403);
    }

    // ==================== helpers ====================

    private Session login(String login, String password) throws Exception {
        MockHttpSession session = new MockHttpSession();
        String token = fetchCsrf(session);
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session)
                .header(CSRF_HEADER, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(map("login", login, "password", password)))).andReturn();
        assertThat(result.getResponse().getStatus()).as("login %s", login).isEqualTo(200);
        MockHttpSession established = (MockHttpSession) result.getRequest().getSession(false);
        return new Session(established, fetchCsrf(established));
    }

    private String fetchCsrf(MockHttpSession session) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/v1/auth/csrf").session(session))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isOk())
                .andReturn();
        return body(result).get("token").asText();
    }

    private MvcResult doGet(Session session, String path) throws Exception {
        return mockMvc.perform(get(path).session(session.session)).andReturn();
    }

    private MvcResult doPost(Session session, String path, Object payload) throws Exception {
        MockHttpServletRequestBuilder builder = post(path).session(session.session).header(CSRF_HEADER, session.csrf);
        if (payload != null) {
            builder.contentType(MediaType.APPLICATION_JSON).content(json(payload));
        }
        return mockMvc.perform(builder).andReturn();
    }

    private MvcResult doPut(Session session, String path, Object payload) throws Exception {
        return mockMvc.perform(put(path).session(session.session).header(CSRF_HEADER, session.csrf)
                .contentType(MediaType.APPLICATION_JSON).content(json(payload))).andReturn();
    }

    private MvcResult doDelete(Session session, String path) throws Exception {
        return mockMvc.perform(delete(path).session(session.session).header(CSRF_HEADER, session.csrf)).andReturn();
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

    private long userId(String login) {
        return jdbcTemplate.queryForObject("SELECT id FROM users WHERE login = ?", Long.class, login);
    }

    private void createTempStudent(String login, String displayName) {
        User user = new User();
        user.setLogin(login);
        user.setPasswordHash(passwordEncoder.encode(PASSWORD));
        user.setDisplayName(displayName);
        user.setSex("MALE");
        user.setGrade("UG1");
        user.setRole("STUDENT");
        user.setEnabled(true);
        userMapper.insert(user);
    }

    private long insertPublishedTest(long studentId) {
        jdbcTemplate.update("""
                INSERT INTO tests(batch_id, student_id, revision, group_code, rule_set_id, status, attempt_type,
                                  total, grade, is_current, lock_version, published_by, published_at)
                VALUES (?, ?, 1, 'DEMO', 1, 'PUBLISHED', 'REGULAR', 86.0, '良好', 1, 0, 2, NOW(3))
                """, BATCH_ID, studentId);
        return jdbcTemplate.queryForObject(
                "SELECT id FROM tests WHERE batch_id = ? AND student_id = ? ORDER BY id DESC LIMIT 1",
                Long.class, BATCH_ID, studentId);
    }

    private long submitAppeal(Session session, long testId, String reason) throws Exception {
        MvcResult result = doPost(session, "/api/v1/me/tests/" + testId + "/appeals", map("reason", reason));
        assertThat(result.getResponse().getStatus()).as("submit appeal test %s", testId).isEqualTo(200);
        return body(result).path("id").asLong();
    }

    private JsonNode onlyPublicityRow(Session session, long testId) throws Exception {
        MvcResult result = doGet(session, "/api/v1/me/score-publicity");
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        for (JsonNode row : body(result)) {
            if (row.path("testId").asLong() == testId) {
                return row;
            }
        }
        throw new AssertionError("score-publicity 未返回 testId=" + testId);
    }

    private int countConfirmations(long testId, long studentId) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM score_confirmations WHERE test_id = ? AND student_id = ?",
                Integer.class, testId, studentId);
        return n == null ? 0 : n;
    }

    private int countAppeals(long testId, long studentId) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM score_appeals WHERE test_id = ? AND student_id = ?",
                Integer.class, testId, studentId);
        return n == null ? 0 : n;
    }

    private int countRevisions(long baseTestId, long studentId) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM tests WHERE base_test_id = ? AND student_id = ? AND revision > 1",
                Integer.class, baseTestId, studentId);
        return n == null ? 0 : n;
    }

    private int auditCount(String action, long targetId) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = ? AND target_id = ?",
                Integer.class, action, targetId);
        return n == null ? 0 : n;
    }

    private int countAuditAction(String action) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_logs WHERE action = ?", Integer.class, action);
        return n == null ? 0 : n;
    }

    private int notificationCount(long userId, String type, String link) {
        Integer n = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND type = ? AND link = ?",
                Integer.class, userId, type, link);
        return n == null ? 0 : n;
    }

    private String appealStatus(long appealId) {
        return jdbcTemplate.queryForObject("SELECT status FROM score_appeals WHERE id = ?", String.class, appealId);
    }

    /**
     * 测试夹具：将新建 DRAFT 修订置为已复核并可发布，写入已复核报告；
     * 随后由测试通过真实 publish 接口发布，以验证 EXAM-03 自动办结逻辑。
     */
    private void prepareRevisionForPublish(long revisionId, String total, String grade, long reviewerId) {
        jdbcTemplate.update("""
                UPDATE tests SET status = 'REVIEWED', total = ?, bonus_points = 0, grade = ?,
                    reviewed_by = ?, reviewed_at = NOW(3), lock_version = lock_version + 1
                WHERE id = ?
                """, new java.math.BigDecimal(total), grade, reviewerId, revisionId);
        jdbcTemplate.update("""
                INSERT INTO reports(test_id, model_name, prompt_version, status, fallback_reason,
                                    reviewed_by, reviewed_at, created_by)
                VALUES (?, 'template-v1', 'v1', 'FALLBACK', 'EXTERNAL_DISABLED', ?, NOW(3), ?)
                """, revisionId, reviewerId, reviewerId);
    }
}
