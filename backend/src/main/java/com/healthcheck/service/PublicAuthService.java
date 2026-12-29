package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.AuthVerificationCode;
import com.healthcheck.domain.User;
import com.healthcheck.dto.ActionMessageResponse;
import com.healthcheck.dto.PasswordResetConfirmRequest;
import com.healthcheck.dto.PasswordResetRequestDto;
import com.healthcheck.dto.PublicAuthConfigResponse;
import com.healthcheck.dto.RegisterRequest;
import com.healthcheck.dto.RegisterResponse;
import com.healthcheck.mapper.AuthVerificationCodeMapper;
import com.healthcheck.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 公开自助注册与邮箱/短信验证码找回密码。
 * 公开注册不开放 ADMIN；普通用户/院系教务仅能访问各自首页、个人中心与通知，不获得体测业务数据权限。
 */
@Service
@RequiredArgsConstructor
public class PublicAuthService {

    public static final String PURPOSE_PASSWORD_RESET = "PASSWORD_RESET";
    private static final List<String> REGISTRATION_ROLES =
            List.of("STUDENT", "TEACHER", "ACADEMIC_AFFAIRS", "GENERAL_USER");
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final String GENERIC_RESET_MESSAGE =
            "如果账号存在且已绑定该联系方式，验证码已发送，请在有效期内完成验证。";

    private final UserMapper userMapper;
    private final AuthVerificationCodeMapper codeMapper;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;
    private final AppProperties appProperties;
    private final VerificationCodeDeliveryService deliveryService;

    public PublicAuthConfigResponse publicConfig() {
        AppProperties.Auth auth = appProperties.getAuth();
        return new PublicAuthConfigResponse(
                auth.isRegistrationEnabled(),
                REGISTRATION_ROLES,
                deliveryService.emailAvailable(),
                deliveryService.smsAvailable(),
                deliveryService.devLogDelivery(),
                auth.getCodeTtlMinutes(),
                auth.getResendCooldownSeconds());
    }

    @Transactional
    public RegisterResponse register(RegisterRequest request) {
        if (!appProperties.getAuth().isRegistrationEnabled()) {
            throw ApiException.forbidden("REGISTRATION_DISABLED", "公开自助注册暂未开放，请联系管理员开通账号");
        }
        String login = request.login().trim();
        String displayName = request.displayName().trim();
        String role = request.role().trim().toUpperCase(Locale.ROOT);
        String email = normalizeEmail(request.email());
        String phone = normalizePhone(request.phone());
        String sex = normalizeUpper(request.sex());
        String grade = normalizeUpper(request.grade());

        List<FieldErrorItem> errors = new ArrayList<>();
        if (!request.password().equals(request.confirmPassword())) {
            errors.add(new FieldErrorItem("confirmPassword", "两次输入的密码不一致"));
        }
        if (email == null && phone == null) {
            errors.add(new FieldErrorItem("email", "请至少填写邮箱或手机号，用于找回密码"));
        }
        if ("STUDENT".equals(role)) {
            if (sex == null || sex.isBlank()) {
                errors.add(new FieldErrorItem("sex", "学生账号请选择性别"));
            }
            if (grade == null || grade.isBlank()) {
                errors.add(new FieldErrorItem("grade", "学生账号请选择年级"));
            }
        } else {
            sex = null;
            grade = null;
        }
        if (userMapper.countByLogin(login) > 0) {
            errors.add(new FieldErrorItem("login", "账号 " + login + " 已存在"));
        }
        if (email != null && userMapper.countByEmail(email) > 0) {
            errors.add(new FieldErrorItem("email", "该邮箱已被其他账号使用"));
        }
        if (phone != null && userMapper.countByPhone(phone) > 0) {
            errors.add(new FieldErrorItem("phone", "该手机号已被其他账号使用"));
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "注册信息校验失败", errors);
        }

