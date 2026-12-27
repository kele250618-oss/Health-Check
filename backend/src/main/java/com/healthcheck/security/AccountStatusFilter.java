package com.healthcheck.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ErrorResponse;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.UserMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

/**
 * 登录会话的账号状态门禁：
 * 1) 账号被停用后，下一次请求立即返回 401 并失效会话；
 * 2) 改密递增 users.credential_version 后，旧会话在下一次请求返回 401 并失效，
 *    仅放行 DELETE /api/v1/sessions/current，让前端先完成退出清理。
 */
@RequiredArgsConstructor
public class AccountStatusFilter extends OncePerRequestFilter {

    private final UserMapper userMapper;
    private final ObjectMapper objectMapper;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        SecurityUser principal = SecurityUtils.currentUserOrNull();
        if (principal != null) {
            User current = userMapper.findById(principal.getId());
            if (current == null || !Boolean.TRUE.equals(current.getEnabled())) {
                invalidateAndReject(request, response, "ACCOUNT_DISABLED", "账号已停用，请重新登录");
                return;
            }
            if (!Objects.equals(current.getCredentialVersion(), principal.getCredentialVersion())
                    && !isCurrentSessionLogout(request)) {
                invalidateAndReject(request, response, "SESSION_REVOKED", "登录凭据已变更，请重新登录");
                return;
            }
        }
        filterChain.doFilter(request, response);
    }

    private boolean isCurrentSessionLogout(HttpServletRequest request) {
        return "DELETE".equalsIgnoreCase(request.getMethod())
                && "/api/v1/sessions/current".equals(request.getRequestURI());
    }

    private void invalidateAndReject(HttpServletRequest request, HttpServletResponse response,
                                     String code, String message) throws IOException {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getWriter(), ErrorResponse.of(code, message));
    }
}
