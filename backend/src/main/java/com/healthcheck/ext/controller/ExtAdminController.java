package com.healthcheck.ext.controller;

import com.healthcheck.ext.domain.ExtFeatureFlag;
import com.healthcheck.ext.service.AmapVenueService;
import com.healthcheck.ext.service.ExtAccessService;
import com.healthcheck.ext.service.ExtAdminService;
import com.healthcheck.ext.service.ExtAssistantAdminService;
import com.healthcheck.ext.service.ExtAssistantAdminService.AssistantConfigUpdateRequest;
import com.healthcheck.ext.service.ExtAssistantAdminService.AssistantConfigView;

import com.healthcheck.ext.service.ExtFeatureFlagService;
import com.healthcheck.ext.service.ExtAdminService.ClearRouteRequest;
import com.healthcheck.ext.service.ExtAdminService.ConsoleState;
import com.healthcheck.ext.service.ExtAdminService.ProbeView;
import com.healthcheck.ext.service.ExtAdminService.ProviderRequest;
import com.healthcheck.ext.service.ExtAdminService.ProviderView;
import com.healthcheck.ext.service.ExtAdminService.SwitchRequest;
import com.healthcheck.ext.service.ExtAdminService.SwitchView;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AuditService;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 管理端「模型接入与切换控制台」接口；仅 ADMIN 角色且在超管白名单内的账号可操作。
 */
@RestController
@RequestMapping("/api/v1/ext/admin")
public class ExtAdminController {

    private final ExtAdminService adminService;
    private final ExtAssistantAdminService assistantAdminService;
    private final AmapVenueService venueService;
    private final ExtAccessService accessService;
    private final ExtFeatureFlagService featureFlagService;
    private final AuditService auditService;

    public ExtAdminController(ExtAdminService adminService, ExtAssistantAdminService assistantAdminService,
                              AmapVenueService venueService, ExtAccessService accessService,
                              ExtFeatureFlagService featureFlagService, AuditService auditService) {
        this.adminService = adminService;
        this.assistantAdminService = assistantAdminService;
        this.venueService = venueService;
        this.accessService = accessService;
        this.featureFlagService = featureFlagService;
        this.auditService = auditService;
    }

    @GetMapping("/console")
    public ConsoleState console(@RequestParam(defaultValue = "50") int limit) {
        accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return adminService.consoleState(limit);
    }

    @PostMapping("/providers")
    public ProviderView createProvider(@RequestBody ProviderRequest request) {
        SecurityUser actor = accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return adminService.createProvider(request, actor);
    }

    @PutMapping("/providers/{id}")
    public ProviderView updateProvider(@PathVariable Long id, @RequestBody ProviderRequest request) {
        SecurityUser actor = accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return adminService.updateProvider(id, request, actor);
    }

    @PostMapping("/providers/{id}/probe")
    public ProbeView probe(@PathVariable Long id) {
        SecurityUser actor = accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return adminService.probeProvider(id, actor);
    }

    @PostMapping("/providers/{id}/default")
    public ProviderView setDefault(@PathVariable Long id) {
        SecurityUser actor = accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return adminService.setDefaultProvider(id, actor);
    }

    @PostMapping("/routes/switch")
    public SwitchView manualSwitch(@RequestBody SwitchRequest request) {
        SecurityUser actor = accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return adminService.manualSwitch(request, actor);
    }

    @PostMapping("/routes/clear")
    public List<ExtAdminService.ProviderView> clearRoute(@RequestBody ClearRouteRequest request) {
        accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        adminService.clearScopedRoute(request);
        return adminService.listProviders();
    }

    @GetMapping("/assistant/config")
    public AssistantConfigView assistantConfig() {
        accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return assistantAdminService.config();
    }

    @PutMapping("/assistant/config")
    public AssistantConfigView updateAssistantConfig(@RequestBody AssistantConfigUpdateRequest request) {
        SecurityUser actor = accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return assistantAdminService.update(request, actor);
    }

    @GetMapping("/placeholders")
    public List<com.healthcheck.ext.domain.ExtVenuePlaceholderCfg> placeholders() {
        accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return venueService.listPlaceholders();
    }

    @PutMapping("/placeholders/{poiTypeCode}")
    public List<com.healthcheck.ext.domain.ExtVenuePlaceholderCfg> updatePlaceholder(
            @PathVariable String poiTypeCode, @RequestBody AmapVenueService.PlaceholderUpdateRequest request) {
        accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return venueService.updatePlaceholder(poiTypeCode, request);
    }

    @GetMapping("/flags")
    public List<ExtFeatureFlag> flags() {
        accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        return featureFlagService.listAll();
    }

    @PutMapping("/flags/{flagKey}")
    public ExtFeatureFlag updateFlag(@PathVariable String flagKey,
                                     @RequestBody ExtFeatureFlagService.FlagUpdateRequest request) {
        SecurityUser actor = accessService.requireSuperAdmin();
        accessService.requireEnabled(null, null);
        if (request == null) {
            throw com.healthcheck.common.ApiException.unprocessable("INVALID_FLAG", "请提交开关配置");
        }
        ExtFeatureFlag saved = featureFlagService.setFlag(flagKey, request.scopeType(), request.scopeKey(),
                request.enabled(), request.description(), actor.getId());
        auditService.log(actor.getId(), "FEATURE_FLAG_CHANGE", "ext_feature_flag", saved.getId(),
                "flagKey=" + saved.getFlagKey() + "; scope=" + saved.getScopeType() + ":" + saved.getScopeKey()
                        + "; enabled=" + saved.getEnabled() + "; " + (saved.getDescription() == null ? "" : saved.getDescription()));
        return saved;
    }
}