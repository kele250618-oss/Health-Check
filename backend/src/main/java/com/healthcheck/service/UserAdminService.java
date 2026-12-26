package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.User;
import com.healthcheck.dto.CreateUserRequest;
import com.healthcheck.dto.PageResponse;
import com.healthcheck.dto.UserProfileRequest;
import com.healthcheck.dto.UserView;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class UserAdminService {

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;
    private final AccessService accessService;
    private final AuditService auditService;

    public PageResponse<UserView> list(String role, String keyword, int page, int size) {
        accessService.requireAdmin();
        if (page < 1) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "分页参数不合法",
                    List.of(new FieldErrorItem("page", "页码必须不小于 1")));
        }
        if (size < 1 || size > 100) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "分页参数不合法",
                    List.of(new FieldErrorItem("size", "每页条数须为 1~100")));
        }
        String roleFilter = role == null || role.isBlank() ? null : role.trim().toUpperCase(Locale.ROOT);
        String search = keyword == null || keyword.isBlank() ? null : keyword.trim();
        long total = userMapper.countFiltered(roleFilter, search);
        int totalPages = total == 0 ? 0 : (int) ((total - 1) / size + 1);
        List<UserView> items = page > totalPages
                ? List.of()
                : userMapper.findPage(roleFilter, search, size, (long) (page - 1) * size).stream()
                        .map(this::toView)
                        .toList();
        return new PageResponse<>(items, total, page, size, totalPages);
    }

    @Transactional
    public UserView create(CreateUserRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        String login = request.login().trim();
        if (userMapper.countByLogin(login) > 0) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "账号已存在",
                    List.of(new FieldErrorItem("login", "账号 " + login + " 已存在")));
        }
        User user = new User();
        user.setLogin(login);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setDisplayName(request.displayName().trim());
        user.setRole(request.role());
        boolean student = "STUDENT".equals(request.role());
        user.setSex(student ? normalize(request.sex()) : null);
        user.setGrade(student ? normalize(request.grade()) : null);
        user.setEnabled(true);
        userMapper.insert(user);
        auditService.log(actor.getId(), "USER_CREATE", "USER", user.getId(), "创建账号 " + login + "（" + request.role() + "）");
        return toView(userMapper.findById(user.getId()));
    }

    /** 管理员设置学生性别与年级：国标正式规则按“年级 + 性别”（如 UG1_M）分组评分。 */
    @Transactional
    public UserView updateProfile(Long id, UserProfileRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        User target = userMapper.findById(id);
        if (target == null) {
            throw ApiException.notFound("USER_NOT_FOUND", "账号不存在");
        }
        if (!"STUDENT".equals(target.getRole())) {
            throw ApiException.unprocessable("PROFILE_STUDENT_ONLY", "仅学生账号可设置性别与年级");
        }
        String sex = normalize(request.sex());
        String grade = normalize(request.grade());
        userMapper.updateProfile(id, sex, grade);
        auditService.log(actor.getId(), "USER_PROFILE_UPDATE", "USER", id,
                "更新学生资料 " + target.getLogin() + "：性别=" + (sex == null ? "未设置" : sex)
                        + "，年级=" + (grade == null ? "未设置" : grade));
        return toView(userMapper.findById(id));
    }

    private String normalize(String raw) {
        return raw == null || raw.isBlank() ? null : raw.trim().toUpperCase();
    }

    @Transactional
    public UserView setEnabled(Long id, boolean enabled) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        User target = userMapper.findById(id);
        if (target == null) {
            throw ApiException.notFound("USER_NOT_FOUND", "账号不存在");
        }
        if (actor.getId().equals(id) && !enabled) {
            throw ApiException.unprocessable("CANNOT_DISABLE_SELF", "不能停用当前登录的管理员账号");
        }
        userMapper.updateEnabled(id, enabled);
        auditService.log(actor.getId(), enabled ? "USER_ENABLE" : "USER_DISABLE", "USER", id,
                (enabled ? "启用" : "停用") + "账号 " + target.getLogin());
        return toView(userMapper.findById(id));
    }

    private UserView toView(User user) {
        return new UserView(user.getId(), user.getLogin(), user.getDisplayName(), user.getRole(),
                user.getSex(), user.getGrade(),
                Boolean.TRUE.equals(user.getEnabled()), user.getCreatedAt());
    }
}
