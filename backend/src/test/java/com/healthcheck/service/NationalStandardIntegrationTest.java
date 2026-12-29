package com.healthcheck.service;

import com.healthcheck.domain.Item;
import com.healthcheck.domain.Rule;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.mapper.RuleMapper;
import com.healthcheck.mapper.RuleSetMapper;
import com.healthcheck.service.scoring.Measurement;
import com.healthcheck.service.scoring.ScoringException;
import com.healthcheck.service.scoring.ScoringOutcome;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 国标（《国家学生体质健康标准（2014年修订）》大学组）正式规则集 GB_2014 的落库与评分验证：
 * 直接读取 V11 迁移写入的规则集、评分区间、formal_config，经同一评分引擎与规则校验服务核对。
 */
@SpringBootTest
@ActiveProfiles("test")
class NationalStandardIntegrationTest {

    private static final Set<String> ALLOW_NON_POSITIVE = Set.of("sit_reach", "pullup", "situp");

    @Autowired
    private RuleSetMapper ruleSetMapper;
    @Autowired
    private RuleMapper ruleMapper;
    @Autowired
    private ItemMapper itemMapper;
    @Autowired
    private ScoringEngine scoringEngine;
    @Autowired
    private RuleValidationService ruleValidationService;
    @Autowired
    private TestQueryService testQueryService;

    private RuleSet gb;
    private List<Rule> gbRules;
    private List<Item> items;

    @BeforeEach
    void loadRuleSet() {
        gb = ruleSetMapper.findAll().stream()
                .filter(r -> "GB_2014".equals(r.getCode()) && Integer.valueOf(1).equals(r.getVersion()))
                .findFirst().orElseThrow(() -> new AssertionError("缺少 V11 写入的国标规则集 GB_2014 v1"));
        gbRules = ruleMapper.findByRuleSetId(gb.getId());
        items = itemMapper.findAll();
    }

    private List<Measurement> maleRaw(String weight, String height, String vital, String run50, String sitReach,
                                      String jump, String pullup, String run1000) {
        return List.of(
                new Measurement("weight", new BigDecimal(weight), "kg"),
                new Measurement("height", new BigDecimal(height), "cm"),
                new Measurement("vital_capacity", new BigDecimal(vital), "mL"),
                new Measurement("run50", new BigDecimal(run50), "s"),
                new Measurement("sit_reach", new BigDecimal(sitReach), "cm"),
                new Measurement("jump", new BigDecimal(jump), "cm"),
                new Measurement("pullup", new BigDecimal(pullup), "次"),
                new Measurement("run1000", new BigDecimal(run1000), "s"));
    }

    private List<Measurement> femaleRaw(String weight, String height, String vital, String run50, String sitReach,
                                        String jump, String situp, String run800) {
        return List.of(
                new Measurement("weight", new BigDecimal(weight), "kg"),
                new Measurement("height", new BigDecimal(height), "cm"),
                new Measurement("vital_capacity", new BigDecimal(vital), "mL"),
                new Measurement("run50", new BigDecimal(run50), "s"),
                new Measurement("sit_reach", new BigDecimal(sitReach), "cm"),
                new Measurement("jump", new BigDecimal(jump), "cm"),
                new Measurement("situp", new BigDecimal(situp), "次"),
                new Measurement("run800", new BigDecimal(run800), "s"));
    }

    private ScoringOutcome score(String group, List<Measurement> raw) {
        return scoringEngine.score(gb, group, gbRules, raw, ALLOW_NON_POSITIVE, items);
    }

    @Test
    @DisplayName("V11 落库：8 个分组、1004 条评分区间，正式规则校验全部通过")
    void ruleSetPersistedAndValid() {
        assertThat(gb.getIsDemo()).isFalse();
        assertThat(gbRules).hasSize(1004);
        assertThat(gbRules.stream().map(Rule::getGroupCode).distinct().toList())
                .containsExactlyInAnyOrder("UG1_M", "UG2_M", "UG3_M", "UG4_M", "UG1_F", "UG2_F", "UG3_F", "UG4_F");
        assertThat(items.stream().filter(i -> Set.of("sit_reach", "pullup", "situp").contains(i.getCode())))
                .allMatch(i -> Boolean.TRUE.equals(i.getAllowNonPositive()));
        assertThat(items.stream().filter(i -> "run50".equals(i.getCode())).findFirst().orElseThrow().getAllowNonPositive())
                .isFalse();
        assertThat(items.stream().filter(i -> Set.of("jump", "shuttle_run_50x8").contains(i.getCode())))
                .allMatch(i -> "DECIMAL".equals(i.getValueType()) && Integer.valueOf(1).equals(i.getDecimalPlaces()));

        var validation = ruleValidationService.validate(gb, gbRules, items);
        assertThat(validation.issues()).as("国标规则校验问题").isEmpty();
        assertThat(validation.valid()).isTrue();
        assertThat(validation.groups()).hasSize(8);
    }

