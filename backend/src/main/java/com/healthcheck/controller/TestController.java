package com.healthcheck.controller;

import com.healthcheck.dto.*;
import com.healthcheck.service.ReportService;
import com.healthcheck.service.TestQueryService;
import com.healthcheck.service.TestService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/tests")
@PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
@RequiredArgsConstructor
public class TestController {

    private final TestService testService;
    private final TestQueryService testQueryService;
    private final ReportService reportService;

    @GetMapping("/{id}")
    public TestDetailResponse detail(@PathVariable Long id) {
        return testQueryService.getStaffDetail(id);
    }

    @PutMapping("/{id}/results")
    public TestDetailResponse updateResults(@PathVariable Long id, @Valid @RequestBody UpdateResultsRequest request) {
        return testService.updateResults(id, request);
    }

    @PostMapping("/{id}/score")
    public TestDetailResponse score(@PathVariable Long id) {
        return testService.score(id);
    }

    @PostMapping("/{id}/reports")
    public ReportTaskResponse createReport(@PathVariable Long id) {
        return reportService.createReportTask(id);
    }

    @PostMapping("/{id}/review")
    public TestDetailResponse review(@PathVariable Long id, @Valid @RequestBody(required = false) ReviewRequest request) {
        return testService.review(id, request);
    }

    @PostMapping("/{id}/publish")
    public TestDetailResponse publish(@PathVariable Long id, @Valid @RequestBody(required = false) PublishRequest request) {
        return testService.publish(id, request);
    }

    @PostMapping("/{id}/revisions")
    public TestDetailResponse createRevision(@PathVariable Long id, @Valid @RequestBody RevisionRequest request) {
        return testService.createRevision(id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteDraft(@PathVariable Long id) {
        testService.deleteDraft(id);
        return ResponseEntity.noContent().build();
    }
}
