package com.healthcheck.controller;

import com.healthcheck.dto.RuleSetDetail;
import com.healthcheck.dto.RuleSetRequest;
import com.healthcheck.dto.RuleSetSummary;
import com.healthcheck.dto.RuleValidationResponse;
import com.healthcheck.service.RuleSetService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class RuleSetController {

    private final RuleSetService ruleSetService;

    @GetMapping("/rule-sets")
    public List<RuleSetSummary> list(@RequestParam(defaultValue = "false") boolean enabledOnly) {
        return ruleSetService.list(enabledOnly);
    }

    @GetMapping("/rule-sets/{id}")
    public RuleSetDetail detail(@PathVariable Long id) {
        return ruleSetService.detail(id);
    }

    @GetMapping("/admin/rule-sets/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public RuleSetDetail adminDetail(@PathVariable Long id) {
        return ruleSetService.adminDetail(id);
    }

    @PostMapping("/admin/rule-sets")
    @PreAuthorize("hasRole('ADMIN')")
    public RuleSetDetail create(@Valid @RequestBody RuleSetRequest request) {
        return ruleSetService.create(request);
    }

    @PutMapping("/admin/rule-sets/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public RuleSetDetail update(@PathVariable Long id, @Valid @RequestBody RuleSetRequest request) {
        return ruleSetService.update(id, request);
    }

    @PostMapping("/admin/rule-sets/{id}/validate")
    @PreAuthorize("hasRole('ADMIN')")
    public RuleValidationResponse validate(@PathVariable Long id) {
        return ruleSetService.validate(id);
    }

    @PostMapping("/admin/rule-sets/{id}/publish")
    @PreAuthorize("hasRole('ADMIN')")
    public RuleSetDetail publish(@PathVariable Long id) {
        return ruleSetService.publish(id);
    }

    @PostMapping("/admin/rule-sets/{id}/clone")
    @PreAuthorize("hasRole('ADMIN')")
    public RuleSetDetail cloneAsNewVersion(@PathVariable Long id) {
        return ruleSetService.cloneAsNewVersion(id);
    }
}
