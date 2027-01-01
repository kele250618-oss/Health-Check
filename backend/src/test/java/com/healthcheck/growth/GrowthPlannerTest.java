package com.healthcheck.growth;

import com.healthcheck.growth.service.PlanPlanner;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P2 / A4 规划器单测：只使用周二/周四、20 分钟上限、无器材；无可用时段与器材/时长排除均返回明确冲突。
 */
class GrowthPlannerTest {

    private static final LocalDate WEEK_START = LocalDate.of(2026, 12, 21);

    private PlanPlanner.PlannerTemplate tpl(long id, String code, String item, String venue, Set<String> equipment,
                                            int minutes, int recoveryHours) {
        return new PlanPlanner.PlannerTemplate(id, code, 1, code, "速度", item, venue, equipment, "BEGINNER",
                minutes, 4, 6, recoveryHours, List.of(), "说明", "热身", "放松", "停止提示", "TEST");
    }

    private List<PlanPlanner.PlannerTemplate> run50Templates() {
        return List.of(
                tpl(1, "SPRINT_STARTS", "run50", "TRACK", Set.of("NONE"), 15, 24),
                tpl(2, "SPRINT_ARM", "run50", "ANY", Set.of("NONE"), 10, 12),
                tpl(3, "SPRINT_CONE", "run50", "TRACK", Set.of("CONE"), 18, 24),
                tpl(4, "SPRINT_TREADMILL", "run50", "GYM", Set.of("TREADMILL"), 25, 24),
                tpl(5, "SPRINT_LONG", "run50", "TRACK", Set.of("NONE"), 40, 24),
                tpl(6, "JUMP_SQUAT", "jump", "ANY", Set.of("NONE"), 15, 24));
    }

    @Test
    @DisplayName("A4：仅周二周四、20 分钟、无器材 —— 排除需器材/超时模板，给出 2 个时段安排")
    void onlyTuesdayAndThursdayWithinTwentyMinutesWithoutEquipment() {
        PlanPlanner.PlannerRequest request = new PlanPlanner.PlannerRequest("run50", "50 米跑", WEEK_START,
                List.of(new PlanPlanner.Slot(2, "EVENING"), new PlanPlanner.Slot(4, "EVENING")),
                20, Set.of(), "TRACK", 2);
        PlanPlanner.PlanResult result = PlanPlanner.plan(request, run50Templates());

        assertThat(result.feasible()).isTrue();
        assertThat(result.conflictMessage()).isNull();
        assertThat(result.sessions()).hasSize(2);
        assertThat(result.sessions()).allSatisfy(s -> {
            assertThat(s.template().durationMinutes()).isLessThanOrEqualTo(20);
            assertThat(s.template().equipment()).containsOnly("NONE");
            assertThat(s.slot().day()).isIn(2, 4);
            assertThat(s.slot().slot()).isEqualTo("EVENING");
        });
        // 稳定排序：优先编号小的模板，且同一周不重复使用同一模板
        assertThat(result.sessions().get(0).template().code()).isEqualTo("SPRINT_STARTS");
        assertThat(result.sessions().get(1).template().code()).isEqualTo("SPRINT_ARM");
        assertThat(result.sessions().get(0).date()).isEqualTo(LocalDate.of(2026, 12, 22));
        assertThat(result.sessions().get(1).date()).isEqualTo(LocalDate.of(2026, 12, 24));
        // 排除的模板绝不出现：需器材、超时、非目标项目
        assertThat(result.sessions()).extracting(s -> s.template().code())
                .doesNotContain("SPRINT_CONE", "SPRINT_TREADMILL", "SPRINT_LONG", "JUMP_SQUAT");
        // 相同输入得到相同结果（确定性）
        PlanPlanner.PlanResult again = PlanPlanner.plan(request, run50Templates());
        assertThat(again.sessions()).extracting(s -> s.template().code())
                .containsExactlyElementsOf(result.sessions().stream().map(s -> s.template().code()).toList());
    }

    @Test
    @DisplayName("A4：时长上限 8 分钟或场地/器材不满足时无可用模板并返回冲突原因")
    void recoversWhenOnlyEquipmentOrLongTemplatesExist() {
        PlanPlanner.PlannerRequest tooShort = new PlanPlanner.PlannerRequest("run50", "50 米跑", WEEK_START,
                List.of(new PlanPlanner.Slot(2, "EVENING")), 8, Set.of(), "TRACK", 1);
        PlanPlanner.PlanResult shortResult = PlanPlanner.plan(tooShort, run50Templates());
        assertThat(shortResult.feasible()).isFalse();
        assertThat(shortResult.conflictMessage()).contains("没有可用训练模板");
        assertThat(shortResult.unfilled()).allMatch(u -> "NO_MATCHING_TEMPLATE".equals(u.reasonCode()));

        PlanPlanner.PlannerRequest fieldOnly = new PlanPlanner.PlannerRequest("run50", "50 米跑", WEEK_START,
                List.of(new PlanPlanner.Slot(2, "EVENING")), 20, Set.of(), "FIELD", 1);
        PlanPlanner.PlanResult fieldResult = PlanPlanner.plan(fieldOnly, run50Templates());
        assertThat(fieldResult.sessions()).extracting(s -> s.template().code()).containsExactly("SPRINT_ARM");
    }