        User user = new User();
        user.setLogin(login);
        user.setPasswordHash(passwordEncoder.encode(request.password()));
        user.setDisplayName(displayName);
        user.setEmail(email);
        user.setPhone(phone);
        user.setRole(role);
        user.setSex(sex);
        user.setGrade(grade);
        user.setEnabled(true);
        userMapper.insert(user);
        auditService.log(null, "USER_REGISTER", "USER", user.getId(),
                "公开注册账号 " + login + "（" + role + "）");
        return new RegisterResponse(user.getId(), login, displayName, role, "注册成功，请使用新账号登录");
    }

    @Transactional
    public ActionMessageResponse requestPasswordReset(PasswordResetRequestDto request) {
        String channel = request.channel().trim().toUpperCase(Locale.ROOT);
        ensureChannelAvailable(channel);
        String identifier = request.identifier().trim();
        User user = userMapper.findByLoginOrEmailOrPhone(identifier);
        if (user == null || !Boolean.TRUE.equals(user.getEnabled())) {
            return new ActionMessageResponse(GENERIC_RESET_MESSAGE);
        }
        String target = "EMAIL".equals(channel) ? normalizeEmail(user.getEmail()) : normalizePhone(user.getPhone());
        if (target == null) {
            return new ActionMessageResponse(GENERIC_RESET_MESSAGE);
        }

        LocalDateTime now = LocalDateTime.now();
        AuthVerificationCode latest = codeMapper.findLatest(user.getId(), PURPOSE_PASSWORD_RESET, channel);
        int cooldown = Math.max(0, appProperties.getAuth().getResendCooldownSeconds());
        if (latest != null && latest.getCreatedAt() != null
                && latest.getCreatedAt().isAfter(now.minusSeconds(cooldown))) {
            return new ActionMessageResponse(GENERIC_RESET_MESSAGE);
        }

        String code = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        int ttl = Math.max(1, appProperties.getAuth().getCodeTtlMinutes());
        codeMapper.markAllUsed(user.getId(), PURPOSE_PASSWORD_RESET, now);
        AuthVerificationCode record = new AuthVerificationCode();
        record.setUserId(user.getId());
        record.setPurpose(PURPOSE_PASSWORD_RESET);
        record.setChannel(channel);
        record.setTarget(target);
        record.setCodeHash(passwordEncoder.encode(code));
        record.setExpiresAt(now.plusMinutes(ttl));
        codeMapper.insert(record);
        if ("EMAIL".equals(channel)) {
            deliveryService.sendEmail(target, code, ttl);
        } else {
            deliveryService.sendSms(target, code, ttl);
        }
        return new ActionMessageResponse(GENERIC_RESET_MESSAGE);
    }

    /** 不放在单个事务内：验证码错误计次必须在抛出 422 后仍然落库，避免事务回滚抹掉失败次数。 */
    public ActionMessageResponse confirmPasswordReset(PasswordResetConfirmRequest request) {
        String channel = request.channel().trim().toUpperCase(Locale.ROOT);
        if (!request.newPassword().equals(request.confirmPassword())) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "两次输入的新密码不一致",
                    List.of(new FieldErrorItem("confirmPassword", "两次输入的新密码不一致")));
        }
        User user = userMapper.findByLoginOrEmailOrPhone(request.identifier().trim());
        if (user == null || !Boolean.TRUE.equals(user.getEnabled())) {
            throw invalidCode();
        }
        LocalDateTime now = LocalDateTime.now();
        AuthVerificationCode active = codeMapper.findLatestActive(
                user.getId(), PURPOSE_PASSWORD_RESET, channel, now);
        if (active == null) {
            throw invalidCode();
        }
        int maxAttempts = Math.max(1, appProperties.getAuth().getMaxVerifyAttempts());
        if (active.getAttempts() != null && active.getAttempts() >= maxAttempts) {
            codeMapper.markUsed(active.getId(), now);
            throw invalidCode();
        }
        if (!passwordEncoder.matches(request.code(), active.getCodeHash())) {
            codeMapper.incrementAttempts(active.getId());
            throw invalidCode();
        }
        int updated = userMapper.updatePasswordHash(user.getId(), passwordEncoder.encode(request.newPassword()));
        if (updated != 1) {
            throw ApiException.conflict("USER_STATE_CHANGED", "账号状态已变化，请重新获取验证码");
        }
        codeMapper.markAllUsed(user.getId(), PURPOSE_PASSWORD_RESET, now);
        auditService.log(user.getId(), "PASSWORD_RESET_SELF", "USER", user.getId(),
                "通过" + ("EMAIL".equals(channel) ? "邮箱" : "短信") + "验证码自助重置密码");
        return new ActionMessageResponse("密码重置成功，请使用新密码登录");
    }

    private void ensureChannelAvailable(String channel) {
        boolean available = "EMAIL".equals(channel) ? deliveryService.emailAvailable() : deliveryService.smsAvailable();
        if (!available) {
            throw new ApiException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE, "CHANNEL_UNAVAILABLE",
                    "EMAIL".equals(channel) ? "邮箱找回暂未配置，请联系管理员或使用线下方式重置密码"
                            : "短信找回暂未配置，请联系管理员或使用线下方式重置密码");
        }
    }

    private ApiException invalidCode() {
        return ApiException.unprocessable("CODE_INVALID", "验证码错误或已过期，请重新获取");
    }

    private String normalizeEmail(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private String normalizePhone(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim();
    }

    private String normalizeUpper(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return raw.trim().toUpperCase(Locale.ROOT);
    }
}