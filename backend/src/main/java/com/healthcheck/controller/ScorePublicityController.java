package com.healthcheck.controller;

import com.healthcheck.dto.ScoreAppealCreateRequest;
import com.healthcheck.dto.ScoreAppealView;
import com.healthcheck.dto.ScorePublicityView;
import com.healthcheck.service.ScoreAppealService;
import com.healthcheck.service.ScorePublicityService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** EXAM-03 学生端：本人成绩确认、公示状态与申诉提交/撤回；仅 STUDENT。 */
@RestController
@RequestMapping("/api/v1/me")
@PreAuthorize("hasRole('STUDENT')")
@RequiredArgsConstructor
public class ScorePublicityController {

    private final ScorePublicityService scorePublicityService;
    private final ScoreAppealService scoreAppealService;

    @GetMapping("/score-publicity")
    public List<ScorePublicityView> listMyScorePublicity() {
        return scorePublicityService.listMine();
    }

    @PostMapping("/tests/{id}/confirmation")
    public ScorePublicityView confirm(@PathVariable Long id) {
        return scorePublicityService.confirm(id);
    }

    @PostMapping("/tests/{id}/appeals")
    public ScoreAppealView submitAppeal(@PathVariable Long id,
                                        @Valid @RequestBody ScoreAppealCreateRequest request) {
        return scoreAppealService.submit(id, request);
    }

    @PostMapping("/score-appeals/{id}/withdraw")
    public ScoreAppealView withdrawAppeal(@PathVariable Long id) {
        return scoreAppealService.withdraw(id);
    }
}