    @Test
    @DisplayName("A4：没有任何可用时段时返回冲突且不产生安排")
    void noAvailabilityReturnsConflict() {
        PlanPlanner.PlannerRequest empty = new PlanPlanner.PlannerRequest("run50", "50 米跑", WEEK_START,
                List.of(), 20, Set.of(), "TRACK", 2);
        PlanPlanner.PlanResult result = PlanPlanner.plan(empty, run50Templates());
        assertThat(result.feasible()).isFalse();
        assertThat(result.sessions()).isEmpty();
        assertThat(result.conflictMessage()).contains("没有可用的训练时段");
    }

    @Test
    @DisplayName("A4：恢复间隔不足的时段不排课并给出原因，可用安排少于目标课次时给出冲突说明")
    void recoveryIntervalUnfilledAndShortfallConflict() {
        PlanPlanner.PlannerRequest request = new PlanPlanner.PlannerRequest("run50", "50 米跑", WEEK_START,
                List.of(new PlanPlanner.Slot(2, "EVENING"), new PlanPlanner.Slot(3, "MORNING")),
                20, Set.of(), "TRACK", 2);
        PlanPlanner.PlanResult result = PlanPlanner.plan(request, run50Templates());
        assertThat(result.feasible()).isTrue();
        assertThat(result.sessions()).hasSize(1);
        assertThat(result.unfilled()).anyMatch(u -> "RECOVERY_INTERVAL".equals(u.reasonCode()));
        assertThat(result.conflictMessage()).contains("可用时段不足");
        assertThat(result.notes()).anyMatch(n -> n.contains("仅能安排 1 次"));
    }

    @Test
    @DisplayName("精确日期时间区间：按所选年月日时分秒排课，保留秒级开始时间并派生半天时段")
    void exactDateTimeWindowsPreserveSeconds() {
        PlanPlanner.PlannerRequest request = new PlanPlanner.PlannerRequest("run50", "50 米跑", WEEK_START,
                List.of(), 20, Set.of(), "TRACK", 2,
                List.of(
                        new PlanPlanner.TimeWindow(
                                java.time.LocalDateTime.of(2026, 12, 22, 19, 0, 15),
                                java.time.LocalDateTime.of(2026, 12, 22, 19, 40, 15)),
                        new PlanPlanner.TimeWindow(
                                java.time.LocalDateTime.of(2026, 12, 24, 7, 30, 45),
                                java.time.LocalDateTime.of(2026, 12, 24, 8, 10, 45))));
        PlanPlanner.PlanResult result = PlanPlanner.plan(request, run50Templates());

        assertThat(result.feasible()).isTrue();
        assertThat(result.sessions()).hasSize(2);
        assertThat(result.sessions().get(0).start()).isEqualTo(java.time.LocalDateTime.of(2026, 12, 22, 19, 0, 15));
        assertThat(result.sessions().get(0).slot().slot()).isEqualTo("EVENING");
        assertThat(result.sessions().get(1).start()).isEqualTo(java.time.LocalDateTime.of(2026, 12, 24, 7, 30, 45));
        assertThat(result.sessions().get(1).slot().slot()).isEqualTo("MORNING");
    }

    @Test
    @DisplayName("精确日期时间区间：短于所有可用模板的区间不排课并返回 WINDOW_TOO_SHORT")
    void exactWindowTooShortIsUnfilled() {
        PlanPlanner.PlannerRequest request = new PlanPlanner.PlannerRequest("run50", "50 米跑", WEEK_START,
                List.of(), 20, Set.of(), "TRACK", 1,
                List.of(new PlanPlanner.TimeWindow(
                        java.time.LocalDateTime.of(2026, 12, 22, 19, 0, 0),
                        java.time.LocalDateTime.of(2026, 12, 22, 19, 8, 0))));
        PlanPlanner.PlanResult result = PlanPlanner.plan(request, run50Templates());

        assertThat(result.feasible()).isFalse();
        assertThat(result.sessions()).isEmpty();
        assertThat(result.unfilled()).anyMatch(u -> "WINDOW_TOO_SHORT".equals(u.reasonCode()));
    }
}