    @Test
    @DisplayName("必测项目：国标分组含 BMI 辅助录入项 weight/height，不要求直接录入派生项 bmi")
    void requiredBaseIncludesBmiInputs() {
        TestQueryService.ParsedFormalConfig parsed = testQueryService.parseFormal(gb);
        Set<String> male = testQueryService.requiredBaseCodes("UG1_M", gb, parsed);
        assertThat(male).contains("weight", "height", "vital_capacity", "run50", "sit_reach", "jump", "pullup", "run1000");
        assertThat(male).doesNotContain("bmi", "situp", "run800");
        Set<String> female = testQueryService.requiredBaseCodes("UG3_F", gb, parsed);
        assertThat(female).contains("weight", "height", "situp", "run800");
        assertThat(female).doesNotContain("pullup", "run1000", "bmi");
    }

    @Test
    @DisplayName("男生大一：各项满分 100 分（BMI 由身高体重派生，保留 1 位小数）")
    void maleTopScore() {
        ScoringOutcome outcome = score("UG1_M", maleRaw("70", "175", "5040", "6.7", "24.9", "273", "19", "197"));
        // BMI = 70 / 1.75² = 22.857 -> 22.9（正常 100 分）
        ScoringOutcome.ScoredItem bmi = outcome.items().stream()
                .filter(i -> i.itemCode().equals("bmi")).findFirst().orElseThrow();
        assertThat(bmi.derived()).isTrue();
        assertThat(bmi.value()).isEqualByComparingTo("22.90");
        assertThat(bmi.points()).isEqualByComparingTo("100");
        assertThat(outcome.rawTotal()).isEqualByComparingTo("100.0000");
        assertThat(outcome.bonusPoints()).isEqualByComparingTo("0.00");
        assertThat(outcome.total()).isEqualByComparingTo("100.0");
        assertThat(outcome.grade()).isEqualTo("优秀");
        assertThat(outcome.items()).hasSize(7);
    }

