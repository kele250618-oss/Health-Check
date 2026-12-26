package com.healthcheck.growth.controller;

import com.healthcheck.growth.domain.ExerciseTemplate;
import com.healthcheck.growth.dto.LogDtos;
import com.healthcheck.growth.dto.ReviewDtos;
import com.healthcheck.growth.dto.TemplateDtos;
import com.healthcheck.growth.service.*;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

/**
 * 教师/管理员端：调整申请审核（含暂停后恢复确认）、周报复核、班级成长汇总、模板审核与下架。
 */
@RestController
@RequestMapping("/api/v1/growth/teacher")
@RequiredArgsConstructor
public class GrowthTeacherController {

    private final GrowthAccessService accessService;
    private final GrowthAdjustmentService adjustmentService;
    private final GrowthReviewService reviewService;
    private final GrowthTemplateService templateService;

    public record WeeklyReviewDecision(String decision, String comment) {
    }

    @GetMapping("/adjustments")
    public LogDtos.AdjustmentListResponse adjustments(@RequestParam Long classId,
                                                      @RequestParam(required = false) String status) {
        return new LogDtos.AdjustmentListResponse(adjustmentService.teacherList(accessService.requireStaff(), classId, status));
    }

    @PostMapping("/adjustments/{id}/review")
    public LogDtos.AdjustmentView reviewAdjustment(@PathVariable Long id,
                                                   @RequestBody LogDtos.AdjustmentReviewRequest request) {
        return adjustmentService.teacherReview(accessService.requireStaff(), id, request);
    }

    @GetMapping("/reviews")
    public List<ReviewDtos.ReviewView> reviews(@RequestParam Long classId,
                                               @RequestParam(required = false) String status) {
        return reviewService.teacherList(accessService.requireStaff(), classId, status);
    }

    @PostMapping("/reviews/{id}/review")
    public ReviewDtos.ReviewView reviewWeekly(@PathVariable Long id, @RequestBody WeeklyReviewDecision request) {
        return reviewService.teacherReview(accessService.requireStaff(), id,
                request == null ? null : request.decision(), request == null ? null : request.comment());
    }

    @GetMapping("/classes/{classId}/growth-summary")
    public ReviewDtos.TeacherClassGrowthResponse classSummary(@PathVariable Long classId,
                                                              @RequestParam(required = false) LocalDate weekStart) {
        return reviewService.classGrowth(accessService.requireStaff(), classId, weekStart);
    }

    @GetMapping("/templates")
    public List<ExerciseTemplate> templates(@RequestParam(required = false) String status) {
        return templateService.list(accessService.requireStaff(), status);
    }

    @PostMapping("/templates/{id}/review")
    public ExerciseTemplate reviewTemplate(@PathVariable Long id, @RequestBody TemplateDtos.TemplateReviewRequest request) {
        return templateService.review(accessService.requireStaff(), id, request);
    }

    @PostMapping("/templates/{id}/disable")
    public ExerciseTemplate disableTemplate(@PathVariable Long id,
                                            @RequestBody(required = false) TemplateDtos.TemplateActionRequest request) {
        return templateService.disable(accessService.requireStaff(), id, request);
    }
}