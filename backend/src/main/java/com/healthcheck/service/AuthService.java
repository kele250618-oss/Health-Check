package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.AuditLog;
import com.healthcheck.domain.User;
import com.healthcheck.dto.CurrentUserResponse;
import com.healthcheck.dto.DemoAccountResponse;
import com.healthcheck.dto.LoginRequestDto;
import com.healthcheck.mapper.AuditMapper;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class AuthService {

    private static final String DEMO_PASSWORD = "Demo@1234";
    private static final List<String> DEMO_LOGINS =
            List.of("admin", "teacher1", "teacher2", "student_a", "student_b", "student_c");

    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository securityContextRepository;
    private final HttpSessionCsrfTokenRepository csrfTokenRepository;
    private final UserMapper userMapper;
    private final AuditMapper auditMapper;
    private final AppProperties appProperties;

    public CurrentUserResponse login(LoginRequestDto request, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        Authentication authentication;
        try {
            authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(request.login().trim(), request.password()));
        } catch (DisabledException ex) {
            throw ApiException.unauthorized("ACCOUNT_DISABLED", "账号已停用，请联系管理员");
        } catch (AuthenticationException ex) {
            throw ApiException.unauthorized("INVALID_CREDENTIALS", "账号或密码错误");
        }

        SecurityUser principal = (SecurityUser) authentication.getPrincipal();
        // 登录后更换会话编号，防止会话固定攻击；随后保存安全上下文并轮换 CSRF 令牌
        HttpSession session = httpRequest.getSession(true);
        httpRequest.changeSessionId();
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, httpRequest, httpResponse);
        CsrfToken newToken = csrfTokenRepository.generateToken(httpRequest);
        csrfTokenRepository.saveToken(newToken, httpRequest, httpResponse);

        auditMapper.insert(audit(principal.getId(), "LOGIN", "USER", principal.getId(), null));
        User fresh = userMapper.findById(principal.getId());
        return toResponse(fresh);
    }

    public void logout(HttpServletRequest request) {
        SecurityUser principal = SecurityUtils.currentUserOrNull();
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
        if (principal != null) {
            auditMapper.insert(audit(principal.getId(), "LOGOUT", "USER", principal.getId(), null));
        }
    }

    public CurrentUserResponse currentUser() {
        SecurityUser principal = SecurityUtils.requireUser();
        User user = userMapper.findById(principal.getId());
        if (user == null || !Boolean.TRUE.equals(user.getEnabled())) {
            throw ApiException.unauthorized("ACCOUNT_UNAVAILABLE", "账号不存在或已停用，请重新登录");
        }
        return toResponse(user);
    }

    public List<DemoAccountResponse> demoAccounts() {
        if (!appProperties.getDemo().isEnabled()) {
            return List.of();
        }
        return DEMO_LOGINS.stream()
                .map(userMapper::findByLogin)
                .filter(u -> u != null && Boolean.TRUE.equals(u.getEnabled()))
                .map(u -> new DemoAccountResponse(u.getLogin(), DEMO_PASSWORD, u.getDisplayName(), u.getRole(),
                        switch (u.getLogin()) {
                            case "admin" -> "系统管理员：账号、班级、项目与评分规则";
                            case "teacher1" -> "演示教师：已授权 1 个班级";
                            case "teacher2" -> "对照教师：未授权任何班级，用于验证 403";
                            case "student_a" -> "学生甲：主演示学生";
                            case "student_b" -> "学生乙：越权与对比演示";
                            default -> "学生丙：免测与待补测演示";
                        }))
                .toList();
    }

    private CurrentUserResponse toResponse(User user) {
        return new CurrentUserResponse(user.getId(), user.getLogin(), user.getDisplayName(), user.getRole(),
                Boolean.TRUE.equals(user.getMustChangePassword()));
    }

    private AuditLog audit(Long actorId, String action, String targetType, Long targetId, String reason) {
        AuditLog log = new AuditLog();
        log.setActorId(actorId);
        log.setAction(action);
        log.setTargetType(targetType);
        log.setTargetId(targetId);
        log.setReason(reason);
        return log;
    }
}
