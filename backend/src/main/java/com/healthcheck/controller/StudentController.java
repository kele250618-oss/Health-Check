package com.healthcheck.controller;

import com.healthcheck.dto.*;
import com.healthcheck.service.ExemptionService;
import com.healthcheck.service.StudentService;
import com.healthcheck.service.TestQueryService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/me")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
public class StudentController {

    private final StudentService studentService;
    private final TestQueryService testQueryService;
    private final ExemptionService exemptionService;

    @GetMapping("/tests")
    public List<MyTestSummary> myTests() {
        return studentService.myTests();
    }

    @GetMapping("/tests/{id}")
    public StudentTestDetailResponse myTestDetail(@PathVariable Long id) {
        return studentService.myTestDetail(id);
    }

    @GetMapping("/comparison")
    public ComparisonResponse compare(@RequestParam Long baseTestId, @RequestParam Long otherTestId) {
        return testQueryService.compare(baseTestId, otherTestId);
    }

    @GetMapping("/trend")
    public TrendResponse trend(@RequestParam Long baseTestId) {
        return testQueryService.myTrend(baseTestId);
    }

    @GetMapping("/batches")
    public List<StudentBatchView> myBatches() {
        return studentService.myBatches();
    }

    @GetMapping("/exemptions")
    public List<ExemptionView> myExemptions() {
        return exemptionService.listByStudent();
    }
}
