package com.healthcheck.growth.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class MealDtos {

    private MealDtos() {
    }

    /** 每份营养成分表（菜品档案维护；未维护时各字段为 null，前端显示“未维护”）。 */
    public record NutritionView(Integer servingSizeG, BigDecimal energyKcal, BigDecimal proteinG, BigDecimal fatG,
                                BigDecimal carbG, BigDecimal sodiumMg) {
        public boolean known() {
            return energyKcal != null || proteinG != null || fatG != null || carbG != null || sodiumMg != null;
        }
    }

    public record MealQueryRequest(LocalDate date, String mealType, Integer budgetCents, List<String> allergens,
                                   List<String> avoidDishCodes, Integer maxResults) {
    }

    public record MealItemView(Long offerId, Long dishId, String dishCode, String dishName, String stall,
                               String mealType, int priceCents, String foodGroup, String foodGroupLabel,
                               List<String> coversGroups, List<String> coversLabels, List<String> allergens,
                               List<String> allergenLabels, boolean allergenInfoComplete, String crossContact,
                               String crossContactLabel, LocalDateTime verifiedAt, String caveat,
                               NutritionView nutrition) {
    }

    public record MealComboView(int rank, List<MealItemView> items, int totalPriceCents, String totalPriceText,
                                int coveredGroupCount, List<String> coveredGroups, List<String> coveredLabels,
                                String explanation, List<String> cautions) {
    }

    public record MealRecommendationResponse(LocalDate date, String mealType, String mealTypeLabel,
                                             int budgetCents, String budgetText, boolean feasible, String message,
                                             List<String> missingGroups, List<String> missingLabels,
                                             List<MealComboView> combos, List<MealItemView> availableItems,
                                             List<String> excludedReasons, List<String> notices) {
    }

    public record MealSwapRequest(LocalDate date, String mealType, Integer budgetCents, List<String> allergens,
                                  List<String> avoidDishCodes, List<Long> lockedOfferIds, Long replaceOfferId) {
    }

    public record MealSwapResponse(boolean feasible, String message, MealComboView combo, List<String> reasons,
                                   List<String> excludedReasons, List<String> notices) {
    }

    public record MealSelectionRequest(LocalDate date, String mealType, List<Long> offerIds) {
    }

    /** 营养查询请求：offerIds（食堂在售供应，1~4 道）与 foodText（自由输入，最多 8 项、120 字，可写份量如「米饭一碗」）二选一。 */
    public record NutritionEstimateRequest(List<Long> offerIds, String foodText) {
    }

    /** 单条食物营养查询结果；source 为 DISH（菜品档案）/ LIBRARY（食物营养库）/ MODEL（大模型估算）/ UNKNOWN（未收录）。 */
    public record NutritionItemView(String name, Double proteinG, Double fatG, boolean known, Double energyKcal,
                                    Double carbG, Double sodiumMg, Double grams, String matchedName, String source,
                                    String sourceLabel, List<String> allergens, List<String> allergenLabels,
                                    boolean allergenInfoComplete) {
    }

    public record NutritionEstimateResponse(String mode, List<NutritionItemView> items, double totalProteinG,
                                            double totalFatG, String source, String modelName, String fallbackReason,
                                            String fallbackDetail, int durationMs, String promptVersion,
                                            List<String> notices, double totalEnergyKcal, double totalCarbG,
                                            Double totalSodiumMg) {
    }

    public record DishRequest(String code, String name, String stall, String foodGroup, List<String> groupMapping,
                              String ingredients, List<String> allergens, Boolean allergenInfoComplete,
                              String crossContact, Integer servingSizeG, BigDecimal energyKcal, BigDecimal proteinG,
                              BigDecimal fatG, BigDecimal carbG, BigDecimal sodiumMg, Boolean enabled,
                              Integer expectedLockVersion) {
    }

    public record MealOfferRequest(Long dishId, LocalDate offerDate, String mealType, String stall,
                                   Integer priceCents, String status, Boolean reverify, Integer expectedLockVersion) {
    }
}