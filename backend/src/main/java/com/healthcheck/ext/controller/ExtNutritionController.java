package com.healthcheck.ext.controller;

import com.healthcheck.ext.service.ExtNutritionService;
import com.healthcheck.ext.service.ExtNutritionService.LatestView;
import com.healthcheck.ext.service.ExtNutritionService.NutritionView;
import com.healthcheck.ext.service.ExtNutritionService.Request;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/ext/students/me/nutrition")
public class ExtNutritionController {

    private final ExtNutritionService nutritionService;

    public ExtNutritionController(ExtNutritionService nutritionService) {
        this.nutritionService = nutritionService;
    }

    @PostMapping
    public NutritionView generate(@RequestBody Request request) {
        return nutritionService.generate(request);
    }

    @GetMapping
    public LatestView latest(@RequestParam(required = false) Long testId) {
        return nutritionService.getLatest(testId);
    }

    @GetMapping("/history")
    public List<NutritionView> history(@RequestParam(required = false) Long testId) {
        return nutritionService.history(testId);
    }
}