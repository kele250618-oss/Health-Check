package com.healthcheck.controller;

import com.healthcheck.dto.ChangePasswordRequest;
import com.healthcheck.dto.CurrentUserResponse;
import com.healthcheck.dto.UpdateDisplayNameRequest;
import com.healthcheck.service.AccountService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * 个人中心：当前登录用户自助修改显示名与密码。权限由 /api/v1/** authenticated 规则覆盖，
 * 写请求沿用现有 CSRF 校验；不改变 GET /api/v1/me 的响应结构。
 */
@RestController
@RequestMapping("/api/v1/me")
@RequiredArgsConstructor
public class AccountController {

    private final AccountService accountService;

    @PatchMapping("/profile")
    public CurrentUserResponse updateDisplayName(@RequestBody UpdateDisplayNameRequest request) {
        return accountService.updateDisplayName(request);
    }

    @PutMapping("/password")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        accountService.changePassword(request);
        return ResponseEntity.noContent().build();
    }
}
