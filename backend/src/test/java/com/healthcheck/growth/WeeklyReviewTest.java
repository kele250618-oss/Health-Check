package com.healthcheck.growth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.config.AppProperties;
import com.healthcheck.growth.domain.PlanSession;
import com.healthcheck.growth.domain.SessionLog;
import com.healthcheck.growth.dto.PlanDtos;
import com.healthcheck.growth.dto.ReviewDtos;
import com.healthcheck.growth.service.GrowthReviewGenerator;
import com.healthcheck.growth.service.WeeklyReviewBuilder;
import com.healthcheck.report.ModelCallException;
import com.healthcheck.report.ReportModelClient;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P5 / A8 / A9：周报统计口径与模型输出严格校验回退。
 */
class WeeklyReviewTest {

    private static final LocalDate WEEK_START = LocalDate.of(2026, 12, 14); // 周一
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 20);      // 周日

    private PlanSession session(long id, int day, String templateCode, int intensityHigh) {
        PlanSession s = new PlanSession();
        s.setId(id);
        s.setWeekDay(day);
        s.setSessionDate(WEEK_START.plusDays(day - 1L));
        s.setSlot("EVENING");
        s.setTemplateCode(templateCode);
        s.setStatus("SCHEDULED");
        s.setDurationMinutes(15);
        s.setIntensityLow(4);
        s.setIntensityHigh(intensityHigh);
        return s;
    }

    private SessionLog log(long id, long sessionId, String outcome, Integer minutes, Integer rpe, boolean discomfort) {
        SessionLog l = new SessionLog();
        l.setId(id);
        l.setSessionId(sessionId);
        l.setOutcome(outcome);
        l.setActualMinutes(minutes);
        l.setRpe(rpe);
        l.setDiscomfort(discomfort);
        l.setVersion(0);
        return l;
    }

    private WeeklyReviewBuilder.BuiltReview build(List<PlanSession> sessions, List<SessionLog> logs) {
        Map<Long, SessionLog> map = new LinkedHashMap<>();
        logs.forEach(l -> map.put(l.getSessionId(), l));
        return WeeklyReviewBuilder.build(new WeeklyReviewBuilder.BuilderInput(WEEK_START, TODAY, "ACTIVE", "50 米跑",
                sessions, map, List.of(), false, false, null));
    }

    // ------------------------------------------------------------ A8 统计口径

    @Test
    @DisplayName("A8：两次到期课次一完成一部分完成 → 完成率 50%，部分完成单列")
    void twoDueOneDoneOnePartialYieldsFiftyPercent() {
        WeeklyReviewBuilder.BuiltReview built = build(
                List.of(session(1, 2, "SPRINT_STARTS", 6), session(2, 4, "SPRINT_ARM", 5)),
                List.of(log(11, 1, "DONE", 15, 5, false), log(12, 2, "PARTIAL", 12, 6, false)));
        ReviewDtos.WeekStatsView stats = built.stats();
        assertThat(stats.dueSessions()).isEqualTo(2);
        assertThat(stats.doneSessions()).isEqualTo(1);
        assertThat(stats.partialSessions()).isEqualTo(1);
        assertThat(stats.completionRate()).isEqualTo(0.5);
        assertThat(stats.completionRateText()).isEqualTo("50%");
        assertThat(stats.hasDueTasks()).isTrue();
        // A5：自报负荷 Σ(分钟×RPE) = 15×5 + 12×6 = 147，且完整
        assertThat(stats.selfReportedLoad()).isEqualTo(147);
        assertThat(stats.loadComplete()).isTrue();
        assertThat(stats.actualMinutes()).isEqualTo(27);
    }

    @Test
    @DisplayName("A8：零到期任务显示“暂无到期任务”，不显示 0%，完成率为 null")
    void zeroDueShowsNoDueTasksInsteadOfZeroPercent() {
        WeeklyReviewBuilder.BuiltReview built = build(List.of(), List.of());
        ReviewDtos.WeekStatsView stats = built.stats();
        assertThat(stats.dueSessions()).isZero();
        assertThat(stats.completionRate()).isNull();
        assertThat(stats.completionRateText()).isEqualTo("暂无到期任务");
        assertThat(stats.hasDueTasks()).isFalse();
        assertThat(stats.selfReportedLoad()).isNull();
        assertThat(built.cards()).allSatisfy(c -> assertThat(c.body()).doesNotContain("0%"));
        assertThat(built.cards().get(0).body()).contains("暂无到期任务");
        assertThat(built.modelNeeded()).isFalse();
    }

    @Test
    @DisplayName("未到期（未来日期）的课次不计入分母；取消课次不计入到期")
    void futureAndCancelledSessionsAreNotDue() {
        PlanSession cancelled = session(3, 3, "SPRINT_STARTS", 6);
        cancelled.setStatus("CANCELLED");
        Map<Long, SessionLog> logs = new LinkedHashMap<>();
        logs.put(1L, log(11, 1, "DONE", 15, 4, false));
        WeeklyReviewBuilder.BuiltReview built = WeeklyReviewBuilder.build(new WeeklyReviewBuilder.BuilderInput(
                LocalDate.of(2026, 12, 21), LocalDate.of(2026, 12, 22), "ACTIVE", "50 米跑",
                List.of(daySession(1, 21), daySession(2, 22), cancelled, daySession(4, 23)), logs, List.of(), false, false, null));
        ReviewDtos.WeekStatsView stats = built.stats();
        assertThat(stats.dueSessions()).isEqualTo(2); // 周一已完成 + 周二已到期（无打卡）；周三取消、周三未来均不计
        assertThat(stats.doneSessions()).isEqualTo(1);
        assertThat(stats.completionRate()).isEqualTo(0.5);
    }

    private PlanSession daySession(int id, int dayOfDec) {
        PlanSession s = new PlanSession();
        s.setId((long) id);
        s.setWeekDay(((dayOfDec - 1) % 7) + 1);
        s.setSessionDate(LocalDate.of(2026, 12, dayOfDec));
        s.setSlot("EVENING");
        s.setTemplateCode("SPRINT_STARTS");
        s.setStatus("SCHEDULED");
        s.setDurationMinutes(15);
        s.setIntensityLow(4);
        s.setIntensityHigh(6);
        return s;
    }

    // ------------------------------------------------------------ A9 生成与回退

    private AppProperties props(boolean externalEnabled) {
        AppProperties p = new AppProperties();
        p.getModel().setExternalEnabled(externalEnabled);
        p.getModel().setName("stub-model");
        p.getGrowth().setReviewPromptVersion("growth-review-v1");
        return p;
    }

    private WeeklyReviewBuilder.BuiltReview multiCandidate() {
        // 到期 2 次，完成 1 次 → 50% → 模板 1 个候选、建议 2 个候选 → 需要调用模型
        WeeklyReviewBuilder.BuiltReview built = build(
                List.of(session(1, 2, "SPRINT_STARTS", 6), session(2, 4, "SPRINT_ARM", 5)),
                List.of(log(11, 1, "DONE", 15, 5, false)));
        assertThat(built.modelNeeded()).isTrue();
        return built;
    }

    private GrowthReviewGenerator generator(AppProperties props, ReportModelClient client) {
        return new GrowthReviewGenerator(client, props, new ObjectMapper());
    }

    @Test
    @DisplayName("A9：候选唯一时不调用模型，直接规则渲染")
    void singleChoiceRendersByRuleWithoutModel() {
        WeeklyReviewBuilder.BuiltReview built = build(
                List.of(session(1, 2, "SPRINT_STARTS", 6)),
                List.of(log(11, 1, "DONE", 15, 5, false)));
        assertThat(built.modelNeeded()).isFalse();
        ReportModelClient forbidden = (sys, payload) -> {
            throw new AssertionError("候选唯一时不应调用模型");
        };
        GrowthReviewGenerator.GenerationResult result = generator(props(true), forbidden).generate(built);
        assertThat(result.modelSource()).isEqualTo("TEMPLATE");
        assertThat(result.templateId()).isEqualTo("TPL_FULL");
        assertThat(result.fallbackReason()).isNull();
        assertThat(result.conclusionText()).contains("无需加量");
    }

    @Test
    @DisplayName("A9：模型在候选内选择合法模板/建议/事实 → 采用模型结果")
    void validModelSelectionIsAccepted() {
        AtomicReference<String> seenSystem = new AtomicReference<>();
        AtomicReference<String> seenPayload = new AtomicReference<>();
        ReportModelClient client = (sys, payload) -> {
            seenSystem.set(sys);
            seenPayload.set(payload);
            return "{\"templateId\":\"TPL_MOST\",\"tipId\":\"TIP_SCHEDULE\",\"facts\":[\"F_DUE\",\"F_DONE\",\"F_RATE\"]}";
        };
        GrowthReviewGenerator.GenerationResult result = generator(props(true), client).generate(multiCandidate());
        assertThat(result.modelSource()).isEqualTo("MODEL");
        assertThat(result.modelName()).isEqualTo("stub-model");
        assertThat(result.fallbackReason()).isNull();
        assertThat(result.templateId()).isEqualTo("TPL_MOST");
        assertThat(result.tipId()).isEqualTo("TIP_SCHEDULE");
        assertThat(result.citedFacts()).containsExactly("F_DUE", "F_DONE", "F_RATE");
        assertThat(result.promptVersion()).isEqualTo("growth-review-v1");
        // 运行时提示词含版本号；payload 只含事实编号与候选，不含姓名、学号等身份信息
        assertThat(seenSystem.get()).contains("growth-review-v1").contains("只能包含 templateId、tipId、facts");
        assertThat(seenPayload.get()).contains("allowedChoices").doesNotContain("学生甲").doesNotContain("student_a");
    }

    @Test
    @DisplayName("A9：超时 → 回退规则首选候选并记录 TIMEOUT")
    void timeoutFallsBack() {
        ReportModelClient client = (sys, payload) -> {
            throw new ModelCallException("TIMEOUT", "read timed out");
        };
        GrowthReviewGenerator.GenerationResult result = generator(props(true), client).generate(multiCandidate());
        assertThat(result.modelSource()).isEqualTo("FALLBACK");
        assertThat(result.fallbackReason()).isEqualTo("TIMEOUT");
        assertThat(result.templateId()).isEqualTo("TPL_MOST");
        assertThat(result.tipId()).isEqualTo("TIP_SCHEDULE");
    }

    @Test
    @DisplayName("A9：未知事实编号 → 回退并记录 UNKNOWN_FACT")
    void unknownFactFallsBack() {
        ReportModelClient client = (sys, payload) -> "{\"templateId\":\"TPL_MOST\",\"tipId\":\"TIP_SCHEDULE\",\"facts\":[\"F_FAKE\"]}";
        GrowthReviewGenerator.GenerationResult result = generator(props(true), client).generate(multiCandidate());
        assertThat(result.modelSource()).isEqualTo("FALLBACK");
        assertThat(result.fallbackReason()).isEqualTo("UNKNOWN_FACT");
    }

    @Test
    @DisplayName("A9：额外字段 → 回退并记录 EXTRA_FIELD")
    void extraFieldFallsBack() {
        ReportModelClient client = (sys, payload) ->
                "{\"templateId\":\"TPL_MOST\",\"tipId\":\"TIP_SCHEDULE\",\"facts\":[\"F_DUE\"],\"note\":\"额外字段\"}";
        GrowthReviewGenerator.GenerationResult result = generator(props(true), client).generate(multiCandidate());
        assertThat(result.modelSource()).isEqualTo("FALLBACK");
        assertThat(result.fallbackReason()).isEqualTo("EXTRA_FIELD");
    }

    @Test
    @DisplayName("A9：模型要求提高强度/加量 → 回退并记录 UNSAFE_SUGGESTION")
    void intensityIncreaseSuggestionFallsBack() {
        ReportModelClient client = (sys, payload) ->
                "{\"templateId\":\"TPL_MOST\",\"tipId\":\"TIP_SCHEDULE\",\"facts\":[\"F_DUE\"],\"summary\":\"下周请提高强度并加练\"}";
        GrowthReviewGenerator.GenerationResult result = generator(props(true), client).generate(multiCandidate());
        assertThat(result.modelSource()).isEqualTo("FALLBACK");
        assertThat(result.fallbackReason()).isEqualTo("UNSAFE_SUGGESTION");
        assertThat(result.conclusionText()).doesNotContain("提高强度").doesNotContain("加练");
    }

    @Test
    @DisplayName("A9：模型选择候选之外的模板/建议 → 回退")
    void outOfCandidateSelectionFallsBack() {
        ReportModelClient client1 = (sys, payload) -> "{\"templateId\":\"TPL_NONE\",\"tipId\":\"TIP_SCHEDULE\",\"facts\":[\"F_DUE\"]}";
        GrowthReviewGenerator.GenerationResult r1 = generator(props(true), client1).generate(multiCandidate());
        assertThat(r1.modelSource()).isEqualTo("FALLBACK");
        assertThat(r1.fallbackReason()).isEqualTo("UNKNOWN_TEMPLATE");

        ReportModelClient client2 = (sys, payload) -> "{\"templateId\":\"TPL_MOST\",\"tipId\":\"TIP_REST\",\"facts\":[\"F_DUE\"]}";
        GrowthReviewGenerator.GenerationResult r2 = generator(props(true), client2).generate(multiCandidate());
        assertThat(r2.modelSource()).isEqualTo("FALLBACK");
        assertThat(r2.fallbackReason()).isEqualTo("UNKNOWN_TIP");
    }

    @Test
    @DisplayName("A9：外部模型默认关闭 → 直接回退 EXTERNAL_DISABLED，不发起调用")
    void externalDisabledFallsBack() {
        ReportModelClient forbidden = (sys, payload) -> {
            throw new AssertionError("外部模型关闭时不应发起调用");
        };
        GrowthReviewGenerator.GenerationResult result = generator(props(false), forbidden).generate(multiCandidate());
        assertThat(result.modelSource()).isEqualTo("FALLBACK");
        assertThat(result.fallbackReason()).isEqualTo("EXTERNAL_DISABLED");
    }

    @Test
    @DisplayName("A9：存在身体不适时建议候选仅限休息/联系教师，模型选择其他建议被拒绝")
    void discomfortRestrictsTipCandidates() {
        WeeklyReviewBuilder.BuiltReview built = build(
                List.of(session(1, 2, "SPRINT_STARTS", 6), session(2, 4, "SPRINT_ARM", 5)),
                List.of(log(11, 1, "DONE", 15, 7, true)));
        assertThat(built.facts()).containsKey("F_DISCOMFORT");
        assertThat(built.tipChoices()).extracting(WeeklyReviewBuilder.Choice::id).containsExactly("TIP_REST", "TIP_TALK");
        ReportModelClient bad = (sys, payload) -> "{\"templateId\":\"TPL_MOST\",\"tipId\":\"TIP_SCHEDULE\",\"facts\":[\"F_DUE\"]}";
        GrowthReviewGenerator.GenerationResult rejected = generator(props(true), bad).generate(built);
        assertThat(rejected.modelSource()).isEqualTo("FALLBACK");
        ReportModelClient good = (sys, payload) -> "{\"templateId\":\"TPL_MOST\",\"tipId\":\"TIP_REST\",\"facts\":[\"F_DUE\",\"F_DISCOMFORT\"]}";
        GrowthReviewGenerator.GenerationResult accepted = generator(props(true), good).generate(built);
        assertThat(accepted.modelSource()).isEqualTo("MODEL");
        assertThat(accepted.tipId()).isEqualTo("TIP_REST");
    }

    @Test
    @DisplayName("周报事实卡与事实字典可追溯来源训练指南的编号、运动类型、强度区间与安全提示")
    void prescriptionSourceCardTracesApprovedGuidance() {
        PlanDtos.PrescriptionSourceView source = new PlanDtos.PrescriptionSourceView(
                301L, 101L, 2, "LOW", "王老师", java.time.LocalDateTime.of(2026, 12, 29, 10, 0),
                3, 4, 6, 20, 45, List.of("run50"),
                new PlanDtos.PrescriptionTypeView(List.of("慢跑"), List.of("自重深蹲"), List.of("拉伸")),
                List.of("出现胸痛立即停止"),
                "有氧：慢跑；力量：自重深蹲；柔韧：拉伸", "RPE 4–6（中等强度）", "出现胸痛立即停止",
                "运动类型：有氧：慢跑；力量：自重深蹲；柔韧：拉伸；强度区间：RPE 4–6（中等强度）");
        WeeklyReviewBuilder.BuiltReview built = WeeklyReviewBuilder.build(new WeeklyReviewBuilder.BuilderInput(
                WEEK_START, TODAY, "ACTIVE", "50 米跑", List.of(session(1, 2, "SPRINT_STARTS", 6)),
                Map.of(), List.of(), false, false, null, source));
        ReviewDtos.CardView card = built.cards().stream()
                .filter(c -> c.code().equals("CARD_PRESCRIPTION_SOURCE")).findFirst().orElseThrow();
        assertThat(card.title()).isEqualTo("训练指南来源");
        assertThat(card.body()).contains("#301", "王老师", "RPE 4–6", "出现胸痛立即停止");
        assertThat(built.facts().get("F_PRESCRIPTION_SOURCE")).contains("#301", "自重深蹲");
    }
}