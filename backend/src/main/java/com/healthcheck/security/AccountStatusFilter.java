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
 * 2) 改密/管理员重置递增 users.credential_version 后，旧会话在下一次请求返回 401 并失效，
 *    仅放行 DELETE /api/v1/sessions/current，让前端先完成退出清理；
 * 3) 管理员重置后 must_change_password=true 的新会话仅可访问修改密码、退出登录与必要身份/CSRF 接口，
 *    其余业务接口返回 403 PASSWORD_CHANGE_REQUIRED（不清空会话，便于继续改密或退出）。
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
            if (Boolean.TRUE.equals(current.getMustChangePassword()) && !isPasswordChangeAllowed(request)) {
                reject(response, HttpServletResponse.SC_FORBIDDEN, "PASSWORD_CHANGE_REQUIRED",
                        "首次登录须先修改密码");
                return;
            }
        }
        filterChain.doFilter(request, response);
    }

    private boolean isCurrentSessionLogout(HttpServletRequest request) {
        return "DELETE".equalsIgnoreCase(request.getMethod())
                && "/api/v1/sessions/current".equals(request.getRequestURI());
    }

    /**
     * 强制改密期间仅放行：当前用户身份、修改密码、退出登录、CSRF 令牌。
     * 角色首页、业务读写、通知/统计等一律拦截。
     */
    private boolean isPasswordChangeAllowed(HttpServletRequest request) {
        String method = request.getMethod();
        String uri = request.getRequestURI();
        return ("GET".equalsIgnoreCase(method) && "/api/v1/me".equals(uri))
                || ("PUT".equalsIgnoreCase(method) && "/api/v1/me/password".equals(uri))
                || ("DELETE".equalsIgnoreCase(method) && "/api/v1/sessions/current".equals(uri))
                || ("GET".equalsIgnoreCase(method) && "/api/v1/auth/csrf".equals(uri));
    }

    private void invalidateAndReject(HttpServletRequest request, HttpServletResponse response,
                                     String code, String message) throws IOException {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
        reject(response, HttpServletResponse.SC_UNAUTHORIZED, code, message);
    }

    private void reject(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getWriter(), ErrorResponse.of(code, message));
    }
}
