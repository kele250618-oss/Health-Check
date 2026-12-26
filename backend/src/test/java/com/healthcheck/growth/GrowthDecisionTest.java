package com.healthcheck.growth;

import com.healthcheck.growth.service.GrowthDecisionPolicy;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P3 / A5 决策函数单测：不适/中止 → 暂停；跳过保留上限；RPE 超上限 → 较轻替代或人工；其余维持，不自动加量。
 */
class GrowthDecisionTest {

    @Test
    @DisplayName("不适反馈优先于一切：即使 RPE 很低也直接暂停")
    void discomfortAlwaysPausesFirst() {
        GrowthDecisionPolicy.Decision d = GrowthDecisionPolicy.decide("DONE", true, 1, 5, true);
        assertThat(d.code()).isEqualTo("PAUSE_DISCOMFORT");
        assertThat(d.pause()).isTrue();
        assertThat(d.ease()).isFalse();
        assertThat(d.manualReview()).isFalse();
        assertThat(d.message()).contains("不会自动恢复");
    }

    @Test
    @DisplayName("主动中止（ABORTED）即使未勾选不适也暂停")
    void abortedPauses() {
        GrowthDecisionPolicy.Decision d = GrowthDecisionPolicy.decide("ABORTED", false, 4, 5, true);
        assertThat(d.code()).isEqualTo("PAUSE_ABORTED");
        assertThat(d.pause()).isTrue();
    }

    @Test
    @DisplayName("跳过：保留原上限、可改期，不触发暂停或加量")
    void skippedKeepsPlan() {
        GrowthDecisionPolicy.Decision d = GrowthDecisionPolicy.decide("SKIPPED", false, null, 5, true);
        assertThat(d.code()).isEqualTo("KEEP_ON_SKIP");
        assertThat(d.pause()).isFalse();
        assertThat(d.ease()).isFalse();
        assertThat(d.manualReview()).isFalse();
        assertThat(d.message()).contains("可改期");
    }

    @Test
    @DisplayName("A5：模板上限 5、反馈 15 分钟 RPE 7 —— 有已审核较轻替代时提供确认，不静默替换")
    void highRpeWithLighterAlternativeOffersEase() {
        GrowthDecisionPolicy.Decision d = GrowthDecisionPolicy.decide("DONE", false, 7, 5, true);
        assertThat(d.code()).isEqualTo("EASE_WITH_ALTERNATIVE");
        assertThat(d.ease()).isTrue();
        assertThat(d.pause()).isFalse();
        assertThat(d.message()).contains("RPE 7").contains("模板上限（5）").contains("较轻替代或休息");
    }

    @Test
    @DisplayName("RPE 超上限且无较轻替代：转人工调整")
    void highRpeWithoutAlternativeRequestsManualReview() {
        GrowthDecisionPolicy.Decision d = GrowthDecisionPolicy.decide("PARTIAL", false, 6, 5, false);
        assertThat(d.code()).isEqualTo("REQUEST_MANUAL");
        assertThat(d.manualReview()).isTrue();
        assertThat(d.ease()).isFalse();
    }

    @Test
    @DisplayName("RPE 在模板上限内：维持原安排，不自动增加强度")
    void withinRangeMaintains() {
        GrowthDecisionPolicy.Decision d = GrowthDecisionPolicy.decide("DONE", false, 5, 5, true);
        assertThat(d.code()).isEqualTo("MAINTAIN");
        assertThat(d.pause() || d.ease() || d.manualReview()).isFalse();
        assertThat(d.message()).contains("不会自动增加训练强度");
    }
}