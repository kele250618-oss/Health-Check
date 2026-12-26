package com.healthcheck.controller;

import com.healthcheck.dto.AuditLogView;
import com.healthcheck.dto.DashboardResponse;
import com.healthcheck.mapper.AuditMapper;
import com.healthcheck.service.AccessService;
import com.healthcheck.service.DashboardService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class DashboardController {

    private final DashboardService dashboardService;
    private final AuditMapper auditMapper;
    private final AccessService accessService;

    @GetMapping("/dashboard")
    public DashboardResponse dashboard() {
        return dashboardService.summary();
    }

    @GetMapping("/admin/audit")
    @PreAuthorize("hasRole('ADMIN')")
    public List<AuditLogView> audit(@RequestParam(defaultValue = "100") int limit) {
        accessService.requireAdmin();
        int safeLimit = Math.max(1, Math.min(limit, 300));
        return auditMapper.findRecent(safeLimit);
    }
}
