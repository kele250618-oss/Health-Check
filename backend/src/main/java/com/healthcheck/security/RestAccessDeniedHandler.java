package com.healthcheck.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ErrorResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Component
@RequiredArgsConstructor
public class RestAccessDeniedHandler implements AccessDeniedHandler {

    private final ObjectMapper objectMapper;

    @Override
    public void handle(HttpServletRequest request, HttpServletResponse response,
                       AccessDeniedException accessDeniedException) throws IOException {
        boolean csrf = accessDeniedException instanceof CsrfException
                || accessDeniedException.getCause() instanceof CsrfException;
        response.setStatus(HttpServletResponse.SC_FORBIDDEN);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        if (csrf) {
            objectMapper.writeValue(response.getWriter(),
                    ErrorResponse.of("CSRF_INVALID", "安全令牌缺失或已失效，请刷新令牌后重试"));
        } else {
            objectMapper.writeValue(response.getWriter(),
                    ErrorResponse.of("FORBIDDEN", "无权访问该资源"));
        }
    }
}
