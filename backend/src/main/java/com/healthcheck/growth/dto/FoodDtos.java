package com.healthcheck.growth.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public final class FoodDtos {

    private FoodDtos() {
    }

    /** 常见份量选项（如：碗 → 450 克），用于把「一碗」折算为克数。 */
    public record ServingOption(String label, Integer grams) {
    }

    public record FoodView(Long id, String name, List<String> aliases, String category, String categoryLabel,
                           BigDecimal energyKcal100g, BigDecimal proteinG100g, BigDecimal fatG100g,
                           BigDecimal carbG100g, BigDecimal sodiumMg100g, Integer defaultServingG, String servingLabel,
                           List<ServingOption> servings, List<String> allergens, List<String> allergenLabels,
                           boolean allergenInfoComplete, String source, String sourceLabel, String modelName,
                           boolean enabled, Integer lockVersion, LocalDateTime createdAt, LocalDateTime updatedAt) {
    }

    /** 新建 / 修改食物营养库条目。营养值均为每 100 克口径。 */
    public record FoodRequest(String name, List<String> aliases, String category, BigDecimal energyKcal100g,
                              BigDecimal proteinG100g, BigDecimal fatG100g, BigDecimal carbG100g,
                              BigDecimal sodiumMg100g, Integer defaultServingG, String servingLabel,
                              List<ServingOption> servings, List<String> allergens, Boolean allergenInfoComplete,
                              Boolean enabled, String source, String modelName, Integer expectedLockVersion) {
    }

    /** 管理员调用大模型检索食物：一次 1~5 个食物名称。 */
    public record LlmLookupRequest(List<String> names) {
    }

    /** 大模型检索出的食物草稿：管理员确认或修改后再入库（不自动写入）。 */
    public record FoodDraft(String name, List<String> aliases, String category, BigDecimal energyKcal100g,
                            BigDecimal proteinG100g, BigDecimal fatG100g, BigDecimal carbG100g,
                            BigDecimal sodiumMg100g, Integer defaultServingG, String servingLabel,
                            List<ServingOption> servings, List<String> allergens, Boolean allergenInfoComplete,
                            String note) {
    }

    public record LlmLookupResponse(String modelName, String provider, long durationMs, List<FoodDraft> items) {
    }
}