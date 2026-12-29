package com.healthcheck.controller;

import com.healthcheck.dto.ActionMessageResponse;
import com.healthcheck.dto.CsrfResponse;
import com.healthcheck.dto.CurrentUserResponse;
import com.healthcheck.dto.DemoAccountResponse;
import com.healthcheck.dto.LoginRequestDto;
import com.healthcheck.dto.PasswordResetConfirmRequest;
import com.healthcheck.dto.PasswordResetRequestDto;
import com.healthcheck.dto.PublicAuthConfigResponse;
import com.healthcheck.dto.RegisterRequest;
import com.healthcheck.dto.RegisterResponse;
import com.healthcheck.service.AuthService;
import com.healthcheck.service.PublicAuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final PublicAuthService publicAuthService;

    @GetMapping("/auth/csrf")
    public CsrfResponse csrf(CsrfToken csrfToken) {
        return new CsrfResponse(csrfToken.getToken(), csrfToken.getHeaderName(), csrfToken.getParameterName());
    }

    @GetMapping("/auth/demo-accounts")
    public List<DemoAccountResponse> demoAccounts() {
        return authService.demoAccounts();
    }

    @GetMapping("/auth/public-config")
    public PublicAuthConfigResponse publicConfig() {
        return publicAuthService.publicConfig();
    }

    @PostMapping("/auth/register")
    public ResponseEntity<RegisterResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(publicAuthService.register(request));
    }

    @PostMapping("/auth/password-reset/request")
    public ActionMessageResponse requestPasswordReset(@Valid @RequestBody PasswordResetRequestDto request) {
        return publicAuthService.requestPasswordReset(request);
    }

    @PostMapping("/auth/password-reset/confirm")
    public ActionMessageResponse confirmPasswordReset(@Valid @RequestBody PasswordResetConfirmRequest request) {
        return publicAuthService.confirmPasswordReset(request);
    }

    @PostMapping("/sessions")
    public CurrentUserResponse login(@Valid @RequestBody LoginRequestDto request,
                                     HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        return authService.login(request, httpRequest, httpResponse);
    }

    @GetMapping("/me")
    public CurrentUserResponse me() {
        return authService.currentUser();
    }

    @DeleteMapping("/sessions/current")
    public ResponseEntity<Void> logout(HttpServletRequest request) {
        authService.logout(request);
        return ResponseEntity.noContent().build();
    }
}
