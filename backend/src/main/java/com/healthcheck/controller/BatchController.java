package com.healthcheck.controller;

import com.healthcheck.dto.*;
import com.healthcheck.service.BatchService;
import com.healthcheck.service.TestService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class BatchController {

    private final BatchService batchService;
    private final TestService testService;

    @GetMapping("/batches")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public List<BatchSummary> list() {
        return batchService.listAccessible();
    }

    @PostMapping("/classes/{classId}/batches")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public BatchDetail create(@PathVariable Long classId, @Valid @RequestBody BatchCreateRequest request) {
        return batchService.create(classId, request);
    }

    @GetMapping("/batches/{id}")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public BatchDetail detail(@PathVariable Long id) {
        return batchService.detail(id);
    }

    @PatchMapping("/batches/{id}/status")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public BatchDetail updateStatus(@PathVariable Long id, @Valid @RequestBody BatchStatusRequest request) {
        return batchService.updateStatus(id, request.status());
    }

    @GetMapping("/batches/{id}/roster")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public List<RosterRow> roster(@PathVariable Long id) {
        return batchService.roster(id);
    }

    @GetMapping("/batches/{id}/tests")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public List<TestListRow> tests(@PathVariable Long id,
                                   @RequestParam(required = false) String status,
                                   @RequestParam(required = false) String keyword) {
        return testService.listBatchTests(id, status, keyword);
    }

    @PostMapping("/batches/{id}/tests")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public TestDetailResponse createTest(@PathVariable Long id, @Valid @RequestBody TestCreateRequest request) {
        return testService.createTest(id, request);
    }
}
