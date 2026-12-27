package com.healthcheck.controller;

import com.healthcheck.dto.ScoreAppealAcceptResponse;
import com.healthcheck.dto.ScoreAppealResolveRequest;
import com.healthcheck.dto.ScoreAppealStaffView;
import com.healthcheck.dto.ScoreAppealView;
import com.healthcheck.service.ScoreAppealService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** EXAM-03 教师/管理员端：批次申诉列表、驳回与受理并创建更正修订。 */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ScoreAppealStaffController {

    private final ScoreAppealService scoreAppealService;

    @GetMapping("/batches/{batchId}/score-appeals")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public List<ScoreAppealStaffView> listByBatch(@PathVariable Long batchId,
                                                  @RequestParam(required = false) String status,
                                                  @RequestParam(required = false) String keyword) {
        return scoreAppealService.listByBatch(batchId, status, keyword);
    }

    @PostMapping("/score-appeals/{id}/reject")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public ScoreAppealView reject(@PathVariable Long id,
                                  @Valid @RequestBody ScoreAppealResolveRequest request) {
        return scoreAppealService.reject(id, request);
    }

    @PostMapping("/score-appeals/{id}/accept")
    @PreAuthorize("hasAnyRole('TEACHER','ADMIN')")
    public ScoreAppealAcceptResponse accept(@PathVariable Long id,
                                            @Valid @RequestBody ScoreAppealResolveRequest request) {
        return scoreAppealService.accept(id, request);
    }
}
