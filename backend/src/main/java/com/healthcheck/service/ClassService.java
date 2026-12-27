package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.Member;
import com.healthcheck.domain.User;
import com.healthcheck.dto.*;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ClassService {

    private static final int IMPORT_MAX_ROWS = 500;

    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final AccessService accessService;
    private final AuditService auditService;

    public List<ClassView> listAccessible() {
        SecurityUser user = accessService.requireUser();
        List<ClassEntity> classes = switch (user.getRole()) {
            case "ADMIN" -> classMapper.findAll();
            case "TEACHER" -> classMapper.findByMember(user.getId(), "TEACHER");
            case "STUDENT" -> classMapper.findByMember(user.getId(), "STUDENT");
            default -> List.of();
        };
        return classes.stream().map(this::toView).toList();
    }

    public ClassMembersResponse members(Long classId) {
        ClassEntity entity = accessService.requireStaffClassAccess(classId);
        return new ClassMembersResponse(toView(entity), classMapper.findMemberViews(classId));
    }

    public ClassCandidatesResponse candidates(Long classId) {
        accessService.requireAdmin();
        accessService.requireClassExists(classId);
        List<UserView> students = classMapper.findUnassignedStudents().stream().map(this::toUserView).toList();
        List<UserView> teachers = classMapper.findTeachersNotInClass(classId).stream().map(this::toUserView).toList();
        return new ClassCandidatesResponse(students, teachers);
    }

    /** 班级名单批量导入预检：只校验与汇总，不写 members。 */
    public ClassMemberImportPreviewResponse previewStudentImport(Long classId, String content) {
        accessService.requireAdmin();
        accessService.requireClassExists(classId);
        return toImportPreview(validateImportRows(classId, parseImportContent(content)));
    }

    /** 班级名单批量导入：仅把有效行加入班级；无效行跳过并返回原因；不自动创建账号。 */
    @Transactional
    public ClassMemberImportResultResponse importStudents(Long classId, String content) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        accessService.requireClassExists(classId);
        List<ParsedMemberRow> parsed = validateImportRows(classId, parseImportContent(content));
        int added = 0;
        for (ParsedMemberRow row : parsed) {
            if (!row.valid()) {
                continue;
            }
            Member member = new Member();
            member.setClassId(classId);
            member.setUserId(row.userId());
            member.setRoleInClass("STUDENT");
            classMapper.insertMember(member);
            added++;
        }
        int skipped = parsed.size() - added;
        auditService.log(actor.getId(), "CLASS_MEMBER_IMPORT", "CLASS", classId,
                "批量导入班级学生：成功加入 " + added + " 名，跳过无效行 " + skipped
                        + " 行（共 " + parsed.size() + " 行）");
        return new ClassMemberImportResultResponse(added, skipped, toImportRows(parsed));
    }

    private List<RawMemberRow> parseImportContent(String content) {
        if (content == null || content.isBlank()) {
            return List.of();
        }
        List<RawMemberRow> rows = new ArrayList<>();
        boolean headerSkipped = false;
        int lineNo = 0;
        for (String raw : content.replace("\uFEFF", " ").split("\\r?\\n")) {
            String login = cleanCell(raw);
            if (login.isEmpty()) {
                continue;
            }
            lineNo++;
            if (!headerSkipped) {
                headerSkipped = true;
                String lower = login.toLowerCase(Locale.ROOT);
                if (lower.contains("登录名") || lower.contains("login")) {
                    continue;
                }
            }
            rows.add(new RawMemberRow(lineNo, login));
            if (rows.size() > IMPORT_MAX_ROWS) {
                throw ApiException.unprocessable("VALIDATION_ERROR",
                        "单次导入最多 " + IMPORT_MAX_ROWS + " 行",
                        List.of(new FieldErrorItem("content", "单次导入最多 " + IMPORT_MAX_ROWS + " 行")));
            }
        }
        return rows;
    }

    private List<ParsedMemberRow> validateImportRows(Long classId, List<RawMemberRow> rawRows) {
        Set<String> candidateLogins = new LinkedHashSet<>();
        for (RawMemberRow raw : rawRows) {
            candidateLogins.add(normalizeLogin(raw.login()));
        }
        Map<String, User> userByLogin = new HashMap<>();
        if (!candidateLogins.isEmpty()) {
            for (User user : userMapper.findByLogins(new ArrayList<>(candidateLogins))) {
                userByLogin.put(normalizeLogin(user.getLogin()), user);
            }
        }
        List<Long> userIds = userByLogin.values().stream().map(User::getId).distinct().toList();
        Map<Long, Long> studentClassByUser = new HashMap<>();
        if (!userIds.isEmpty()) {
            for (Member member : classMapper.findStudentMemberships(userIds)) {
                studentClassByUser.put(member.getUserId(), member.getClassId());
            }
        }

        Set<String> seenLogins = new LinkedHashSet<>();
        List<ParsedMemberRow> result = new ArrayList<>();
        for (RawMemberRow raw : rawRows) {
            List<String> errors = new ArrayList<>();
            String login = raw.login();
            String normalized = normalizeLogin(login);
            User user = null;
            if (normalized.isEmpty()) {
                errors.add("登录名不能为空");
            } else if (!seenLogins.add(normalized)) {
                errors.add("登录名在文件内重复");
            } else {
                user = userByLogin.get(normalized);
                if (user == null) {
                    errors.add("账号不存在");
                } else if (!"STUDENT".equals(user.getRole())) {
                    errors.add("账号不是学生");
                } else if (!Boolean.TRUE.equals(user.getEnabled())) {
                    errors.add("学生账号已停用");
                } else {
                    Long otherClassId = studentClassByUser.get(user.getId());
                    if (otherClassId != null && otherClassId.equals(classId)) {
                        errors.add("学生已在本班级");
                    } else if (otherClassId != null) {
                        errors.add("学生已归属其他班级");
                    }
                }
            }
            result.add(new ParsedMemberRow(raw.line(), login,
                    user == null ? null : user.getDisplayName(),
                    user == null ? null : user.getId(), errors.isEmpty(), List.copyOf(errors)));
        }
        return result;
    }

    private ClassMemberImportPreviewResponse toImportPreview(List<ParsedMemberRow> rows) {
        List<ClassMemberImportRow> views = toImportRows(rows);
        long valid = rows.stream().filter(ParsedMemberRow::valid).count();
        return new ClassMemberImportPreviewResponse(views, rows.size(), (int) valid,
                rows.size() - (int) valid);
    }

    private List<ClassMemberImportRow> toImportRows(List<ParsedMemberRow> rows) {
        return rows.stream().map(row -> new ClassMemberImportRow(row.line(), row.login(), row.displayName(),
                row.valid(), row.errors())).toList();
    }

    private String cleanCell(String raw) {
        if (raw == null) {
            return "";
        }
        String value = raw.trim();
        if (value.length() >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
            value = value.substring(1, value.length() - 1).replace("\"\"", "\"").trim();
        }
        return value;
    }

    private String normalizeLogin(String login) {
        return login == null ? "" : login.trim().toLowerCase(Locale.ROOT);
    }

    private record RawMemberRow(int line, String login) {
    }

    private record ParsedMemberRow(int line, String login, String displayName, Long userId,
                                   boolean valid, List<String> errors) {
    }

    @Transactional
    public ClassView create(ClassRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        String name = request.name().trim();
        String year = request.academicYear().trim();
        if (classMapper.countDuplicate(name, year, -1L) > 0) {
            throw duplicateClassField();
        }
        ClassEntity entity = new ClassEntity();
        entity.setName(name);
        entity.setAcademicYear(year);
        entity.setMajor(trimOrNull(request.major()));
        entity.setGroupCode(request.groupCode().trim().toUpperCase());
        classMapper.insert(entity);
        auditService.log(actor.getId(), "CLASS_CREATE", "CLASS", entity.getId(), "创建班级 " + name + "（" + year + "）");
        return toView(entity);
    }

    @Transactional
    public ClassView update(Long id, ClassRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        ClassEntity entity = accessService.requireClassExists(id);
        String name = request.name().trim();
        String year = request.academicYear().trim();
        if (classMapper.countDuplicate(name, year, id) > 0) {
            throw duplicateClassField();
        }
        entity.setName(name);
        entity.setAcademicYear(year);
        entity.setMajor(trimOrNull(request.major()));
        entity.setGroupCode(request.groupCode().trim().toUpperCase());
        classMapper.update(entity);
        auditService.log(actor.getId(), "CLASS_UPDATE", "CLASS", id, "更新班级 " + name);
        return toView(classMapper.findById(id));
    }

    @Transactional
    public ClassMembersResponse addStudent(Long classId, Long userId) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        accessService.requireClassExists(classId);
        User student = userMapper.findById(userId);
        if (student == null || !"STUDENT".equals(student.getRole())) {
            throw ApiException.unprocessable("INVALID_STUDENT", "所选账号不是学生账号");
        }
        if (!Boolean.TRUE.equals(student.getEnabled())) {
            throw ApiException.unprocessable("STUDENT_DISABLED", "学生账号已停用，无法加入班级");
        }
        Member existing = classMapper.findMember(classId, userId);
        if (existing != null && "STUDENT".equals(existing.getRoleInClass())) {
            throw ApiException.conflict("ALREADY_MEMBER", "该学生已在本班级中");
        }
        Long otherClass = classMapper.findStudentClassId(userId);
        if (otherClass != null && !otherClass.equals(classId)) {
            throw ApiException.unprocessable("STUDENT_IN_OTHER_CLASS",
                    "该学生已归属其他班级，请先在原班级移除后再加入");
        }
        Member member = new Member();
        member.setClassId(classId);
        member.setUserId(userId);
        member.setRoleInClass("STUDENT");
        classMapper.insertMember(member);
        auditService.log(actor.getId(), "CLASS_STUDENT_ADD", "CLASS", classId, "加入学生 " + student.getLogin());
        return members(classId);
    }

    @Transactional
    public ClassMembersResponse removeStudent(Long classId, Long userId) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        accessService.requireClassExists(classId);
        User student = userMapper.findById(userId);
        if (student == null) {
            throw ApiException.notFound("USER_NOT_FOUND", "账号不存在");
        }
        if (classMapper.deleteMember(classId, userId, "STUDENT") == 0) {
            throw ApiException.notFound("MEMBER_NOT_FOUND", "该学生不在本班级中");
        }
        auditService.log(actor.getId(), "CLASS_STUDENT_REMOVE", "CLASS", classId, "移除学生 " + student.getLogin());
        return members(classId);
    }

    @Transactional
    public ClassMembersResponse addTeacher(Long classId, Long userId) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        accessService.requireClassExists(classId);
        User teacher = userMapper.findById(userId);
        if (teacher == null || !"TEACHER".equals(teacher.getRole())) {
            throw ApiException.unprocessable("INVALID_TEACHER", "所选账号不是教师账号");
        }
        if (!Boolean.TRUE.equals(teacher.getEnabled())) {
            throw ApiException.unprocessable("TEACHER_DISABLED", "教师账号已停用，无法授权");
        }
        if (classMapper.countMemberRole(classId, userId, "TEACHER") == 1) {
            throw ApiException.conflict("ALREADY_MEMBER", "该教师已获得本班级授权");
        }
        Member member = new Member();
        member.setClassId(classId);
        member.setUserId(userId);
        member.setRoleInClass("TEACHER");
        classMapper.insertMember(member);
        auditService.log(actor.getId(), "CLASS_TEACHER_AUTHORIZE", "CLASS", classId, "授权教师 " + teacher.getLogin());
        return members(classId);
    }

    @Transactional
    public ClassMembersResponse removeTeacher(Long classId, Long userId) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        accessService.requireClassExists(classId);
        User teacher = userMapper.findById(userId);
        if (teacher == null) {
            throw ApiException.notFound("USER_NOT_FOUND", "账号不存在");
        }
        if (classMapper.deleteMember(classId, userId, "TEACHER") == 0) {
            throw ApiException.notFound("MEMBER_NOT_FOUND", "该教师未被授权本班级");
        }
        auditService.log(actor.getId(), "CLASS_TEACHER_REVOKE", "CLASS", classId, "撤销教师授权 " + teacher.getLogin());
        return members(classId);
    }

    public ClassView toView(ClassEntity entity) {
        return new ClassView(entity.getId(), entity.getName(), entity.getAcademicYear(), entity.getMajor(),
                entity.getGroupCode(), classMapper.countStudents(entity.getId()),
                classMapper.countTeachers(entity.getId()), entity.getCreatedAt());
    }

    private UserView toUserView(User user) {
        return new UserView(user.getId(), user.getLogin(), user.getDisplayName(), user.getRole(),
                user.getSex(), user.getGrade(), Boolean.TRUE.equals(user.getEnabled()), user.getCreatedAt());
    }

    private ApiException duplicateClassField() {
        return ApiException.unprocessable("VALIDATION_ERROR", "班级名称与学年组合已存在",
                List.of(new FieldErrorItem("name", "同一学年下已存在同名班级")));
    }

    private String trimOrNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }
}
