package com.healthcheck;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.dto.RuleLevelInfo;
import com.healthcheck.service.RuleLevelService;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RuleLevelServiceTest {

    private final RuleLevelService service = new RuleLevelService(new ObjectMapper());

    private RuleSet rule(String code, boolean demo, String formalConfig) {
        RuleSet rs = new RuleSet();
        rs.setCode(code);
        rs.setVersion(1);
        rs.setIsDemo(demo);
        rs.setFormalConfig(formalConfig);
        return rs;
    }

    @Test
    void demoRuleReturnsDemoGradeBandsForStudents() {
        RuleSet demo = rule("DEMO_2024", true,
                "{\"cap\":100,\"grades\":[{\"minTotal\":90,\"grade\":\"优秀\"},{\"minTotal\":80,\"grade\":\"良好\"},"
                        + "{\"minTotal\":60,\"grade\":\"及格\"},{\"minTotal\":0,\"grade\":\"不及格\"}],"
                        + "\"policyNotes\":[\"演示等级仅用于界面流程演示，不作为正式体测评定依据。\"]}");
        RuleLevelInfo info = service.describe(demo);
        assertThat(info.levelsEnabled()).isTrue();
        assertThat(info.maxTotal()).isEqualByComparingTo("100");
        assertThat(info.gradeBands()).extracting(RuleLevelInfo.GradeBand::name)
                .containsExactly("优秀", "良好", "及格", "不及格");
        assertThat(info.gradeBands()).extracting(RuleLevelInfo.GradeBand::minTotal)
                .containsExactly(new java.math.BigDecimal("90"), new java.math.BigDecimal("80"),
                        new java.math.BigDecimal("60"), new java.math.BigDecimal("0"));
        assertThat(info.policyNotes()).hasSize(1);
        assertThat(service.threshold(info, "优秀")).isEqualByComparingTo("90");
        assertThat(service.threshold(info, "良好")).isEqualByComparingTo("80");
        assertThat(service.threshold(info, "及格")).isEqualByComparingTo("60");
    }

    @Test
    void demoRuleHasNoLevelsForAnalyticsEvenWhenDemoBandsConfigured() {
        RuleSet demo = rule("DEMO_2024", true,
                "{\"cap\":100,\"grades\":[{\"minTotal\":90,\"grade\":\"优秀\"},{\"minTotal\":0,\"grade\":\"不及格\"}]}");
        RuleLevelInfo info = service.describeForAnalytics(demo);
        assertThat(info.levelsEnabled()).isFalse();
        assertThat(info.gradeBands()).isEmpty();
        assertThat(service.threshold(info, "优秀")).isNull();
    }

    @Test
    void gbRuleParsesCapGradesAndPolicyNotes() {
        RuleSet gb = rule("GB_2014", false,
                "{\"cap\":120,\"grades\":[{\"minTotal\":90,\"grade\":\"优秀\"},{\"minTotal\":80,\"grade\":\"良好\"},"
                        + "{\"minTotal\":60,\"grade\":\"及格\"},{\"minTotal\":0,\"grade\":\"不及格\"}],"
                        + "\"policyNotes\":[\"良好及以上方可参加评优评奖。\",\"不及格准予补测一次。\"]}");
        RuleLevelInfo info = service.describeForAnalytics(gb);
        assertThat(info.levelsEnabled()).isTrue();
        assertThat(info.maxTotal()).isEqualByComparingTo("120");
        assertThat(info.policyNotes()).containsExactly("良好及以上方可参加评优评奖。", "不及格准予补测一次。");
    }

    @Test
    void missingOrBlankFormalConfigReturnsDisabledLevels() {
        assertThat(service.describe(rule("DEMO_2024", true, null)).levelsEnabled()).isFalse();
        assertThat(service.describe(rule("CUSTOM", false, " ")).levelsEnabled()).isFalse();
        assertThat(service.describe(null).levelsEnabled()).isFalse();
    }
}