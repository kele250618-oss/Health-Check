package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.User;
import com.healthcheck.dto.ChangePasswordRequest;
import com.healthcheck.dto.CurrentUserResponse;
import com.healthcheck.dto.UpdateDisplayNameRequest;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Objects;

/**
 * 当前登录用户的个人中心能力：仅修改自己的显示名与登录密码。
 * 身份只取当前安全上下文中的用户，不接受请求体传入的 userId；管理员重置他人密码由 UserAdminService 负责。
 */
@Service
@RequiredArgsConstructor
public class AccountService {

    private static final int DISPLAY_NAME_MAX_LENGTH = 50;

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    @Transactional
    public CurrentUserResponse updateDisplayName(UpdateDisplayNameRequest request) {
        SecurityUser principal = SecurityUtils.requireUser();
        String displayName = request == null || request.displayName() == null
                ? ""
                : request.displayName().trim();
        if (displayName.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败",
                    List.of(new FieldErrorItem("displayName", "显示名不能为空")));
        }
        if (displayName.length() > DISPLAY_NAME_MAX_LENGTH) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败",
                    List.of(new FieldErrorItem("displayName", "显示名不能超过 50 个字符")));
        }

        User user = requireCurrentUser(principal.getId());
        userMapper.updateDisplayName(user.getId(), displayName);
        auditService.log(user.getId(), "USER_DISPLAY_NAME_UPDATE", "USER", user.getId(), "用户自助修改显示名");
        return toResponse(userMapper.findById(user.getId()));
    }

    @Transactional
    public void changePassword(ChangePasswordRequest request) {
        SecurityUser principal = SecurityUtils.requireUser();
        if (!Objects.equals(request.newPassword(), request.confirmPassword())) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败",
                    List.of(new FieldErrorItem("confirmPassword", "两次输入的新密码不一致")));
        }

        User user = requireCurrentUser(principal.getId());
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw ApiException.unprocessable("INVALID_CURRENT_PASSWORD", "当前密码不正确",
                    List.of(new FieldErrorItem("currentPassword", "当前密码不正确")));
        }
        if (passwordEncoder.matches(request.newPassword(), user.getPasswordHash())) {
            throw ApiException.unprocessable("PASSWORD_UNCHANGED", "新密码不能与当前密码相同",
                    List.of(new FieldErrorItem("newPassword", "新密码不能与当前密码相同")));
        }

        userMapper.updatePasswordHash(user.getId(), passwordEncoder.encode(request.newPassword()));
        auditService.log(user.getId(), "USER_PASSWORD_CHANGE", "USER", user.getId(), "用户自助修改登录密码");
    }

    private User requireCurrentUser(Long id) {
        User user = userMapper.findById(id);
        if (user == null || !Boolean.TRUE.equals(user.getEnabled())) {
            throw ApiException.unauthorized("ACCOUNT_UNAVAILABLE", "账号不存在或已停用，请重新登录");
        }
        return user;
    }

    private CurrentUserResponse toResponse(User user) {
        return new CurrentUserResponse(user.getId(), user.getLogin(), user.getDisplayName(), user.getRole(),
                Boolean.TRUE.equals(user.getMustChangePassword()));
    }
}
