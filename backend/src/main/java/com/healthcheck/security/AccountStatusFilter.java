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

/**
 * 已登录账号若被管理员停用，下一次请求立即返回 401 并失效会话，避免旧会话继续访问教学数据。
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
                HttpSession session = request.getSession(false);
                if (session != null) {
                    session.invalidate();
                }
                SecurityContextHolder.clearContext();
                response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                response.setCharacterEncoding(StandardCharsets.UTF_8.name());
                response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                objectMapper.writeValue(response.getWriter(),
                        ErrorResponse.of("ACCOUNT_DISABLED", "账号已停用，请重新登录"));
                return;
            }
        }
        filterChain.doFilter(request, response);
    }
}
