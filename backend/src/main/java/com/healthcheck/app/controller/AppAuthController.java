package com.healthcheck.app.controller;

import com.healthcheck.app.dto.AppAuthDtos;
import com.healthcheck.app.service.AppAuthService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * APP-01 一期：校内学生小程序认证接口（独立无状态 Bearer 链，不在 Cookie/CSRF 会话链内）。
 * 显式放行 login/refresh/logout；其余 /api/v1/app/** 需要 Access Token。
 */
@RestController
@RequestMapping("/api/v1/app/auth")
@RequiredArgsConstructor
public class AppAuthController {

    private final AppAuthService appAuthService;

    @PostMapping("/student/login")
    public AppAuthDtos.AppTokenResponse studentLogin(@RequestBody(required = false) AppAuthDtos.AppLoginRequest request,
                                                     HttpServletRequest httpRequest) {
        return appAuthService.login(request, clientIp(httpRequest));
    }

    @PostMapping("/refresh")
    public AppAuthDtos.AppTokenResponse refresh(@RequestBody(required = false) AppAuthDtos.AppRefreshRequest request,
                                                HttpServletRequest httpRequest) {
        return appAuthService.refresh(request, clientIp(httpRequest));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestBody(required = false) AppAuthDtos.AppLogoutRequest request) {
        appAuthService.logout(request);
        return ResponseEntity.noContent().build();
    }

    /**
     * 限流键使用连接来源地址，不信任客户端可伪造的 X-Forwarded-For；
     * 反向代理部署时应由代理层统一注入真实来源并配合网关限流。
     */
    private String clientIp(HttpServletRequest request) {
        return request.getRemoteAddr();
    }
}
