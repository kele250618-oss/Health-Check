package com.healthcheck.app.controller;

import com.healthcheck.app.dto.AppAuthDtos;
import com.healthcheck.app.service.AppAuthService;
import com.healthcheck.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * APP-01 一期：小程序“我的”与强制改密接口。
 * 强制改密（must_change_password=1）期间仅这两个接口可用，其余学生端接口返回 403 PASSWORD_CHANGE_REQUIRED。
 */
@RestController
@RequestMapping("/api/v1/app/me")
@RequiredArgsConstructor
public class AppMeController {

    private final AppAuthService appAuthService;

    @GetMapping
    public AppAuthDtos.AppMeResponse me() {
        return appAuthService.me(SecurityUtils.requireUser());
    }

    @PutMapping("/password")
    public ResponseEntity<Void> changePassword(@RequestBody(required = false) AppAuthDtos.AppPasswordRequest request) {
        appAuthService.changePassword(SecurityUtils.requireUser(), request);
        return ResponseEntity.noContent().build();
    }
}