    @Test
    @DisplayName("男生大一：坐位体前屈负值、引体向上 0 次可录入；低于最低档记 0 分；BMI 低体重 80 分")
    void maleNegativeAndZeroValues() {
        ScoringOutcome outcome = score("UG1_M", maleRaw("49", "170", "100", "20", "-2", "100", "0", "500"));
        // BMI = 49 / 1.7² = 16.955 -> 17.0（低体重 80 分）
        ScoringOutcome.ScoredItem bmi = outcome.items().stream()
                .filter(i -> i.itemCode().equals("bmi")).findFirst().orElseThrow();
        assertThat(bmi.value()).isEqualByComparingTo("17.00");
        assertThat(bmi.points()).isEqualByComparingTo("80");
        // 80*0.15 + 0 + 10*0.20 + 0 + 0 + 0 + 10*0.20 = 16.0
        assertThat(outcome.total()).isEqualByComparingTo("16.0");
        assertThat(outcome.grade()).isEqualTo("不及格");
        // 坐位体前屈 -2 < -1.3 记 0 分；引体向上 0 次 < 5 次记 0 分
        assertThat(outcome.items().stream().filter(i -> i.itemCode().equals("sit_reach")).findFirst().orElseThrow().points())
                .isEqualByComparingTo("0");
        assertThat(outcome.items().stream().filter(i -> i.itemCode().equals("pullup")).findFirst().orElseThrow().points())
                .isEqualByComparingTo("0");
        // 坐位体前屈 -1.3 恰好进入 10 分档
        ScoringOutcome boundary = score("UG1_M", maleRaw("70", "175", "5040", "6.7", "-1.3", "273", "19", "197"));
        assertThat(boundary.items().stream().filter(i -> i.itemCode().equals("sit_reach")).findFirst().orElseThrow().points())
                .isEqualByComparingTo("10");
        // 未登记允许非正值时，坐位体前屈负值会被拒绝
        assertThatThrownBy(() -> scoringEngine.score(gb, "UG1_M", gbRules,
                maleRaw("70", "175", "5040", "6.7", "-2", "273", "19", "197")))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> assertThat(((ScoringException) ex).getCode()).isEqualTo("VALIDATION_ERROR"));
    }

    @Test
    @DisplayName("男生加分：引体向上 29 次 +10、1000 米 162 秒 +10，总分封顶 120")
    void maleBonusAndCap() {
        ScoringOutcome outcome = score("UG1_M", maleRaw("70", "175", "5040", "6.7", "24.9", "273", "29", "162"));
        assertThat(outcome.rawTotal()).isEqualByComparingTo("100.0000");
        assertThat(outcome.bonusPoints()).isEqualByComparingTo("20.00");
        assertThat(outcome.capApplied()).isEqualByComparingTo("0.00");
        assertThat(outcome.total()).isEqualByComparingTo("120.0");
        assertThat(outcome.grade()).isEqualTo("优秀");

        // 1000 米 170 秒：仅快于 100 分标准 27 秒 -> 7 分档（maxValue=171）
        ScoringOutcome partial = score("UG1_M", maleRaw("70", "175", "5040", "6.7", "24.9", "273", "19", "170"));
        assertThat(partial.bonusPoints()).isEqualByComparingTo("7.00");
        assertThat(partial.total()).isEqualByComparingTo("107.0");
    }

    @Test
    @DisplayName("女生加分按分组建模：仰卧起坐、800 米加分，男项加分不影响女生组")
    void femaleBonusAndScoped() {
        ScoringOutcome outcome = score("UG1_F", femaleRaw("55", "165", "3400", "7.5", "25.8", "207", "69", "148"));
        // BMI = 55 / 1.65² = 20.202 -> 20.2（正常 100 分）
        ScoringOutcome.ScoredItem bmi = outcome.items().stream()
                .filter(i -> i.itemCode().equals("bmi")).findFirst().orElseThrow();
        assertThat(bmi.value()).isEqualByComparingTo("20.20");
        assertThat(outcome.rawTotal()).isEqualByComparingTo("100.0000");
        assertThat(outcome.bonusPoints()).isEqualByComparingTo("20.00");
        assertThat(outcome.total()).isEqualByComparingTo("120.0");
        assertThat(outcome.grade()).isEqualTo("优秀");

        // 仰卧起坐 58 次 +1 分；800 米 193 秒 +1 分
        ScoringOutcome small = score("UG1_F", femaleRaw("55", "165", "3400", "7.5", "25.8", "207", "58", "193"));
        assertThat(small.bonusPoints()).isEqualByComparingTo("2.00");
        assertThat(small.total()).isEqualByComparingTo("102.0");
    }

    @Test
    @DisplayName("年级差异：大三组用大三大四评分表（引体向上 19 次为 95 分）")
    void gradeDifference() {
        ScoringOutcome older = score("UG3_M", maleRaw("70", "175", "5140", "6.6", "25.1", "275", "19", "195"));
        assertThat(older.items().stream().filter(i -> i.itemCode().equals("pullup")).findFirst().orElseThrow().points())
                .isEqualByComparingTo("95");
        assertThat(older.items().stream().filter(i -> i.itemCode().equals("vital_capacity")).findFirst().orElseThrow().points())
                .isEqualByComparingTo("100");
        // 95*0.10 拉低总分：100 - 0.5 = 99.5；1000 米 195 秒为满分无加分
        assertThat(older.total()).isEqualByComparingTo("99.5");
        assertThat(older.bonusPoints()).isEqualByComparingTo("0.00");
    }

    @Test
    @DisplayName("缺项校验：国标分组缺少 weight/height 时按缺少必测项目报错，不能用零替代")
    void missingBmiInputsRejected() {
        List<Measurement> incomplete = new ArrayList<>(maleRaw("70", "175", "5040", "6.7", "24.9", "273", "19", "197"));
        incomplete.removeIf(m -> m.itemCode().equals("height"));
        assertThatThrownBy(() -> score("UG1_M", incomplete))
                .isInstanceOf(ScoringException.class)
                .satisfies(ex -> {
                    ScoringException scoring = (ScoringException) ex;
                    assertThat(scoring.getCode()).isEqualTo("MISSING_ITEMS");
                    assertThat(scoring.getFieldErrors()).extracting("field").containsExactly("height");
                });
    }
    @Test
    void nationalInputPrecision() {
        for (String time : List.of("6.79", "6.80", "6.7", "6.81")) {
            var result = score("UG1_M", maleRaw("70", "175.15", "5040.9", time, "-1.25", "273.9", "19", "197"));
            var run = result.items().stream().filter(i -> i.itemCode().equals("run50")).findFirst().orElseThrow();
            assertThat(run.points()).isEqualByComparingTo(switch (time) {
                case "6.7" -> "100";
                case "6.81" -> "90";
                default -> "95";
            });
            for (var item : result.items()) {
                switch (item.itemCode()) {
                    case "jump" -> assertThat(item.value()).isEqualByComparingTo("273.9");
                    case "vital_capacity" -> assertThat(item.value()).isEqualByComparingTo("5040");
                    case "sit_reach" -> assertThat(item.value()).isEqualByComparingTo("-1.3");
                }
            }
        }
        assertThatThrownBy(() -> score("UG1_M", maleRaw("70", "175", "5040", "6.791", "0", "273", "19", "197")))
                .isInstanceOf(ScoringException.class);
    }
}
