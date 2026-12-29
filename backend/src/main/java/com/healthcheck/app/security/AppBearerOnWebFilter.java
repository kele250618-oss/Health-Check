package com.healthcheck.app.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ErrorResponse;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

/**
 * APP-01 一期：PC 端（Session + CSRF）链路不接受小程序 Bearer Token。
 * 携带 Authorization: Bearer 访问非 /api/v1/app/** 接口时直接返回 403 FORBIDDEN，
 * 防止小程序 Token 被误认为可访问教师/管理端等 Web 接口。
 * 仅挂载在 PC SecurityFilterChain；/api/v1/app/** 由独立无状态链处理。
 */
@RequiredArgsConstructor
public class AppBearerOnWebFilter extends OncePerRequestFilter {

    private final ObjectMapper objectMapper;

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.regionMatches(true, 0, "Bearer ", 0, 7) && !header.substring(7).isBlank()) {
            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            objectMapper.writeValue(response.getWriter(),
                    ErrorResponse.of("FORBIDDEN", "小程序 Token 不能访问 Web 端接口，请使用 Web 端登录"));
            return;
        }
        filterChain.doFilter(request, response);
    }
}
