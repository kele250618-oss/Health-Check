package com.healthcheck.controller;

import com.healthcheck.dto.CreateUserRequest;
import com.healthcheck.dto.EnabledRequest;
import com.healthcheck.dto.PageResponse;
import com.healthcheck.dto.UserImportRequest;
import com.healthcheck.dto.UserImportResultResponse;
import com.healthcheck.dto.UserImportPreviewResponse;
import com.healthcheck.dto.UserPasswordResetResponse;
import com.healthcheck.dto.UserProfileRequest;
import com.healthcheck.dto.UserView;
import com.healthcheck.service.UserAdminService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/admin/users")
@PreAuthorize("hasRole('ADMIN')")
@RequiredArgsConstructor
public class UserAdminController {

    private final UserAdminService userAdminService;

    @GetMapping
    public PageResponse<UserView> list(@RequestParam(required = false) String role,
                                       @RequestParam(required = false) String keyword,
                                       @RequestParam(defaultValue = "1") int page,
                                       @RequestParam(defaultValue = "20") int size) {
        return userAdminService.list(role, keyword, page, size);
    }

    @PostMapping
    public UserView create(@Valid @RequestBody CreateUserRequest request) {
        return userAdminService.create(request);
    }

    @PatchMapping("/{id}/enabled")
    public UserView setEnabled(@PathVariable Long id, @Valid @RequestBody EnabledRequest request) {
        return userAdminService.setEnabled(id, request.enabled());
    }

    /**
     * 管理员重置他人密码：返回一次性临时密码（仅本次响应），目标账号标记为首次登录必须改密；
     * 同时递增凭据版本使目标旧会话失效。不提供再次查询，禁止重置自己。
     */
    @PostMapping("/{id}/reset-password")
    public UserPasswordResetResponse resetPassword(@PathVariable Long id) {
        return userAdminService.resetPassword(id);
    }

    /** 设置学生性别与年级（国标规则按“年级 + 性别”分组评分）。 */
    @PutMapping("/{id}/profile")
    public UserView updateProfile(@PathVariable Long id, @Valid @RequestBody UserProfileRequest request) {
        return userAdminService.updateProfile(id, request);
    }

    /** CSV 批量导入预检：只校验不写库（EXAM-07）。 */
    @PostMapping("/import/preview")
    public UserImportPreviewResponse previewImport(@Valid @RequestBody UserImportRequest request) {
        return userAdminService.previewImport(request.content());
    }

    /** CSV 批量导入：有效行创建账号，无效行跳过并返回行级错误（EXAM-07）。 */
    @PostMapping("/import")
    public UserImportResultResponse importUsers(@Valid @RequestBody UserImportRequest request) {
        return userAdminService.importUsers(request.content());
    }
}
