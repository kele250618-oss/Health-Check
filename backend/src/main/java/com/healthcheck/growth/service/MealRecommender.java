package com.healthcheck.growth.service;

import com.healthcheck.growth.dto.MealDtos;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;

/**
 * P4 纯 Java 食堂搭配推荐器：先硬过滤（停售/核验过期/超预算/忌口与过敏限制），
 * 再构造覆盖主食、蛋白质来源、蔬菜三类的组合，去重计价并稳定排序。
 * 无解时只返回原因，不放宽任何过敏限制，也不估算热量。
 */
public final class MealRecommender {

    public static final List<String> REQUIRED_GROUPS = List.of("STAPLE", "PROTEIN", "VEGETABLE");

    private MealRecommender() {
    }

    public record OfferInput(Long offerId, Long dishId, String dishCode, String dishName, String stall, String mealType,
                             int priceCents, String status, boolean dishEnabled, LocalDateTime verifiedAt,
                             String foodGroup, Set<String> coversGroups, String ingredients, Set<String> allergens,
                             boolean allergenInfoComplete, String crossContact, MealDtos.NutritionView nutrition) {
    }

    public record Criteria(int budgetCents, Set<String> allergens, Set<String> avoidDishCodes, int validHours,
                           LocalDateTime now) {
    }

    public record Rejected(OfferInput offer, String reasonCode, String reasonText) {
    }

    public record Combo(List<OfferInput> items, int totalPriceCents, int coveredGroupCount, List<String> coveredGroups,
                        int repeatCount) {
    }

    public record Recommendation(boolean feasible, String message, List<String> missingGroups, List<Combo> combos,
                                 List<OfferInput> filteredOffers, List<Rejected> rejected) {
    }

