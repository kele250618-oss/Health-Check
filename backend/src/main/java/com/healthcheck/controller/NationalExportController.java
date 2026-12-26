package com.healthcheck.controller;

import com.healthcheck.dto.NationalExportResponse;
import com.healthcheck.service.NationalExportService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 国标上报样例导出（EXAM-05 样例部分）：仅管理员；返回 CSV 文本与校验告警，不做官方平台对接。 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class NationalExportController {

    private final NationalExportService nationalExportService;

    @GetMapping("/admin/batches/{batchId}/national-export")
    @PreAuthorize("hasRole('ADMIN')")
    public NationalExportResponse export(@PathVariable Long batchId) {
        return nationalExportService.export(batchId);
    }
}
