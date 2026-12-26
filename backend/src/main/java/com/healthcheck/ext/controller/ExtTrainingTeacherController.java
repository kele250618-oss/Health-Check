package com.healthcheck.ext.controller;

import com.healthcheck.ext.service.ExtTrainingService;
import com.healthcheck.ext.service.ExtTrainingService.PrescriptionView;
import com.healthcheck.ext.service.ExtTrainingService.ReviewRequest;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/ext/teachers/prescriptions")
public class ExtTrainingTeacherController {

    private final ExtTrainingService trainingService;

    public ExtTrainingTeacherController(ExtTrainingService trainingService) {
        this.trainingService = trainingService;
    }

    @GetMapping
    public List<PrescriptionView> list(@RequestParam(required = false) String state) {
        return trainingService.listForStaff(state);
    }

    @GetMapping("/{id}")
    public PrescriptionView get(@PathVariable Long id) {
        return trainingService.getForStaff(id);
    }

    @PostMapping("/{id}/review")
    public PrescriptionView review(@PathVariable Long id, @RequestBody ReviewRequest request) {
        return trainingService.review(id, request);
    }
}