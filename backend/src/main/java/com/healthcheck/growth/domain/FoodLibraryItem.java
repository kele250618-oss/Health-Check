package com.healthcheck.growth.domain;

import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;

/**
 * 通用食物营养库条目（后台维护，可按 100 克标准营养成分表口径折算常见份量）。
 */
@Data
public class FoodLibraryItem {
    private Long id;
    private String name;
    /** 逗号分隔的别名，用于自由文本匹配（如：兰州拉面、牛肉拉面）。 */
    private String aliases;
    private String category;
    private BigDecimal energyKcal100g;
    private BigDecimal proteinG100g;
    private BigDecimal fatG100g;
    private BigDecimal carbG100g;
    private BigDecimal sodiumMg100g;
    private Integer defaultServingG;
    private String servingLabel;
    /** JSON 数组：[{"label":"碗","grams":450}]，可空。 */
    private String servingsJson;
    private String allergens;
    private Boolean allergenInfoComplete;
    /** SEED / ADMIN / LLM */
    private String source;
    private String modelName;
    private Boolean enabled;
    private Integer lockVersion;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}