package com.healthcheck.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.Rule;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.service.scoring.Measurement;
import com.healthcheck.service.scoring.ScoringException;
import com.healthcheck.service.scoring.ScoringOutcome;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ScoringEngineTest {

    private ScoringEngine engine;
    private final AtomicLong ruleIdSeq = new AtomicLong(1);

    @BeforeEach
    void setUp() {
        engine = new ScoringEngine(new ObjectMapper());
    }

    // ---------- helpers ----------
    private Rule rule(String item, String unit, String lower, String upper, String points, String weight) {
        Rule rule = new Rule();
        rule.setId(ruleIdSeq.getAndIncrement());
        rule.setRuleSetId(1L);
        rule.setGroupCode("DEMO");
        rule.setItemCode(item);
        rule.setUnit(unit);
        rule.setRangeLower(new BigDecimal(lower));
        rule.setRangeUpper(upper == null ? null : new BigDecimal(upper));
        rule.setPoints(new BigDecimal(points));
        rule.setWeight(new BigDecimal(weight));
        return rule;
    }

    private RuleSet ruleSet(boolean demo, String formalConfig) {
        RuleSet set = new RuleSet();
        set.setId(1L);
        set.setCode(demo ? "DEMO_2024" : "FORMAL_TEST");
        set.setName(demo ? "演示规则" : "正式规则");
        set.setVersion(1);
        set.setStatus("ENABLED");
        set.setIsDemo(demo);
        set.setRoundingMode("SUM_HALF_UP_1");
        set.setFormalConfig(formalConfig);
        return set;
    }

    private List<Rule> demoRules() {
        return List.of(
                rule("run50", "s", "0", "8", "90", "0.4000"),
                rule("run50", "s", "8", "9", "80", "0.4000"),
                rule("run50", "s", "9", null, "70", "0.4000"),
                rule("jump", "cm", "0", "180", "70", "0.6000"),
                rule("jump", "cm", "180", "200", "80", "0.6000"),
                rule("jump", "cm", "200", null, "90", "0.6000"));
    }

    private List<Measurement> inputs(String run, String jump) {
        return List.of(new Measurement("run50", new BigDecimal(run), "s"),
                new Measurement("jump", new BigDecimal(jump), "cm"));
    }

    // ---------- T01 规则计算与边界 ----------
    @Test
    @DisplayName("T01 规则示例：8.0 秒 + 205 厘米 = 86.0 分，7.9 秒 + 205 厘米 = 90.0 分")
    void demoT01WeightedTotal() {
        List<Rule> rules = demoRules();
        ScoringOutcome first = engine.score(ruleSet(true, null), "DEMO", rules, inputs("8.0", "205"));
        assertThat(first.total()).isEqualByComparingTo("86.0");
        assertThat(first.rawTotal()).isEqualByComparingTo("86.0000");
        assertThat(first.bonusPoints()).isEqualByComparingTo("0");
        assertThat(first.grade()).isNull();
        assertThat(first.items()).hasSize(2);

        ScoringOutcome.ScoredItem run50 = first.items().stream().filter(i -> i.itemCode().equals("run50")).findFirst().orElseThrow();
        assertThat(run50.points()).isEqualByComparingTo("80");
        assertThat(run50.weight()).isEqualByComparingTo("0.4000");
        assertThat(run50.contribution()).isEqualByComparingTo("32.0000");
        assertThat(run50.value()).isEqualByComparingTo("8.00");
        assertThat(run50.ruleId()).isNotNull();
        // 8.0 恰好落在 [8.0, 9.0) 的左端点
        Rule hitRun = rules.stream().filter(r -> r.getId().equals(run50.ruleId())).findFirst().orElseThrow();
        assertThat(hitRun.getRangeLower()).isEqualByComparingTo("8.00");
        assertThat(hitRun.getRangeUpper()).isEqualByComparingTo("9.00");
        assertThat(hitRun.getPoints()).isEqualByComparingTo("80.00");

        ScoringOutcome.ScoredItem jump = first.items().stream().filter(i -> i.itemCode().equals("jump")).findFirst().orElseThrow();
        assertThat(jump.points()).isEqualByComparingTo("90");
        assertThat(jump.contribution()).isEqualByComparingTo("54.0000");
        Rule hitJump = rules.stream().filter(r -> r.getId().equals(jump.ruleId())).findFirst().orElseThrow();
        assertThat(hitJump.getRangeLower()).isEqualByComparingTo("200.00");
        assertThat(hitJump.getRangeUpper()).isNull();

        ScoringOutcome second = engine.score(ruleSet(true, null), "DEMO", rules, inputs("7.9", "205"));
        assertThat(second.total()).isEqualByComparingTo("90.0");
        ScoringOutcome.ScoredItem improvedRun = second.items().stream().filter(i -> i.itemCode().equals("run50")).findFirst().orElseThrow();
        assertThat(improvedRun.points()).isEqualByComparingTo("90");
        assertThat(improvedRun.contribution()).isEqualByComparingTo("36.0000");
        Rule hitImprovedRun = rules.stream().filter(r -> r.getId().equals(improvedRun.ruleId())).findFirst().orElseThrow();
        assertThat(hitImprovedRun.getRangeLower()).isEqualByComparingTo("0.00");
        assertThat(hitImprovedRun.getRangeUpper()).isEqualByComparingTo("8.00");
    }

    @Test
    @DisplayName("区间边界：左闭右开，阈值两侧落入相邻区间")
    void intervalBoundaries() {
        // 50 米跑：小于 8.0 秒 90 分；8.0≤x<9.0 为 80 分；≥9.0 为 70 分
        assertThat(runPoints("0.01")).isEqualByComparingTo("90");
        assertThat(runPoints("7.99")).isEqualByComparingTo("90");
        assertThat(runPoints("8.00")).isEqualByComparingTo("80");
        assertThat(runPoints("8.99")).isEqualByComparingTo("80");
        assertThat(runPoints("9.00")).isEqualByComparingTo("70");
        assertThat(runPoints("20.00")).isEqualByComparingTo("70");
        // 立定跳远：<180 为 70；180≤x<200 为 80；≥200 为 90
        assertThat(jumpPoints("0.01")).isEqualByComparingTo("70");
        assertThat(jumpPoints("179.99")).isEqualByComparingTo("70");
        assertThat(jumpPoints("180.00")).isEqualByComparingTo("80");
        assertThat(jumpPoints("199.99")).isEqualByComparingTo("80");
        assertThat(jumpPoints("200.00")).isEqualByComparingTo("90");
        assertThat(jumpPoints("300.00")).isEqualByComparingTo("90");
    }

    private BigDecimal runPoints(String value) {
        return engine.score(ruleSet(true, null), "DEMO", demoRules(), inputs(value, "200"))
                .items().stream().filter(i -> i.itemCode().equals("run50")).findFirst().orElseThrow().points();
    }

    private BigDecimal jumpPoints(String value) {
        return engine.score(ruleSet(true, null), "DEMO", demoRules(), inputs("8.0", value))
                .items().stream().filter(i -> i.itemCode().equals("jump")).findFirst().orElseThrow().points();
    }

    @Test
    @DisplayName("舍入：逐项保留精度，仅在汇总后 HALF_UP 四舍五入到一位小数")
    void roundingOnlyAfterSumming() {
        List<Rule> rules = List.of(
                rule("itemA", "s", "0", null, "80.05", "0.5000"),
                rule("itemB", "s", "0", null, "80.05", "0.5000"));
        List<Measurement> measurements = List.of(
                new Measurement("itemA", new BigDecimal("1.0"), "s"),
                new Measurement("itemB", new BigDecimal("2.0"), "s"));
        ScoringOutcome outcome = engine.score(ruleSet(true, null), "DEMO", rules, measurements);
        // 40.025 + 40.025 = 80.050 -> HALF_UP 为 80.1；若逐项提前舍入为 40.0 + 40.0 将得到错误的 80.0
        assertThat(outcome.rawTotal()).isEqualByComparingTo("80.0500");
        assertThat(outcome.total()).isEqualByComparingTo("80.1");
        assertThat(outcome.items().get(0).contribution()).isEqualByComparingTo("40.0250");
    }

    // ---------- T02 缺项与字段校验 ----------
    @Test
    @DisplayName("T02 缺项：不得用零替代，指出缺少立定跳远且不返回总分")
    void missingJumpRejectedNotTreatedAsZero() {
        List<Measurement> onlyRun = List.of(new Measurement("run50", new BigDecimal("8.0"), "s"));
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", demoRules(), onlyRun))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> {
                    ScoringException scoring = (ScoringException) ex;
                    assertThat(scoring.getCode()).isEqualTo("MISSING_ITEMS");
                    assertThat(scoring.getMessage()).contains("缺少必测项目");
                    assertThat(scoring.getFieldErrors()).extracting("field").containsExactly("jump");
                });
    }

    @Test
    @DisplayName("T02 单位填 m：提示修正并禁止静默换算")
    void wrongUnitRejectedWithoutSilentConversion() {
        List<Measurement> wrongUnit = List.of(
                new Measurement("run50", new BigDecimal("8.0"), "s"),
                new Measurement("jump", new BigDecimal("205"), "m"));
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", demoRules(), wrongUnit))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> {
                    ScoringException scoring = (ScoringException) ex;
                    assertThat(scoring.getCode()).isEqualTo("VALIDATION_ERROR");
                    assertThat(scoring.getFieldErrors()).extracting("field").contains("jump.unit");
                    assertThat(scoring.getFieldErrors().get(0).message()).contains("cm").contains("禁止自动换算");
                });
    }

    @Test
    @DisplayName("原始值与精度校验：必须大于零、最多两位小数，不能重复或提交未知项目")
    void invalidValuePrecisionUnknownAndDuplicateRejected() {
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", demoRules(), inputs("0", "205")))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> assertThat(((ScoringException) ex).getFieldErrors()).extracting("field").contains("run50"));

        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", demoRules(), inputs("8.001", "205")))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> assertThat(((ScoringException) ex).getCode()).isEqualTo("VALIDATION_ERROR"));

        List<Measurement> duplicate = new ArrayList<>(inputs("8.0", "205"));
        duplicate.add(new Measurement("run50", new BigDecimal("7.9"), "s"));
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", demoRules(), duplicate))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> assertThat(((ScoringException) ex).getCode()).isEqualTo("VALIDATION_ERROR"));

        List<Measurement> unknown = new ArrayList<>(inputs("8.0", "205"));
        unknown.add(new Measurement("height", new BigDecimal("175"), "cm"));
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", demoRules(), unknown))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> assertThat(((ScoringException) ex).getCode()).isEqualTo("VALIDATION_ERROR"));
    }

    @Test
    @DisplayName("规则配置异常：空档、重叠、权重合计不为 1 时停止计算并返回编码")
    void brokenIntervalsAndWeightsStopScoring() {
        List<Rule> gapRules = List.of(
                rule("run50", "s", "0", "8", "90", "0.4000"),
                rule("run50", "s", "9", null, "70", "0.4000"),
                rule("jump", "cm", "0", null, "80", "0.6000"));
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", gapRules, inputs("8.0", "200")))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> {
                    assertThat(((ScoringException) ex).getCode()).isEqualTo("RULE_CONFIG_ERROR");
                    assertThat(((ScoringException) ex).getFieldErrors()).extracting("field").contains("run50");
                });

        List<Rule> overlapRules = List.of(
                rule("run50", "s", "0", "8", "90", "0.4000"),
                rule("run50", "s", "7", "9", "80", "0.4000"),
                rule("run50", "s", "9", null, "70", "0.4000"),
                rule("jump", "cm", "0", null, "80", "0.6000"));
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", overlapRules, inputs("8.0", "200")))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> {
                    assertThat(((ScoringException) ex).getCode()).isEqualTo("RULE_CONFIG_ERROR");
                    assertThat(((ScoringException) ex).getMessage()).contains("重叠");
                });

        List<Rule> badWeight = List.of(
                rule("run50", "s", "0", null, "80", "0.3000"),
                rule("jump", "cm", "0", null, "80", "0.6000"));
        assertThatThrownBy(() -> engine.score(ruleSet(true, null), "DEMO", badWeight, inputs("8.0", "200")))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> {
                    assertThat(((ScoringException) ex).getCode()).isEqualTo("RULE_CONFIG_ERROR");
                    assertThat(((ScoringException) ex).getFieldErrors()).extracting("field").contains("DEMO");
                });
    }

    // ---------- 正式规则：派生指标、加分、封顶、等级 ----------
    @Test
    @DisplayName("正式规则按已审核配置处理派生指标、加分、封顶与等级")
    void formalDerivedBonusCapAndGrade() {
        String config = """
                {
                  "maxBonus": 3,
                  "cap": 84.5,
                  "grades": [
                    {"minTotal": 84.5, "grade": "优秀"},
                    {"minTotal": 80, "grade": "良好"},
                    {"minTotal": 60, "grade": "及格"},
                    {"minTotal": 0, "grade": "不及格"}
                  ],
                  "bonus": [{"itemCode": "jump", "minPoints": 80, "bonusPoints": 2}],
                  "derived": [
                    {"itemCode": "power_idx", "offset": 0, "components": [{"itemCode": "jump", "factor": 0.5}]}
                  ]
                }
                """;
        List<Rule> rules = List.of(
                rule("run50", "s", "0", null, "80", "0.4000"),
                rule("jump", "cm", "0", null, "80", "0.3000"),
                rule("power_idx", "idx", "0", "90", "70", "0.3000"),
                rule("power_idx", "idx", "90", null, "90", "0.3000"));
        List<Measurement> raw = List.of(
                new Measurement("run50", new BigDecimal("8.0"), "s"),
                new Measurement("jump", new BigDecimal("190.0"), "cm"));
        ScoringOutcome outcome = engine.score(ruleSet(false, config), "DEMO", rules, raw);

        // 32 + 24 + 27 = 83；加分 2 -> 85；封顶 84.5 -> 84.5；等级 优秀
        assertThat(outcome.rawTotal()).isEqualByComparingTo("83.0000");
        assertThat(outcome.bonusPoints()).isEqualByComparingTo("2.00");
        assertThat(outcome.capApplied()).isEqualByComparingTo("0.50");
        assertThat(outcome.total()).isEqualByComparingTo("84.5");
        assertThat(outcome.grade()).isEqualTo("优秀");
        assertThat(outcome.items()).hasSize(3);
        ScoringOutcome.ScoredItem derived = outcome.items().stream()
                .filter(i -> i.itemCode().equals("power_idx")).findFirst().orElseThrow();
        assertThat(derived.derived()).isTrue();
        assertThat(derived.value()).isEqualByComparingTo("95.00");
        assertThat(derived.points()).isEqualByComparingTo("90");
        assertThat(derived.contribution()).isEqualByComparingTo("27.0000");
        assertThat(derived.components()).extracting("itemCode").containsExactly("jump");
    }

    @Test
    @DisplayName("正式规则加分不超过 maxBonus，缺少正式配置禁止计算")
    void formalBonusCappedAndMissingConfigRejected() {
        String config = """
                {
                  "maxBonus": 3,
                  "cap": 100,
                  "grades": [{"minTotal": 0, "grade": "合格"}],
                  "bonus": [
                    {"itemCode": "run50", "minPoints": 80, "bonusPoints": 2},
                    {"itemCode": "jump", "minPoints": 80, "bonusPoints": 2}
                  ],
                  "derived": []
                }
                """;
        List<Rule> rules = List.of(
                rule("run50", "s", "0", null, "80", "0.5000"),
                rule("jump", "cm", "0", null, "80", "0.5000"));
        ScoringOutcome outcome = engine.score(ruleSet(false, config), "DEMO", rules, inputs("8.0", "200"));
        assertThat(outcome.bonusPoints()).isEqualByComparingTo("3.00");
        assertThat(outcome.total()).isEqualByComparingTo("83.0");
        assertThat(outcome.grade()).isEqualTo("合格");

        assertThatThrownBy(() -> engine.score(ruleSet(false, null), "DEMO", rules, inputs("8.0", "200")))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> assertThat(((ScoringException) ex).getCode()).isEqualTo("RULE_CONFIG_ERROR"));

        assertThatThrownBy(() -> engine.score(ruleSet(false, config), "DEMO", rules, List.of(
                new Measurement("run50", new BigDecimal("8.0"), "s"),
                new Measurement("jump", new BigDecimal("200"), "cm"),
                new Measurement("derived_x", new BigDecimal("1"), "idx"))))
                .isInstanceOf(ScoringException.class);
    }
}
