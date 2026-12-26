package com.healthcheck.controller;

import com.healthcheck.dto.ExemptionApplyRequest;
import com.healthcheck.dto.ExemptionReviewRequest;
import com.healthcheck.dto.ExemptionView;
import com.healthcheck.service.ExemptionService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ExemptionController {

    private final ExemptionService exemptionService;

    @PostMapping("/batches/{batchId}/exemptions")
    public ExemptionView apply(@PathVariable Long batchId, @Valid @RequestBody ExemptionApplyRequest request) {
        return exemptionService.apply(batchId, request);
    }

    @GetMapping("/batches/{batchId}/exemptions")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public List<ExemptionView> listByBatch(@PathVariable Long batchId, @RequestParam(required = false) String status) {
        return exemptionService.listByBatch(batchId, status);
    }

    @PostMapping("/exemptions/{id}/review")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public ExemptionView review(@PathVariable Long id, @Valid @RequestBody ExemptionReviewRequest request) {
        return exemptionService.review(id, request);
    }

    @GetMapping("/admin/exemptions")
    @PreAuthorize("hasRole('ADMIN')")
    public List<ExemptionView> listAll(@RequestParam(required = false) String status) {
        return exemptionService.listAll(status);
    }
}
