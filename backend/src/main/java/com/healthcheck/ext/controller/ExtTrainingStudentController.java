package com.healthcheck.ext.controller;

import com.healthcheck.ext.service.ExtTrainingService;
import com.healthcheck.ext.service.ExtTrainingService.CreateRequest;
import com.healthcheck.ext.service.ExtTrainingService.PrescriptionView;
import com.healthcheck.ext.service.ExtTrainingService.TimelineEvent;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/ext/students/me/prescriptions")
public class ExtTrainingStudentController {

    private final ExtTrainingService trainingService;

    public ExtTrainingStudentController(ExtTrainingService trainingService) {
        this.trainingService = trainingService;
    }

    @PostMapping
    public PrescriptionView create(@RequestBody CreateRequest request) {
        return trainingService.create(request);
    }

    @GetMapping
    public List<PrescriptionView> listMine() {
        return trainingService.listMine();
    }

    @GetMapping("/{id}")
    public PrescriptionView getMine(@PathVariable Long id) {
        return trainingService.getMine(id);
    }

    @PostMapping("/{id}/submit")
    public PrescriptionView submit(@PathVariable Long id) {
        return trainingService.submit(id);
    }

    /** 只读审批时间轴：仅处方归属学生本人可见。 */
    @GetMapping("/{id}/timeline")
    public List<TimelineEvent> timeline(@PathVariable Long id) {
        return trainingService.timelineMine(id);
    }
}