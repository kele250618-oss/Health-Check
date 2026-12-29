package com.healthcheck.service;

import com.healthcheck.app.service.AppTokenService;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.User;
import com.healthcheck.dto.CreateUserRequest;
import com.healthcheck.dto.PageResponse;
import com.healthcheck.dto.UserImportPreviewResponse;
import com.healthcheck.dto.UserImportResultResponse;
import com.healthcheck.dto.UserImportRowResult;
import com.healthcheck.dto.UserPasswordResetResponse;
import com.healthcheck.dto.UserProfileRequest;
import com.healthcheck.dto.UserView;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
public class UserAdminService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final String PASSWORD_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final String PASSWORD_LOWER = "abcdefghijkmnopqrstuvwxyz";
    private static final String PASSWORD_DIGITS = "23456789";
    private static final String PASSWORD_SYMBOLS = "!@#$%^&*-_=+";
    private static final String PASSWORD_ALL = PASSWORD_UPPER + PASSWORD_LOWER + PASSWORD_DIGITS + PASSWORD_SYMBOLS;
    private static final int TEMPORARY_PASSWORD_LENGTH = 16;

    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;
    private final AccessService accessService;
    private final AuditService auditService;
    private final AppTokenService appTokenService;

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
        if (!enabled) {
            // 停用即撤销该账号全部小程序 Refresh Token 并递增凭据版本：旧 Token 下一次请求立即失效，重新启用后也必须重新登录。
            appTokenService.revokeAllForUser(id);
            userMapper.incrementCredentialVersion(id);
        }
        auditService.log(actor.getId(), enabled ? "USER_ENABLE" : "USER_DISABLE", "USER", id,
                (enabled ? "启用" : "停用") + "账号 " + target.getLogin());
        return toView(userMapper.findById(id));
    }

    /** 管理员重置他人密码：生成一次性临时密码，仅放入成功响应；不落审计详情/日志，不提供再次查询。 */
    @Transactional
    public UserPasswordResetResponse resetPassword(Long id) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        User target = userMapper.findById(id);
        if (target == null) {
            throw ApiException.notFound("USER_NOT_FOUND", "账号不存在");
        }
        if (actor.getId().equals(target.getId())) {
            throw ApiException.unprocessable("CANNOT_RESET_SELF", "不能通过该功能重置当前登录账号，请前往个人中心修改密码");
        }
        if (!Boolean.TRUE.equals(target.getEnabled())) {
            throw ApiException.unprocessable("USER_DISABLED", "账号已停用，不能重置密码");
        }
        String temporaryPassword;
        do {
            temporaryPassword = generateTemporaryPassword();
        } while (temporaryPassword.equals(target.getLogin()));
        int updated = userMapper.resetPassword(target.getId(), passwordEncoder.encode(temporaryPassword));
        if (updated != 1) {
            throw ApiException.conflict("USER_STATE_CHANGED", "账号状态已变化，请刷新后重试");
        }
        auditService.log(actor.getId(), "USER_PASSWORD_RESET", "USER", target.getId(),
                "管理员重置账号 " + target.getLogin() + " 的密码，要求首次登录修改");
        return new UserPasswordResetResponse(target.getId(), target.getLogin(), target.getDisplayName(),
                temporaryPassword, true);
    }

    /** 16 位强随机临时密码：至少含大写、小写、数字、符号各一，排除易混淆字符；不含明文存储。 */
    private String generateTemporaryPassword() {
        char[] chars = new char[TEMPORARY_PASSWORD_LENGTH];
        chars[0] = randomChar(PASSWORD_UPPER);
        chars[1] = randomChar(PASSWORD_LOWER);
        chars[2] = randomChar(PASSWORD_DIGITS);
        chars[3] = randomChar(PASSWORD_SYMBOLS);
        for (int i = 4; i < chars.length; i++) {
            chars[i] = randomChar(PASSWORD_ALL);
        }
        for (int i = chars.length - 1; i > 0; i--) {
            int j = SECURE_RANDOM.nextInt(i + 1);
            char swap = chars[i];
            chars[i] = chars[j];
            chars[j] = swap;
        }
        return new String(chars);
    }

    private char randomChar(String alphabet) {
        return alphabet.charAt(SECURE_RANDOM.nextInt(alphabet.length()));
    }

    private UserView toView(User user) {
        return new UserView(user.getId(), user.getLogin(), user.getDisplayName(), user.getRole(),
                user.getSex(), user.getGrade(),
                Boolean.TRUE.equals(user.getEnabled()), user.getCreatedAt());
    }

    /* ---------------- 批量导入（EXAM-07）：CSV 预检 + 导入，两阶段同一套校验 ---------------- */

    private static final int IMPORT_MAX_ROWS = 500;
    private static final Pattern IMPORT_LOGIN_PATTERN = Pattern.compile("^[A-Za-z0-9_.-]{3,30}$");

    /** 内部解析行：携带密码供导入使用；对外 DTO 不回显密码。 */
    private record ParsedRow(int line, String login, String displayName, String role, String password,
                             String sex, String grade, boolean valid, List<String> errors) {
    }

    /** CSV 批量导入预检：只解析与校验（含库内重名检查），不写库。列序：登录名,姓名,角色,密码,性别,年级（后两列仅学生填写）。 */
    public UserImportPreviewResponse previewImport(String content) {
        accessService.requireAdmin();
        return toPreview(parseRows(content, loadExistingLogins(content), new LinkedHashSet<>()));
    }

    /** CSV 批量导入：逐行校验，有效行创建账号；无效行跳过并给出行级错误明细；写审计。 */
    @Transactional
    public UserImportResultResponse importUsers(String content) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        Set<String> existingLogins = loadExistingLogins(content);
        List<ParsedRow> parsed = parseRows(content, existingLogins, new LinkedHashSet<>());
        int created = 0;
        for (ParsedRow row : parsed) {
            if (!row.valid()) {
                continue;
            }
            User user = new User();
            user.setLogin(row.login());
            user.setPasswordHash(passwordEncoder.encode(row.password()));
            user.setDisplayName(row.displayName());
            user.setRole(row.role());
            boolean student = "STUDENT".equals(row.role());
            user.setSex(student && row.sex() != null ? row.sex() : null);
            user.setGrade(student && row.grade() != null ? row.grade() : null);
            user.setEnabled(true);
            userMapper.insert(user);
            created++;
        }
        int skipped = (int) parsed.stream().filter(r -> !r.valid()).count();
        auditService.log(actor.getId(), "USER_IMPORT", "USER", null,
                "批量导入账号：成功创建 " + created + " 个，跳过无效行 " + skipped + " 个（共 " + parsed.size() + " 行）");
        return new UserImportResultResponse(created, skipped, toPreview(parsed).rows());
    }

    /** 一次查回 CSV 候选登录名里已存在于库中的，避免逐行 COUNT。 */
    private Set<String> loadExistingLogins(String content) {
        List<String> candidates = parseRows(content, Set.of(), new LinkedHashSet<>()).stream()
                .map(ParsedRow::login)
                .filter(l -> l != null && !l.isBlank())
                .toList();
        return candidates.isEmpty() ? Set.of()
                : new LinkedHashSet<>(userMapper.findExistingLogins(candidates));
    }

    private UserImportPreviewResponse toPreview(List<ParsedRow> parsed) {
        List<UserImportRowResult> rows = parsed.stream()
                .map(r -> new UserImportRowResult(r.line(), r.login(), r.displayName(), r.role(),
                        r.sex(), r.grade(), r.valid(), r.errors()))
                .toList();
        long invalid = parsed.stream().filter(r -> !r.valid()).count();
        return new UserImportPreviewResponse(rows, parsed.size(), parsed.size() - (int) invalid, (int) invalid);
    }

    /** CSV 解析与逐行校验（校验规则与单建账号接口一致：登录名/密码/姓名/角色/性别/年级）。 */
    private List<ParsedRow> parseRows(String content, Set<String> existingLogins, Set<String> seenLogins) {
        List<ParsedRow> rows = new ArrayList<>();
        if (content == null || content.isBlank()) {
            return rows;
        }
        String[] lines = content.replace('\uFEFF', ' ').split("\\r?\\n");
        int lineNo = 0;
        boolean headerSkipped = false;
        for (String raw : lines) {
            String row = raw.trim();
            if (row.isEmpty()) {
                continue;
            }
            lineNo++;
            if (!headerSkipped) {
                headerSkipped = true;
                String lower = row.toLowerCase(Locale.ROOT);
                if (lower.contains("登录名") || lower.contains("login")) {
                    continue;
                }
            }
            if (rows.size() >= IMPORT_MAX_ROWS) {
                rows.add(new ParsedRow(lineNo, null, null, null, "", null, null, false,
                        List.of("单次导入最多 " + IMPORT_MAX_ROWS + " 行，超出部分未解析")));
                break;
            }
            rows.add(parseRow(lineNo, row, existingLogins, seenLogins));
        }
        return rows;
    }

    private ParsedRow parseRow(int lineNo, String row, Set<String> existingLogins, Set<String> seenLogins) {
        String[] cols = row.split(",", -1);
        List<String> errors = new ArrayList<>();
        String login = col(cols, 0);
        String displayName = col(cols, 1);
        String roleRaw = col(cols, 2);
        String password = col(cols, 3);
        String sex = col(cols, 4);
        String grade = col(cols, 5);

        if (login.isEmpty()) {
            errors.add("登录名不能为空");
        } else if (!IMPORT_LOGIN_PATTERN.matcher(login).matches()) {
            errors.add("登录名须为 3~30 位字母、数字、点、下划线或连字符");
        } else if (seenLogins.contains(login.toLowerCase(Locale.ROOT))) {
            errors.add("登录名在文件内重复");
        } else if (existingLogins.contains(login)) {
            errors.add("账号 " + login + " 已存在");
        } else {
            seenLogins.add(login.toLowerCase(Locale.ROOT));
        }

        if (displayName.isEmpty()) {
            errors.add("姓名不能为空");
        } else if (displayName.length() > 50) {
            errors.add("姓名不能超过 50 个字符");
        }

        String role = roleRaw.trim().toUpperCase(Locale.ROOT);
        if (role.isEmpty()) {
            errors.add("角色不能为空");
        } else if (!Set.of("STUDENT", "TEACHER", "ADMIN", "GENERAL_USER", "ACADEMIC_AFFAIRS").contains(role)) {
            errors.add("角色仅支持 STUDENT、TEACHER、ADMIN、GENERAL_USER、ACADEMIC_AFFAIRS");
        }

        if (password.length() < 8 || password.length() > 72) {
            errors.add("密码长度须为 8~72 位");
        }

        boolean student = "STUDENT".equals(role);
        String sexNorm = sex.trim().toUpperCase(Locale.ROOT);
        String gradeNorm = grade.trim().toUpperCase(Locale.ROOT);
        if (!student) {
            if (!sexNorm.isEmpty() || !gradeNorm.isEmpty()) {
                errors.add("非学生账号不应填写性别/年级，请删除对应列的值");
            }
        } else {
            if (!sexNorm.isEmpty() && !Set.of("MALE", "FEMALE").contains(sexNorm)) {
                errors.add("性别仅支持 MALE（男）或 FEMALE（女）");
            }
            if (!gradeNorm.isEmpty() && !Set.of("UG1", "UG2", "UG3", "UG4").contains(gradeNorm)) {
                errors.add("年级仅支持 UG1~UG4（大学一至四年级）");
            }
        }

        return new ParsedRow(lineNo, login, displayName,
                role.isEmpty() ? null : role, password,
                sexNorm.isEmpty() ? null : sexNorm, gradeNorm.isEmpty() ? null : gradeNorm,
                errors.isEmpty(), errors);
    }

    private String col(String[] cols, int index) {
        return index < cols.length ? cols[index].trim() : "";
    }
}
