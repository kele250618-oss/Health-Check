package com.healthcheck.growth;

import com.healthcheck.growth.service.MealRecommender;
import com.healthcheck.growth.service.MealRecommender.OfferInput;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * P4 / A7 食堂搭配推荐器单测：金额以分；过敏/忌口为硬过滤，无解不放宽；排序规则固定。
 */
class MealRecommenderTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 24, 12, 0);

    private OfferInput offer(long offerId, long dishId, String code, String name, int priceCents, String group,
                             List<String> covers, Set<String> allergens, boolean infoComplete, String crossContact) {
        return new OfferInput(offerId, dishId, code, name, "测试档口", "LUNCH", priceCents, "ON_SALE", true,
                NOW.minusHours(1), group, Set.copyOf(covers), "配料", allergens, infoComplete, crossContact, null);
    }

    /** A7 基础菜品：米饭 2 元、青菜 3 元、鸡蛋 4 元、豆腐 5 元。 */
    private List<OfferInput> a7Offers(boolean tofuInfoComplete, String tofuCrossContact) {
        return List.of(
                offer(101, 1, "D_RICE", "米饭", 200, "STAPLE", List.of("STAPLE"), Set.of(), true, "NONE"),
                offer(102, 2, "D_GREENS", "青菜", 300, "VEGETABLE", List.of("VEGETABLE"), Set.of(), true, "NONE"),
                offer(103, 3, "D_EGG", "鸡蛋", 400, "PROTEIN", List.of("PROTEIN"), Set.of("EGG"), true, "NONE"),
                offer(104, 4, "D_TOFU", "豆腐", 500, "PROTEIN", List.of("PROTEIN"), Set.of("SOY"),
                        tofuInfoComplete, tofuCrossContact));
    }

    private MealRecommender.Criteria criteria(int budgetCents, Set<String> allergens) {
        return new MealRecommender.Criteria(budgetCents, allergens, Set.of(), 24, NOW);
    }

    @Test
    @DisplayName("A7：预算 10 元、忌口蛋类、豆腐资料完整 → 唯一 10 元组合（米饭+青菜+豆腐）")
    void budgetTenWithEggAllergyYieldsTenYuanCombo() {
        MealRecommender.Recommendation rec = MealRecommender.recommend(a7Offers(true, "NONE"),
                criteria(1000, Set.of("EGG")), Map.of(), 5);
        assertThat(rec.feasible()).isTrue();
        assertThat(rec.combos()).isNotEmpty();
        MealRecommender.Combo top = rec.combos().get(0);
        assertThat(top.totalPriceCents()).isEqualTo(1000);
        assertThat(top.coveredGroupCount()).isEqualTo(3);
        assertThat(top.items()).extracting(OfferInput::dishName).containsExactlyInAnyOrder("米饭", "青菜", "豆腐");
        assertThat(rec.combos()).allSatisfy(c -> assertThat(c.totalPriceCents()).isLessThanOrEqualTo(1000));
        // 鸡蛋被硬过滤，且原因明确
        assertThat(rec.rejected()).anyMatch(r -> r.offer().dishCode().equals("D_EGG")
                && "ALLERGEN_CONFLICT".equals(r.reasonCode()));
    }

    @Test
    @DisplayName("A7：预算 9 元、忌口蛋类 → 无解且不放宽过敏限制")
    void budgetNineWithoutEggIsInfeasible() {
        MealRecommender.Recommendation rec = MealRecommender.recommend(a7Offers(true, "NONE"),
                criteria(900, Set.of("EGG")), Map.of(), 5);
        assertThat(rec.feasible()).isFalse();
        assertThat(rec.combos()).isEmpty();
        assertThat(rec.message()).contains("无法组成覆盖三类食物组的搭配");
        assertThat(rec.filteredOffers()).extracting(OfferInput::dishCode).doesNotContain("D_EGG");
    }

    @Test
    @DisplayName("A7：豆腐过敏原信息不完整且同时声明蛋、豆过敏 → 豆腐与蛋均被排除，无解")
    void incompleteAllergenInfoWithDeclaredAllergyIsRejected() {
        MealRecommender.Recommendation rec = MealRecommender.recommend(a7Offers(false, "NONE"),
                criteria(1000, Set.of("EGG", "SOY")), Map.of(), 5);
        assertThat(rec.feasible()).isFalse();
        assertThat(rec.combos()).isEmpty();
        assertThat(rec.missingGroups()).contains("PROTEIN");
        assertThat(rec.rejected()).anyMatch(r -> r.offer().dishCode().equals("D_TOFU")
                && "ALLERGEN_INFO_INCOMPLETE".equals(r.reasonCode()));
        // 未声明过敏时，信息不完整的豆腐可入选但必须带现场核实提示（筛选器不隐藏事实）
        MealRecommender.Recommendation noAllergy = MealRecommender.recommend(a7Offers(false, "UNKNOWN"),
                criteria(1000, Set.of()), Map.of(), 5);
        assertThat(noAllergy.feasible()).isTrue();
    }

    @Test
    @DisplayName("A7：豆腐资料完整但交叉接触未知且声明蛋类过敏 → 交叉接触未知视为风险排除，无解")
    void unknownCrossContactExcludedWhenAllergyDeclared() {
        List<OfferInput> offers = List.of(
                offer(101, 1, "D_RICE", "米饭", 200, "STAPLE", List.of("STAPLE"), Set.of(), true, "NONE"),
                offer(102, 2, "D_GREENS", "青菜", 300, "VEGETABLE", List.of("VEGETABLE"), Set.of(), true, "NONE"),
                offer(103, 3, "D_EGG", "鸡蛋", 400, "PROTEIN", List.of("PROTEIN"), Set.of("EGG"), true, "NONE"),
                offer(104, 4, "D_TOFU", "豆腐", 500, "PROTEIN", List.of("PROTEIN"), Set.of(), true, "UNKNOWN"));
        MealRecommender.Recommendation rec = MealRecommender.recommend(offers,
                criteria(1000, Set.of("EGG")), Map.of(), 5);
        assertThat(rec.feasible()).isFalse();
        assertThat(rec.rejected()).anyMatch(r -> r.offer().dishCode().equals("D_TOFU")
                && "CROSS_CONTACT_UNKNOWN".equals(r.reasonCode()));
    }

    @Test
    @DisplayName("过滤：停售、核验过期、菜品下架、单价超预算均被硬过滤")
    void hardFiltersRemoveUnavailableOffers() {
        List<OfferInput> offers = List.of(
                offer(1, 11, "D_RICE", "米饭", 200, "STAPLE", List.of("STAPLE"), Set.of(), true, "NONE"),
                new OfferInput(2L, 12L, "D_GREENS", "青菜", "档口", "LUNCH", 300, "SOLD_OUT", true,
                        NOW.minusHours(1), "VEGETABLE", Set.of("VEGETABLE"), "配料", Set.of(), true, "NONE", null),
                new OfferInput(3L, 13L, "D_TOFU", "豆腐", "档口", "LUNCH", 500, "ON_SALE", true,
                        NOW.minusHours(30), "PROTEIN", Set.of("PROTEIN"), "配料", Set.of("SOY"), true, "NONE", null),
                new OfferInput(4L, 14L, "D_EGG", "鸡蛋", "档口", "LUNCH", 400, "ON_SALE", false,
                        NOW.minusHours(1), "PROTEIN", Set.of("PROTEIN"), "配料", Set.of("EGG"), true, "NONE", null),
                offer(5, 15, "D_CHICKEN", "鸡胸肉", 1500, "PROTEIN", List.of("PROTEIN"), Set.of(), true, "NONE"));
        MealRecommender.Recommendation rec = MealRecommender.recommend(offers, criteria(1000, Set.of()), Map.of(), 5);
        assertThat(rec.feasible()).isFalse();
        assertThat(rec.rejected()).extracting(MealRecommender.Rejected::reasonCode)
                .contains("OFF_SALE", "VERIFY_EXPIRED", "DISH_DISABLED", "OVER_BUDGET");
        assertThat(rec.filteredOffers()).extracting(OfferInput::dishCode).containsExactly("D_RICE");
    }

    @Test
    @DisplayName("排序：覆盖食物组数降序 → 近期重复次数升序 → 价格升序 → 编号升序")
    void sortingIsDeterministic() {
        // 两种主食（同价不同编号），蛋白用鸡胸、蔬菜只有青菜；比较重复次数与价格/编号
        List<OfferInput> offers = List.of(
                offer(1, 21, "D_RICE_A", "米饭A", 200, "STAPLE", List.of("STAPLE"), Set.of(), true, "NONE"),
                offer(2, 22, "D_RICE_B", "米饭B", 200, "STAPLE", List.of("STAPLE"), Set.of(), true, "NONE"),
                offer(3, 23, "D_RICE_C", "米饭C", 150, "STAPLE", List.of("STAPLE"), Set.of(), true, "NONE"),
                offer(4, 24, "D_GREENS", "青菜", 300, "VEGETABLE", List.of("VEGETABLE"), Set.of(), true, "NONE"),
                offer(5, 25, "D_CHICKEN", "鸡胸肉", 600, "PROTEIN", List.of("PROTEIN"), Set.of(), true, "NONE"));
        Map<Long, Integer> repeat = new LinkedHashMap<>();
        repeat.put(21L, 2); // 米饭A 近期重复 2 次
        repeat.put(23L, 1); // 米饭C 近期重复 1 次（更便宜但重复更多）
        MealRecommender.Recommendation rec = MealRecommender.recommend(offers, criteria(2000, Set.of()), repeat, 5);
        assertThat(rec.feasible()).isTrue();
        // 第一名：重复次数最少（0）的米饭B；第二名：米饭C（150 分，重复 1）；第三名：米饭A（200 分，重复 2）
        assertThat(rec.combos()).hasSize(3);
        assertThat(rec.combos().get(0).items()).extracting(OfferInput::dishCode).contains("D_RICE_B");
        assertThat(rec.combos().get(0).repeatCount()).isZero();
        assertThat(rec.combos().get(1).items()).extracting(OfferInput::dishCode).contains("D_RICE_C");
        assertThat(rec.combos().get(1).totalPriceCents()).isEqualTo(1050);
        assertThat(rec.combos().get(2).items()).extracting(OfferInput::dishCode).contains("D_RICE_A");
        assertThat(rec.combos().get(2).totalPriceCents()).isEqualTo(1100);
    }

    @Test
    @DisplayName("锁定两道换一道：整餐重新校验，替换菜补齐缺失食物组；无解时给出原因")
    void swapLockedTwoReplacesThirdAndRevalidates() {
        List<OfferInput> offers = a7Offers(true, "NONE");
        OfferInput rice = offers.get(0), greens = offers.get(1), egg = offers.get(2);
        // 预算 10 元、忌口蛋类：原选鸡蛋（模拟换菜前）→ 只能换成豆腐，整餐 10 元
        MealRecommender.SwapResult ok = MealRecommender.swap(offers, List.of(rice, greens), egg,
                criteria(1000, Set.of("EGG")), Map.of());
        assertThat(ok.feasible()).isTrue();
        assertThat(ok.combo().totalPriceCents()).isEqualTo(1000);
        assertThat(ok.combo().items()).extracting(OfferInput::dishName).containsExactlyInAnyOrder("米饭", "青菜", "豆腐");

        // 预算 9 元：保留米饭+青菜后没有 ≤ 4 元的蛋白来源 → 无解
        MealRecommender.SwapResult infeasible = MealRecommender.swap(offers, List.of(rice, greens), egg,
                criteria(900, Set.of("EGG")), Map.of());
        assertThat(infeasible.feasible()).isFalse();
        assertThat(infeasible.reasons()).anyMatch(r -> r.contains("没有能补齐缺失食物组"));

        // 锁定菜已售罄：直接拒绝
        OfferInput soldOutRice = new OfferInput(101L, 1L, "D_RICE", "米饭", "档口", "LUNCH", 200, "SOLD_OUT", true,
                NOW.minusHours(1), "STAPLE", Set.of("STAPLE"), "配料", Set.of(), true, "NONE", null);
        MealRecommender.SwapResult stale = MealRecommender.swap(offers, List.of(soldOutRice, greens), egg,
                criteria(1000, Set.of("EGG")), Map.of());
        assertThat(stale.feasible()).isFalse();
        assertThat(stale.message()).contains("锁定菜品状态已变化");
    }
}