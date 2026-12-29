package com.healthcheck.app.service;

import com.healthcheck.app.domain.AppRefreshToken;
import com.healthcheck.app.dto.AppAuthDtos;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;

/**
 * APP-01 一期：校内学生小程序认证闭环（仅 STUDENT 可登录，不开放注册/自助找回）。
 * 登录签发 Access Token + Refresh Token；Refresh 轮换后旧 Token 立即失效；
 * 改密/管理员重置/停用后旧 Access Token 下一次请求由过滤器按 credential_version/账号状态拒绝。
 */
@Service
@RequiredArgsConstructor
public class AppAuthService {

    private static final Set<String> CLIENT_TYPES = Set.of("H5", "WECHAT_MINI", "APP");
    private static final int PASSWORD_MIN = 8;
    private static final int PASSWORD_MAX = 72;

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;
    private final AppTokenService tokenService;
    private final AppLoginGuard loginGuard;
    private final AuditService auditService;
    private final AppProperties appProperties;
    private final Clock clock;

    // ------------------------------------------------------------------ 登录

    @Transactional
    public AppAuthDtos.AppTokenResponse login(AppAuthDtos.AppLoginRequest request, String clientIp) {
        List<FieldErrorItem> errors = new ArrayList<>();
        String login = request == null || request.login() == null ? "" : request.login().trim();
        String password = request == null || request.password() == null ? "" : request.password();
        if (login.isEmpty()) {
            errors.add(new FieldErrorItem("login", "请输入账号"));
        } else if (login.length() < 3 || login.length() > 50) {
            errors.add(new FieldErrorItem("login", "账号长度为 3 至 50 个字符"));
        }
        if (password.isEmpty()) {
            errors.add(new FieldErrorItem("password", "请输入密码"));
        }
        String clientType = normalizeClientType(request == null ? null : request.clientType());
        if (clientType == null) {
            errors.add(new FieldErrorItem("clientType", "客户端类型仅支持 H5、WECHAT_MINI、APP"));
        }
        String deviceId = normalizeDeviceId(request == null ? null : request.deviceId());
        if (deviceId == null) {
            errors.add(new FieldErrorItem("deviceId", "设备标识不能超过 80 个字符"));
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败", errors);
        }

        loginGuard.checkLoginAllowed(login, clientIp);
        User user = userMapper.findByLogin(login);
        if (user == null || !passwordEncoder.matches(password, user.getPasswordHash())) {
            loginGuard.recordLoginFailure(login, clientIp);
            throw ApiException.unauthorized("INVALID_CREDENTIALS", "账号或密码错误");
        }
        if (!Boolean.TRUE.equals(user.getEnabled())) {
            throw ApiException.forbidden("ACCOUNT_DISABLED", "账号已停用，请联系管理员");
        }
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("STUDENT_ONLY", "该账号不能登录学生端小程序，请使用学生账号");
        }
        loginGuard.resetLoginFailures(login, clientIp);
        auditService.log(user.getId(), "APP_STUDENT_LOGIN", "USER", user.getId(), "小程序学生登录（" + clientType + "）");
        return issueTokens(user, clientType, deviceId);
    }

    // ------------------------------------------------------------------ 刷新（轮换）

    @Transactional
    public AppAuthDtos.AppTokenResponse refresh(AppAuthDtos.AppRefreshRequest request, String clientIp) {
        String raw = request == null || request.refreshToken() == null ? "" : request.refreshToken().trim();
        if (raw.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败",
                    List.of(new FieldErrorItem("refreshToken", "缺少刷新令牌")));
        }
        loginGuard.checkRefreshAllowed(clientIp);
        AppRefreshToken row = tokenService.findRefreshToken(raw);
        if (row == null) {
            throw ApiException.unauthorized("REFRESH_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        if (row.getRevokedAt() != null) {
            throw ApiException.unauthorized("REFRESH_TOKEN_REVOKED", "登录状态已失效，请重新登录");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        if (!row.getExpiresAt().isAfter(now)) {
            tokenService.revokeToken(row);
            throw ApiException.unauthorized("REFRESH_TOKEN_EXPIRED", "登录已过期，请重新登录");
        }
        User user = userMapper.findById(row.getPrincipalId());
        if (user == null) {
            tokenService.revokeToken(row);
            throw ApiException.unauthorized("REFRESH_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        if (!Boolean.TRUE.equals(user.getEnabled())) {
            tokenService.revokeAllForUser(user.getId());
            throw ApiException.forbidden("ACCOUNT_DISABLED", "账号已停用，请联系管理员");
        }
        if (!"STUDENT".equals(user.getRole())) {
            tokenService.revokeAllForUser(user.getId());
            throw ApiException.forbidden("STUDENT_ONLY", "该账号不能使用学生端小程序");
        }
        if (!Objects.equals(user.getCredentialVersion(), row.getCredentialVersion())) {
            tokenService.revokeAllForUser(user.getId());
            throw ApiException.unauthorized("SESSION_REVOKED", "登录凭据已变更，请重新登录");
        }
        // 轮换：仅当旧 Token 仍有效时撤销成功；并发重放时只有一个请求能拿到新 Token。
        if (!tokenService.revokeToken(row)) {
            throw ApiException.unauthorized("REFRESH_TOKEN_REVOKED", "登录状态已失效，请重新登录");
        }
        return issueTokens(user, row.getClientType(), row.getDeviceId());
    }

    // ------------------------------------------------------------------ 退出

    @Transactional
    public void logout(AppAuthDtos.AppLogoutRequest request) {
        String raw = request == null || request.refreshToken() == null ? "" : request.refreshToken().trim();
        if (raw.isEmpty()) {
            return;
        }
        AppRefreshToken row = tokenService.findRefreshToken(raw);
        if (row == null || row.getRevokedAt() != null) {
            return;
        }
        if (tokenService.revokeToken(row)) {
            Long userId = row.getPrincipalId();
            if (userMapper.findById(userId) != null) {
                auditService.log(userId, "APP_STUDENT_LOGOUT", "USER", userId, "小程序退出登录");
            }
        }
    }

    // ------------------------------------------------------------------ 当前主体 / 改密

    public AppAuthDtos.AppMeResponse me(SecurityUser principal) {
        User user = requireFreshUser(principal.getId());
        return new AppAuthDtos.AppMeResponse(user.getId(), user.getLogin(), user.getDisplayName(), user.getRole(),
                AppTokenService.PRINCIPAL_TYPE, Boolean.TRUE.equals(user.getMustChangePassword()),
                appProperties.getGrowth().isEnabled());
    }

    @Transactional
    public void changePassword(SecurityUser principal, AppAuthDtos.AppPasswordRequest request) {
        List<FieldErrorItem> errors = new ArrayList<>();
        String current = request == null || request.currentPassword() == null ? "" : request.currentPassword();
        String next = request == null || request.newPassword() == null ? "" : request.newPassword();
        String confirm = request == null ? null : request.confirmPassword();
        if (current.isEmpty()) {
            errors.add(new FieldErrorItem("currentPassword", "请输入当前密码"));
        }
        if (next.isEmpty()) {
            errors.add(new FieldErrorItem("newPassword", "请输入新密码"));
        } else if (next.length() < PASSWORD_MIN || next.length() > PASSWORD_MAX) {
            errors.add(new FieldErrorItem("newPassword", "新密码长度为 8 至 72 位"));
        }
        if (confirm != null && !confirm.equals(next)) {
            errors.add(new FieldErrorItem("confirmPassword", "两次输入的新密码不一致"));
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败", errors);
        }
        User user = requireFreshUser(principal.getId());
        if (!passwordEncoder.matches(current, user.getPasswordHash())) {
            throw ApiException.unprocessable("INVALID_CURRENT_PASSWORD", "当前密码不正确",
                    List.of(new FieldErrorItem("currentPassword", "当前密码不正确")));
        }
        if (passwordEncoder.matches(next, user.getPasswordHash())) {
            throw ApiException.unprocessable("PASSWORD_UNCHANGED", "新密码不能与当前密码相同",
                    List.of(new FieldErrorItem("newPassword", "新密码不能与当前密码相同")));
        }
        userMapper.updatePasswordHash(user.getId(), passwordEncoder.encode(next));
        tokenService.revokeAllForUser(user.getId());
        auditService.log(user.getId(), "USER_PASSWORD_CHANGE", "USER", user.getId(),
                "小程序端修改登录密码（含首次登录强制改密）");
    }

    // ------------------------------------------------------------------ 内部工具

    private AppAuthDtos.AppTokenResponse issueTokens(User user, String clientType, String deviceId) {
        String accessToken = tokenService.issueAccessToken(user);
        String refreshToken = tokenService.issueRefreshToken(user, clientType, deviceId);
        AppAuthDtos.AppUserView view = new AppAuthDtos.AppUserView(user.getId(), user.getLogin(), user.getDisplayName(),
                user.getRole(), AppTokenService.PRINCIPAL_TYPE, Boolean.TRUE.equals(user.getMustChangePassword()));
        return new AppAuthDtos.AppTokenResponse(accessToken, refreshToken, tokenService.accessTokenTtlSeconds(), view);
    }

    private User requireFreshUser(Long userId) {
        User user = userMapper.findById(userId);
        if (user == null || !Boolean.TRUE.equals(user.getEnabled())) {
            throw ApiException.unauthorized("ACCOUNT_DISABLED", "账号已停用，请重新登录");
        }
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("STUDENT_ONLY", "该账号不能使用学生端小程序");
        }
        return user;
    }

    private String normalizeClientType(String raw) {
        if (raw == null || raw.isBlank()) {
            return "H5";
        }
        String value = raw.trim().toUpperCase(Locale.ROOT);
        return CLIENT_TYPES.contains(value) ? value : null;
    }

    private String normalizeDeviceId(String raw) {
        if (raw == null || raw.isBlank()) {
            return "unknown-device";
        }
        String value = raw.trim();
        return value.length() > 80 ? null : value;
    }
}
