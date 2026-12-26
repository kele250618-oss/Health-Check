package com.healthcheck.growth.controller;

import com.healthcheck.growth.domain.Dish;
import com.healthcheck.growth.domain.ExerciseTemplate;
import com.healthcheck.growth.domain.MealOffer;
import com.healthcheck.growth.dto.FoodDtos;
import com.healthcheck.growth.dto.MealDtos;
import com.healthcheck.growth.dto.TemplateDtos;
import com.healthcheck.growth.service.FoodLibraryService;
import com.healthcheck.growth.service.GrowthAccessService;
import com.healthcheck.growth.service.GrowthMealService;
import com.healthcheck.growth.service.GrowthTemplateService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/**
 * 管理员端：训练模板录入/修改/提交（启用由教师端审核），食堂菜品与供应维护，通用食物营养库维护与大模型检索。
 */
@RestController
@RequestMapping("/api/v1/growth/admin")
@RequiredArgsConstructor
public class GrowthAdminController {

    private final GrowthAccessService accessService;
    private final GrowthTemplateService templateService;
    private final GrowthMealService mealService;
    private final FoodLibraryService foodLibraryService;

    // ---------------- 模板
    @GetMapping("/templates")
    public List<ExerciseTemplate> templates(@RequestParam(required = false) String status) {
        return templateService.list(accessService.requireStaff(), status);
    }

    @PostMapping("/templates")
    public ExerciseTemplate createTemplate(@RequestBody TemplateDtos.TemplateRequest request) {
        return templateService.create(accessService.requireStaff(), request);
    }

    @PutMapping("/templates/{id}")
    public ExerciseTemplate updateTemplate(@PathVariable Long id, @RequestBody TemplateDtos.TemplateRequest request) {
        return templateService.update(accessService.requireStaff(), id, request);
    }

    @PostMapping("/templates/{id}/submit")
    public ExerciseTemplate submitTemplate(@PathVariable Long id,
                                           @RequestBody(required = false) TemplateDtos.TemplateActionRequest request) {
        return templateService.submit(accessService.requireStaff(), id, request);
    }

    // ---------------- 菜品与供应
    @GetMapping("/dishes")
    public List<Dish> dishes() {
        return mealService.listDishes();
    }

    @PostMapping("/dishes")
    public Dish createDish(@RequestBody MealDtos.DishRequest request) {
        return mealService.createDish(accessService.requireStaff(), request);
    }

    @PutMapping("/dishes/{id}")
    public Dish updateDish(@PathVariable Long id, @RequestBody MealDtos.DishRequest request) {
        return mealService.updateDish(accessService.requireStaff(), id, request);
    }

    @GetMapping("/offers")
    public List<MealOffer> offers(@RequestParam(required = false) LocalDate date,
                                  @RequestParam(required = false) String mealType) {
        return mealService.listOffers(date, mealType);
    }

    @PostMapping("/offers")
    public MealOffer createOffer(@RequestBody MealDtos.MealOfferRequest request) {
        return mealService.createOffer(accessService.requireStaff(), request);
    }

    @PutMapping("/offers/{id}")
    public MealOffer updateOffer(@PathVariable Long id, @RequestBody MealDtos.MealOfferRequest request) {
        return mealService.updateOffer(accessService.requireStaff(), id, request);
    }

    // ---------------- 通用食物营养库（不限食堂）
    @GetMapping("/foods")
    public List<FoodDtos.FoodView> foods(@RequestParam(required = false) String keyword,
                                         @RequestParam(required = false) String category) {
        accessService.requireStaff();
        return foodLibraryService.list(keyword, category);
    }

    @PostMapping("/foods")
    public FoodDtos.FoodView createFood(@RequestBody FoodDtos.FoodRequest request) {
        return foodLibraryService.create(accessService.requireAdmin(), request);
    }

    @PutMapping("/foods/{id}")
    public FoodDtos.FoodView updateFood(@PathVariable Long id, @RequestBody FoodDtos.FoodRequest request) {
        return foodLibraryService.update(accessService.requireAdmin(), id, request);
    }

    /** 调用大模型检索食物营养成分草稿（不自动入库，管理员确认后通过 POST /foods 保存）。 */
    @PostMapping("/foods/llm-lookup")
    public FoodDtos.LlmLookupResponse llmLookupFoods(@RequestBody(required = false) FoodDtos.LlmLookupRequest request) {
        accessService.requireAdmin();
        return foodLibraryService.llmLookup(request);
    }
}