    public static Recommendation recommend(List<OfferInput> allOffers, Criteria criteria, Map<Long, Integer> recentRepeatByDishId,
                                          int maxResults) {
        List<OfferInput> pool = allOffers == null ? List.of() : allOffers;
        List<Rejected> rejected = new ArrayList<>();
        List<OfferInput> filtered = new ArrayList<>();
        for (OfferInput offer : pool) {
            String reason = hardRejectReason(offer, criteria);
            if (reason == null) {
                filtered.add(offer);
            } else {
                rejected.add(new Rejected(offer, reason.split("\\|", 2)[0], reason.split("\\|", 2)[1]));
            }
        }
        Map<String, OfferInput> byGroup = new LinkedHashMap<>();
        List<String> missing = new ArrayList<>();
        for (String group : REQUIRED_GROUPS) {
            boolean covered = filtered.stream().anyMatch(o -> o.coversGroups().contains(group));
            if (!covered) {
                missing.add(group);
            }
        }
        if (filtered.isEmpty()) {
            return new Recommendation(false, "当前没有满足条件的在售菜品，无法给出搭配。", missing, List.of(), filtered, rejected);
        }
        if (!missing.isEmpty()) {
            return new Recommendation(false,
                    "在预算与忌口条件下缺少食物组：" + labels(missing) + "，无法组成完整搭配；请调整预算或忌口条件。不放宽过敏限制。",
                    missing, List.of(), filtered, rejected);
        }
        List<Combo> combos = new ArrayList<>();
        int n = filtered.size();
        for (int i = 0; i < n; i++) {
            considerCombo(List.of(filtered.get(i)), criteria, combos, recentRepeatByDishId);
        }
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) {
                considerCombo(List.of(filtered.get(i), filtered.get(j)), criteria, combos, recentRepeatByDishId);
            }
        }
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) {
                for (int k = j + 1; k < n; k++) {
                    considerCombo(List.of(filtered.get(i), filtered.get(j), filtered.get(k)), criteria, combos, recentRepeatByDishId);
                }
            }
        }
        // 去重（同一菜品集合只保留一条）
        Map<String, Combo> unique = new LinkedHashMap<>();
        for (Combo c : combos) {
            unique.putIfAbsent(comboKey(c.items()), c);
        }
        List<Combo> sorted = new ArrayList<>(unique.values());
        sorted.sort(Comparator.comparingInt(Combo::coveredGroupCount).reversed()
                .thenComparingInt(Combo::repeatCount)
                .thenComparingInt(Combo::totalPriceCents)
                .thenComparingLong(c -> c.items().get(0).offerId())
                .thenComparingLong(c -> c.items().get(c.items().size() - 1).offerId())
                .thenComparingInt(c -> c.items().size()));
        int limit = maxResults <= 0 ? 5 : Math.min(maxResults, 10);
        List<Combo> top = sorted.size() > limit ? new ArrayList<>(sorted.subList(0, limit)) : sorted;
        if (top.isEmpty()) {
            return new Recommendation(false,
                    "在预算 " + yuan(criteria.budgetCents()) + " 内无法组成覆盖三类食物组的搭配，请提高预算或调整忌口条件。",
                    List.of(), List.of(), filtered, rejected);
        }
        return new Recommendation(true, "已按“覆盖食物组数降序 → 近期重复次数升序 → 价格升序 → 编号”排序，给出前 " + top.size() + " 个搭配。",
                List.of(), top, filtered, rejected);
    }

    private static void considerCombo(List<OfferInput> items, Criteria criteria, List<Combo> out,
                                      Map<Long, Integer> repeat) {
        int total = 0;
        Set<String> covered = new LinkedHashSet<>();
        int repeats = 0;
        for (OfferInput item : items) {
            total += item.priceCents();
            covered.addAll(item.coversGroups());
            repeats += repeat == null ? 0 : repeat.getOrDefault(item.dishId(), 0);
        }
        if (total > criteria.budgetCents()) {
            return;
        }
        if (!covered.containsAll(REQUIRED_GROUPS)) {
            return;
        }
        List<String> coveredOrdered = new ArrayList<>();
        for (String g : REQUIRED_GROUPS) {
            if (covered.contains(g)) {
                coveredOrdered.add(g);
            }
        }
        out.add(new Combo(List.copyOf(items), total, covered.size(), coveredOrdered, repeats));
    }

    public static String hardRejectReason(OfferInput offer, Criteria criteria) {
        if (!offer.dishEnabled()) {
            return "DISH_DISABLED|菜品已下架";
        }
        if (!"ON_SALE".equals(offer.status())) {
            return "OFF_SALE|已停售";
        }
        if (offer.verifiedAt() == null) {
            return "NOT_VERIFIED|供应信息未经核验";
        }
        if (Duration.between(offer.verifiedAt(), criteria.now()).compareTo(Duration.ofHours(criteria.validHours())) > 0) {
            return "VERIFY_EXPIRED|核验已超过 " + criteria.validHours() + " 小时未复核";
        }
        if (criteria.avoidDishCodes() != null && criteria.avoidDishCodes().contains(offer.dishCode())) {
            return "AVOIDED|按本次忌口排除";
        }
        if (offer.priceCents() > criteria.budgetCents()) {
            return "OVER_BUDGET|单价超出本次预算";
        }
        if (criteria.allergens() != null && !criteria.allergens().isEmpty()) {
            if (!offer.allergenInfoComplete()) {
                return "ALLERGEN_INFO_INCOMPLETE|已声明过敏限制，但该菜品过敏原信息不完整";
            }
            for (String a : criteria.allergens()) {
                if (offer.allergens().contains(a)) {
                    return "ALLERGEN_CONFLICT|含已声明过敏原：" + GrowthLabels.label(GrowthLabels.ALLERGEN_LABELS, a);
                }
            }
            if ("UNKNOWN".equals(offer.crossContact())) {
                return "CROSS_CONTACT_UNKNOWN|已声明过敏限制，但交叉接触信息未知";
            }
        }
        return null;
    }

    /**
     * 锁定两道、替换一道：重新读取的菜品池已在 service 层刷新，这里重新校验整餐约束。
     */
    public record SwapResult(boolean feasible, String message, Combo combo, List<String> reasons) {
    }

    public static SwapResult swap(List<OfferInput> allOffers, List<OfferInput> locked, OfferInput replaced,
                                  Criteria criteria, Map<Long, Integer> recentRepeatByDishId) {
        List<String> reasons = new ArrayList<>();
        if (locked == null || locked.size() < 2) {
            return new SwapResult(false, "换菜需要先锁定两道菜。", null, List.of("锁定菜品数量不足"));
        }
        if (replaced == null) {
            return new SwapResult(false, "请选择要替换的菜品。", null, List.of("缺少被替换菜品"));
        }
        for (OfferInput l : locked) {
            String reason = hardRejectReason(l, criteria);
            if (reason != null) {
                reasons.add("锁定菜品「" + l.dishName() + "」不再满足条件：" + reason.split("\\|", 2)[1]);
            }
        }
        if (!reasons.isEmpty()) {
            return new SwapResult(false, "锁定菜品状态已变化，无法在保留它们的前提下换菜。", null, reasons);
        }
        Set<String> coveredByLocked = new LinkedHashSet<>();
        locked.forEach(l -> coveredByLocked.addAll(l.coversGroups()));
        List<String> missing = new ArrayList<>();
        for (String g : REQUIRED_GROUPS) {
            if (!coveredByLocked.contains(g)) {
                missing.add(g);
            }
        }
        Set<Long> lockedIds = new HashSet<>();
        locked.forEach(l -> lockedIds.add(l.offerId()));
        lockedIds.add(replaced.offerId());
        List<OfferInput> candidates = new ArrayList<>();
        for (OfferInput o : allOffers == null ? List.<OfferInput>of() : allOffers) {
            if (lockedIds.contains(o.offerId())) {
                continue;
            }
            if (hardRejectReason(o, criteria) != null) {
                continue;
            }
            if (!o.coversGroups().containsAll(missing)) {
                continue;
            }
            int total = locked.stream().mapToInt(OfferInput::priceCents).sum() + o.priceCents();
            if (total > criteria.budgetCents()) {
                continue;
            }
            candidates.add(o);
        }
        if (candidates.isEmpty()) {
            reasons.add(missing.isEmpty() ? "没有其他满足预算与忌口条件的可替换菜品"
                    : "没有能补齐缺失食物组（" + labels(missing) + "）且符合预算与忌口的可替换菜品");
            return new SwapResult(false, "无法完成替换：整餐重新校验后无解。", null, reasons);
        }
        candidates.sort(Comparator
                .comparingInt((OfferInput o) -> recentRepeatByDishId == null ? 0 : recentRepeatByDishId.getOrDefault(o.dishId(), 0))
                .thenComparingInt(OfferInput::priceCents)
                .thenComparingLong(OfferInput::offerId));
        OfferInput pick = candidates.get(0);
        List<OfferInput> items = new ArrayList<>(locked);
        items.add(pick);
        items.sort(Comparator.comparingLong(OfferInput::offerId));
        int total = items.stream().mapToInt(OfferInput::priceCents).sum();
        Set<String> covered = new LinkedHashSet<>();
        items.forEach(i -> covered.addAll(i.coversGroups()));
        List<String> coveredOrdered = new ArrayList<>();
        for (String g : REQUIRED_GROUPS) {
            if (covered.contains(g)) {
                coveredOrdered.add(g);
            }
        }
        if (total > criteria.budgetCents() || !covered.containsAll(REQUIRED_GROUPS)) {
            return new SwapResult(false, "无法完成替换：整餐重新校验后超出预算或缺少食物组。", null,
                    List.of("整餐校验未通过"));
        }
        int repeats = items.stream().mapToInt(i -> recentRepeatByDishId == null ? 0 : recentRepeatByDishId.getOrDefault(i.dishId(), 0)).sum();
        Combo combo = new Combo(List.copyOf(items), total, covered.size(), coveredOrdered, repeats);
        return new SwapResult(true, "已将「" + replaced.dishName() + "」替换为「" + pick.dishName() + "」，并重新校验整餐。", combo, List.of());
    }

    public static String comboKey(List<OfferInput> items) {
        List<Long> ids = new ArrayList<>();
        items.forEach(i -> ids.add(i.offerId()));
        Collections.sort(ids);
        StringBuilder sb = new StringBuilder();
        ids.forEach(id -> sb.append(id).append(','));
        return sb.toString();
    }

    public static String labels(List<String> groups) {
        List<String> names = new ArrayList<>();
        for (String g : groups) {
            names.add(GrowthLabels.label(GrowthLabels.FOOD_GROUP_LABELS, g));
        }
        return String.join("、", names);
    }

    public static String yuan(int cents) {
        return String.format("%d.%02d 元", cents / 100, Math.abs(cents % 100));
    }
}