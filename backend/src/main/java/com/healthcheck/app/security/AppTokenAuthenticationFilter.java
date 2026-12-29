package com.healthcheck.app.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.app.service.AppTokenService;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.ErrorResponse;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

/**
 * APP-01 一期：/api/v1/app/** 的 Bearer 认证与门禁（仅小程序独立安全链使用，不注册为全局 Filter）。
 * 1) 只接受 Authorization: Bearer <accessToken>，不读取 Cookie/Session；
 * 2) 每次请求重新查询 users，校验账号存在、已启用、角色为 STUDENT、credential_version 与签发时一致；
 * 3) must_change_password=1 时仅放行 GET /api/v1/app/me 与 PUT /api/v1/app/me/password，其余返回 403 PASSWORD_CHANGE_REQUIRED；
 * 4) /api/v1/app/auth/**（登录/刷新/退出）由 Refresh Token 自身鉴权，不在此过滤。
 */
public class AppTokenAuthenticationFilter extends OncePerRequestFilter {

    private final AppTokenService tokenService;
    private final UserMapper userMapper;
    private final ObjectMapper objectMapper;

    public AppTokenAuthenticationFilter(AppTokenService tokenService, UserMapper userMapper, ObjectMapper objectMapper) {
        this.tokenService = tokenService;
        this.userMapper = userMapper;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        if ("OPTIONS".equalsIgnoreCase(request.getMethod())) {
            return true;
        }
        return request.getRequestURI().startsWith("/api/v1/app/auth/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header == null || !header.regionMatches(true, 0, "Bearer ", 0, 7)) {
            filterChain.doFilter(request, response);
            return;
        }
        String rawToken = header.substring(7).trim();
        try {
            AppTokenService.AccessClaims claims = tokenService.parseAccessToken(rawToken);
            User user = userMapper.findById(claims.userId());
            if (user == null || !Boolean.TRUE.equals(user.getEnabled())) {
                reject(response, HttpServletResponse.SC_UNAUTHORIZED, "ACCOUNT_DISABLED", "账号已停用，请重新登录");
                return;
            }
            if (!"STUDENT".equals(user.getRole())) {
                reject(response, HttpServletResponse.SC_FORBIDDEN, "STUDENT_ONLY", "该账号不能使用学生端小程序");
                return;
            }
            if (!Objects.equals(user.getCredentialVersion(), claims.credentialVersion())) {
                reject(response, HttpServletResponse.SC_UNAUTHORIZED, "SESSION_REVOKED", "登录凭据已变更，请重新登录");
                return;
            }
            SecurityUser principal = SecurityUser.from(user);
            UsernamePasswordAuthenticationToken authentication = new UsernamePasswordAuthenticationToken(
                    principal, null, principal.getAuthorities());
            SecurityContextHolder.getContext().setAuthentication(authentication);
            try {
                if (Boolean.TRUE.equals(user.getMustChangePassword()) && !isPasswordChangeAllowed(request)) {
                    reject(response, HttpServletResponse.SC_FORBIDDEN, "PASSWORD_CHANGE_REQUIRED", "请先修改密码后再继续使用");
                    return;
                }
                filterChain.doFilter(request, response);
            } finally {
                SecurityContextHolder.clearContext();
            }
        } catch (ApiException ex) {
            reject(response, ex.getStatus().value(), ex.getCode(), ex.getMessage());
        }
    }

    /** 强制改密期间仅放行：当前主体信息与修改密码。 */
    private boolean isPasswordChangeAllowed(HttpServletRequest request) {
        String method = request.getMethod();
        String uri = request.getRequestURI();
        return ("GET".equalsIgnoreCase(method) && "/api/v1/app/me".equals(uri))
                || ("PUT".equalsIgnoreCase(method) && "/api/v1/app/me/password".equals(uri));
    }

    private void reject(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getWriter(), ErrorResponse.of(code, message));
    }
}
