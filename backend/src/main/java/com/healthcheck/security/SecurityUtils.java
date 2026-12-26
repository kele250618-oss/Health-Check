package com.healthcheck.security;

import com.healthcheck.common.ApiException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

public final class SecurityUtils {

    private SecurityUtils() {
    }

    public static SecurityUser currentUserOrNull() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !authentication.isAuthenticated()) {
            return null;
        }
        Object principal = authentication.getPrincipal();
        if (principal instanceof SecurityUser securityUser) {
            return securityUser;
        }
        return null;
    }

    public static SecurityUser requireUser() {
        SecurityUser user = currentUserOrNull();
        if (user == null) {
            throw ApiException.unauthorized("UNAUTHORIZED", "请先登录后再访问");
        }
        return user;
    }
}
