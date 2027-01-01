package com.healthcheck.growth.controller;

import com.healthcheck.growth.dto.*;
import com.healthcheck.growth.service.*;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * 学生本人端：分用途授权、体质画像与情景模拟、训练计划/打卡/调整、食堂搭配、周报。
 * 角色与功能开关校验在 service 层统一完成（服务端同样受 GROWTH_ENABLED 约束）。
 */
@RestController
@RequestMapping("/api/v1/growth/me")
@RequiredArgsConstructor
public class GrowthStudentController {

    private final GrowthAccessService accessService;
    private final GrowthProfileService profileService;
    private final GrowthPlanService planService;
    private final GrowthLogService logService;
    private final GrowthAdjustmentService adjustmentService;
    private final GrowthMealService mealService;
    private final NutritionEstimateService nutritionEstimateService;
    private final GrowthReviewService reviewService;

    private SecurityUser me() {
        return accessService.requireStudent();
    }

    // ---------------- 授权
    @GetMapping("/consents")
    public List<ConsentDtos.ConsentView> consents() {
        accessService.requireEnabled();
        SecurityUser user = accessService.requireStudent();
        return accessService.consentViews(user.getId());
    }

    @PostMapping("/consents/{purpose}/grant")
    public ConsentDtos.ConsentView grant(@PathVariable String purpose, @RequestBody(required = false) ConsentDtos.ConsentRequest request) {
        accessService.requireEnabled();
        SecurityUser user = accessService.requireStudent();
        return accessService.grantConsent(user, purpose, request == null ? null : request.version());
    }

    @PostMapping("/consents/{purpose}/withdraw")
    public ConsentDtos.ConsentView withdraw(@PathVariable String purpose) {
        accessService.requireEnabled();
        SecurityUser user = accessService.requireStudent();
        return accessService.withdrawConsent(user, purpose);
    }

    // ---------------- 画像
    @GetMapping("/profile")
    public ProfileDtos.ProfileResponse profile(@RequestParam(required = false) Long testId) {
        accessService.requireEnabled();
        return profileService.buildProfile(accessService.requireStudent(), testId);
    }

    @PostMapping("/profile/simulate")
    public ProfileDtos.SimulationResponse simulate(@RequestBody ProfileDtos.SimulationRequest request) {
        accessService.requireEnabled();
        return profileService.simulate(accessService.requireStudent(), request);
    }

    // ---------------- 训练计划
    @PostMapping("/plans/preview")
    public PlanDtos.PlanPreviewResponse preview(@RequestBody PlanDtos.PlanPreviewRequest request) {
        accessService.requireEnabled();
        return planService.preview(me(), request);
    }

    @PostMapping("/plans/confirm")
    public PlanDtos.PlanView confirm(@RequestBody PlanDtos.PlanConfirmRequest request) {
        accessService.requireEnabled();
        return planService.confirm(me(), request);
    }

    @GetMapping("/plans/current")
    public ResponseEntity<PlanDtos.PlanView> current(@RequestParam(required = false) Long planId) {
        accessService.requireEnabled();
        PlanDtos.PlanView view = planService.current(me(), planId);
        return view == null ? ResponseEntity.noContent().build() : ResponseEntity.ok(view);
    }

    @GetMapping("/plans/history")
    public List<PlanDtos.PlanHistoryItem> history() {
        accessService.requireEnabled();
        return planService.history(me());
    }

    @GetMapping("/plans/calendar")
    public List<PlanDtos.SessionView> calendar(@RequestParam(required = false) LocalDate from,
                                               @RequestParam(required = false) LocalDate to) {
        accessService.requireEnabled();
        return planService.calendar(me(), from, to);
    }

    @PostMapping("/plans/{planId}/pause")
    public PlanDtos.PlanView pause(@PathVariable Long planId, @RequestBody(required = false) LogDtos.PauseRequest request) {
        accessService.requireEnabled();
        return planService.pause(me(), planId, request);
    }

    @PostMapping("/plans/{planId}/resume-request")
    public LogDtos.AdjustmentView requestResume(@PathVariable Long planId, @RequestBody(required = false) LogDtos.ResumeRequest request) {
        accessService.requireEnabled();
        return planService.requestResume(me(), planId, request);
    }

    @PostMapping("/plans/{planId}/adjustments")
    public LogDtos.AdjustmentView adjust(@PathVariable Long planId, @RequestBody LogDtos.AdjustmentRequest request) {
        accessService.requireEnabled();
        return adjustmentService.studentAdjust(me(), planId, request);
    }

    @PostMapping("/sessions/{sessionId}/log")
    public LogDtos.LogResponse log(@PathVariable Long sessionId, @RequestBody LogDtos.LogRequest request) {
        accessService.requireEnabled();
        return logService.submitLog(me(), sessionId, request);
    }

    @PostMapping("/sessions/{sessionId}/reschedule")
    public PlanDtos.SessionView reschedule(@PathVariable Long sessionId, @RequestBody PlanDtos.RescheduleRequest request) {
        accessService.requireEnabled();
        return planService.reschedule(me(), sessionId, request);
    }

    // ---------------- 食堂搭配
    @PostMapping("/meals/recommend")
    public MealDtos.MealRecommendationResponse recommend(@RequestBody MealDtos.MealQueryRequest request) {
        accessService.requireEnabled();
        return mealService.recommend(me(), request);
    }

    @PostMapping("/meals/swap")
    public MealDtos.MealSwapResponse swap(@RequestBody MealDtos.MealSwapRequest request) {
        accessService.requireEnabled();
        return mealService.swap(me(), request);
    }

    @PostMapping("/meals/selections")
    public Map<String, Object> select(@RequestBody MealDtos.MealSelectionRequest request) {
        accessService.requireEnabled();
        return mealService.select(me(), request);
    }

    @PostMapping({"/meals/nutrition/estimate", "/nutrition/lookup"})
    public MealDtos.NutritionEstimateResponse nutritionEstimate(@RequestBody(required = false) MealDtos.NutritionEstimateRequest request) {
        accessService.requireEnabled();
        return nutritionEstimateService.estimate(me(), request);
    }

    /** 浏览启用中的食物营养库（校外/外卖/自选食物组合用，仅返回启用记录）。 */
    @GetMapping("/nutrition/foods")
    public List<FoodDtos.FoodView> nutritionFoods(@RequestParam(required = false) String keyword,
                                                  @RequestParam(required = false) String category) {
        return nutritionEstimateService.listEnabledFoods(me(), keyword, category);
    }

    // ---------------- 周报
    @GetMapping("/reviews")
    public ReviewDtos.WeeklyResponse weekly(@RequestParam(required = false) LocalDate weekStart) {
        accessService.requireEnabled();
        return reviewService.weekly(me(), weekStart);
    }

    @PostMapping("/reviews/generate")
    public ReviewDtos.WeeklyResponse generate(@RequestBody(required = false) ReviewDtos.ReviewGenerateRequest request) {
        accessService.requireEnabled();
        return reviewService.generation(me(), request);
    }

    @GetMapping("/reviews/history")
    public List<ReviewDtos.ReviewView> reviewHistory() {
        accessService.requireEnabled();
        return reviewService.listMine(me());
    }

    @PostMapping("/reviews/{reviewId}/revoke")
    public ReviewDtos.ReviewView revoke(@PathVariable Long reviewId) {
        accessService.requireEnabled();
        return reviewService.revokeMine(me(), reviewId);
    }
}