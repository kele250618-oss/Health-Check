package com.healthcheck.controller;

import com.healthcheck.dto.AdminAnalyticsResponse;
import com.healthcheck.dto.AdminTeacherWorkloadResponse;
import com.healthcheck.dto.AnalyticsResponse;
import com.healthcheck.service.AnalyticsService;
import com.healthcheck.service.TeacherWorkloadService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/analytics")
@RequiredArgsConstructor
public class AnalyticsController {

    private final AnalyticsService analyticsService;
    private final TeacherWorkloadService teacherWorkloadService;

    /**
     * 教师班级/批次分析。管理员以教学视角访问时同样经过班级授权与小样本抑制。
     */
    @GetMapping("/teacher/batches/{batchId}")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public AnalyticsResponse teacherBatch(@PathVariable Long batchId) {
        return analyticsService.teacherBatch(batchId);
    }

    /**
     * 管理员全局治理视角。ruleSetId 为空时选择当前使用最多的规则版本；
     * 每个班级取所选规则版本下最新批次。
     */
    @GetMapping("/admin/overview")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminAnalyticsResponse adminOverview(
            @RequestParam(required = false) Long ruleSetId,
            @RequestParam(required = false) String term,
            @RequestParam(required = false) Long classId,
            @RequestParam(required = false, defaultValue = "CLASS") String dimension) {
        return analyticsService.adminOverview(ruleSetId, term, classId, dimension);
    }

    /**
     * FR-08 管理员体测组织进度与教师工作量。只读聚合，term 为空表示全部学期。
     */
    @GetMapping("/admin/teacher-workload")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminTeacherWorkloadResponse adminTeacherWorkload(
            @RequestParam(required = false) String term) {
        return teacherWorkloadService.teacherWorkload(term);
    }
}
