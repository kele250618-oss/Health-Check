package com.healthcheck.growth.controller;

import com.healthcheck.common.ApiException;
import com.healthcheck.growth.dto.ConsentDtos;
import com.healthcheck.growth.service.GrowthAccessService;
import com.healthcheck.growth.service.GrowthLabels;
import com.healthcheck.report.ModelRouteRegistry;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import com.healthcheck.service.AccessService;
import com.healthcheck.service.AuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 综合提升平台公共状态与字典：所有已登录角色均可读取自身功能开关状态与当前模型路由只读状态；
 * 全局模型路由切换已收紧为仅系统管理员（ADMIN）可执行，并写入审计日志（Slice 2 将升级为 DB 持久化配置与熔断路由）。
 */
@RestController
@RequestMapping("/api/v1/growth")
@RequiredArgsConstructor
public class GrowthCommonController {

    private final GrowthAccessService accessService;
    private final AccessService coreAccessService;
    private final AuditService auditService;
    private final ModelRouteRegistry modelRouteRegistry;

    @GetMapping("/status")
    public ConsentDtos.GrowthStatusResponse status() {
        return accessService.status(SecurityUtils.requireUser());
    }

    @GetMapping("/labels")
    public Map<String, Object> labels() {
        accessService.requireEnabled();
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("purposes", GrowthLabels.PURPOSE_LABELS);
        map.put("dimensions", GrowthLabels.DIMENSION_LABELS);
        map.put("directions", GrowthLabels.DIRECTION_LABELS);
        map.put("slots", GrowthLabels.SLOT_LABELS);
        map.put("slotTimes", GrowthLabels.SLOT_TIMES);
        map.put("venues", GrowthLabels.VENUE_LABELS);
        map.put("equipment", GrowthLabels.EQUIPMENT_LABELS);
        map.put("planStatuses", GrowthLabels.PLAN_STATUS_LABELS);
        map.put("freezeReasons", GrowthLabels.FREEZE_REASON_TEXT);
        map.put("pauseReasons", GrowthLabels.PAUSE_REASON_LABELS);
        map.put("outcomes", GrowthLabels.OUTCOME_LABELS);
        map.put("adjustmentTypes", GrowthLabels.ADJUSTMENT_TYPE_LABELS);
        map.put("adjustmentStatuses", GrowthLabels.ADJUSTMENT_STATUS_LABELS);
        map.put("reviewStatuses", GrowthLabels.REVIEW_STATUS_LABELS);
        map.put("foodGroups", GrowthLabels.FOOD_GROUP_LABELS);
        map.put("allergens", GrowthLabels.ALLERGEN_LABELS);
        map.put("mealTypes", GrowthLabels.MEAL_TYPE_LABELS);
        map.put("crossContact", GrowthLabels.CROSS_CONTACT_LABELS);
        map.put("foodCategories", GrowthLabels.FOOD_CATEGORY_LABELS);
        map.put("foodSources", GrowthLabels.FOOD_SOURCE_LABELS);
        map.put("nutritionItemSources", GrowthLabels.NUTRITION_ITEM_SOURCE_LABELS);
        return map;
    }

    /** 当前模型路由状态：自动路由 / 手动指定、当前生效模型顺序与可选模型列表（不含任何密钥）。 */
    @GetMapping("/ai/model")
    public ModelRouteRegistry.StateView modelRoute() {
        accessService.requireEnabled();
        SecurityUtils.requireUser();
        return modelRouteRegistry.state();
    }

    /** 手动热切换模型（仅 ADMIN）：key 为选项中的模型 key；传 "auto" 恢复自动路由。立即生效并记录审计日志。 */
    @PostMapping("/ai/model")
    public ModelRouteRegistry.StateView switchModelRoute(@RequestBody(required = false) Map<String, Object> body) {
        accessService.requireEnabled();
        coreAccessService.requireAdmin();
        SecurityUser admin = SecurityUtils.requireUser();
        Object raw = body == null ? null : body.get("key");
        if (raw == null || String.valueOf(raw).isBlank()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少要切换的模型 key（传 auto 可恢复自动路由）");
        }
        String targetKey = String.valueOf(raw).trim();
        try {
            ModelRouteRegistry.StateView prev = modelRouteRegistry.state();
            ModelRouteRegistry.StateView next = modelRouteRegistry.switchTo(targetKey);
            String fromLabel = prev.selectedKey() == null ? "auto" : prev.selectedKey();
            String toLabel = next.selectedKey() == null ? "auto" : next.selectedKey();
            auditService.log(admin.getId(), "MODEL_ROUTE_SWITCH", "model_route", null,
                    "mode=" + next.mode() + "; from=" + fromLabel + "; to=" + toLabel);
            return next;
        } catch (IllegalArgumentException ex) {
            throw ApiException.unprocessable("MODEL_ROUTE_UNAVAILABLE", ex.getMessage());
        }
    }
}