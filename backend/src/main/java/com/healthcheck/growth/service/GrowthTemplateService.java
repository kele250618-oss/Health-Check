package com.healthcheck.growth.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.Item;
import com.healthcheck.growth.domain.ExerciseTemplate;
import com.healthcheck.growth.dto.TemplateDtos;
import com.healthcheck.growth.mapper.ExerciseTemplateMapper;
import com.healthcheck.growth.mapper.PlanSessionMapper;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 训练模板治理：管理员录入/提交 → 教师审核启用 → 启用后只读；下架后阻止新计划选用，
 * 并把仍引用该模板的执行中计划冻结为 TEMPLATE_DISABLED。
 */
@Service
@RequiredArgsConstructor
public class GrowthTemplateService {

    private static final Pattern CODE_PATTERN = Pattern.compile("[A-Z0-9_]{3,40}");

    private final GrowthAccessService accessService;
    private final ExerciseTemplateMapper templateMapper;
    private final PlanSessionMapper sessionMapper;
    private final com.healthcheck.growth.mapper.GrowthPlanMapper planMapper;
    private final ItemMapper itemMapper;
    private final AuditService auditService;
    private final Clock clock;

    public List<ExerciseTemplate> list(SecurityUser staff, String status) {
        accessService.requireEnabled();
        accessService.requireStaff();
        String normalized = status == null || status.isBlank() ? null : status.trim().toUpperCase();
        if (normalized != null && !Set.of("DRAFT", "PENDING", "ENABLED", "DISABLED", "REJECTED").contains(normalized)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "不支持的模板状态筛选",
                    List.of(new FieldErrorItem("status", "支持 DRAFT、REJECTED、PENDING、ENABLED、DISABLED")));
        }
        return templateMapper.list(normalized);
    }

    public ExerciseTemplate get(SecurityUser staff, Long id) {
        accessService.requireEnabled();
        accessService.requireStaff();
        ExerciseTemplate t = templateMapper.findById(id);
        if (t == null) {
            throw ApiException.notFound("TEMPLATE_NOT_FOUND", "训练模板不存在");
        }
        return t;
    }

    @Transactional
    public ExerciseTemplate create(SecurityUser staff, TemplateDtos.TemplateRequest request) {
        accessService.requireEnabled();
        requireAdmin(staff);
        ExerciseTemplate t = new ExerciseTemplate();
        applyRequest(t, request, true);
        t.setVersion(templateMapper.maxVersion(t.getCode()) + 1);
        t.setStatus("DRAFT");
        t.setCreatedBy(staff.getId());
        templateMapper.insert(t);
        auditService.log(staff.getId(), "GROWTH_TEMPLATE_CREATE", "exercise_template", t.getId(), t.getCode() + " v" + t.getVersion());
        return templateMapper.findById(t.getId());
    }

    @Transactional
    public ExerciseTemplate update(SecurityUser staff, Long id, TemplateDtos.TemplateRequest request) {
        accessService.requireEnabled();
        requireAdmin(staff);
        ExerciseTemplate t = templateMapper.findByIdForUpdate(id);
        if (t == null) {
            throw ApiException.notFound("TEMPLATE_NOT_FOUND", "训练模板不存在");
        }
        if (!"DRAFT".equals(t.getStatus()) && !"REJECTED".equals(t.getStatus())) {
            throw ApiException.conflict("TEMPLATE_READONLY", "模板当前状态为 " + t.getStatus() + "，启用后只读，不能修改；如需变更请新建版本");
        }
        applyRequest(t, request, false);
        int expected = request != null && request.expectedLockVersion() != null ? request.expectedLockVersion() : t.getLockVersion();
        int updated = templateMapper.updateEditable(t, expected);
        if (updated == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "模板已被其他操作更新，请刷新后重试");
        }
        auditService.log(staff.getId(), "GROWTH_TEMPLATE_UPDATE", "exercise_template", id, t.getCode());
        return templateMapper.findById(id);
    }

    @Transactional
    public ExerciseTemplate submit(SecurityUser staff, Long id, TemplateDtos.TemplateActionRequest request) {
        accessService.requireEnabled();
        requireAdmin(staff);
        ExerciseTemplate t = templateMapper.findByIdForUpdate(id);
        if (t == null) {
            throw ApiException.notFound("TEMPLATE_NOT_FOUND", "训练模板不存在");
        }
        if (!"DRAFT".equals(t.getStatus()) && !"REJECTED".equals(t.getStatus())) {
            throw ApiException.conflict("TEMPLATE_NOT_SUBMITTABLE", "仅草稿或被驳回的模板可以提交审核（当前状态：" + t.getStatus() + "）");
        }
        int expected = request != null && request.expectedLockVersion() != null ? request.expectedLockVersion() : t.getLockVersion();
        int updated = templateMapper.submit(id, expected);
        if (updated == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "模板已被其他操作更新，请刷新后重试");
        }
        auditService.log(staff.getId(), "GROWTH_TEMPLATE_SUBMIT", "exercise_template", id, t.getCode());
        return templateMapper.findById(id);
    }

    @Transactional
    public ExerciseTemplate review(SecurityUser staff, Long id, TemplateDtos.TemplateReviewRequest request) {
        accessService.requireEnabled();
        accessService.requireStaff();
        ExerciseTemplate t = templateMapper.findByIdForUpdate(id);
        if (t == null) {
            throw ApiException.notFound("TEMPLATE_NOT_FOUND", "训练模板不存在");
        }
        if (!"PENDING".equals(t.getStatus())) {
            throw ApiException.conflict("TEMPLATE_NOT_PENDING", "仅待审核的模板可以审核（当前状态：" + t.getStatus() + "）");
        }
        if (request == null || request.decision() == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请选择审核结果",
                    List.of(new FieldErrorItem("decision", "审核结果不能为空")));
        }
        String decision = request.decision().trim().toUpperCase();
        if (!"APPROVE".equals(decision) && !"REJECT".equals(decision)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "审核结果仅支持 APPROVE 或 REJECT",
                    List.of(new FieldErrorItem("decision", "不支持的审核结果")));
        }
        int expected = request.expectedLockVersion() != null ? request.expectedLockVersion() : t.getLockVersion();
        String newStatus = "APPROVE".equals(decision) ? "ENABLED" : "REJECTED";
        String comment = request.comment() == null ? null : truncate(request.comment().trim(), 300);
        int updated = templateMapper.review(id, newStatus, staff.getId(), comment, expected);
        if (updated == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "模板已被其他操作更新，请刷新后重试");
        }
        if ("ENABLED".equals(newStatus)) {
            templateMapper.disableEnabledByCodeExcept(t.getCode(), id);
        }
        auditService.log(staff.getId(), "GROWTH_TEMPLATE_REVIEW", "exercise_template", id, newStatus);
        return templateMapper.findById(id);
    }

    @Transactional
    public ExerciseTemplate disable(SecurityUser staff, Long id, TemplateDtos.TemplateActionRequest request) {
        accessService.requireEnabled();
        accessService.requireStaff();
        ExerciseTemplate t = templateMapper.findByIdForUpdate(id);
        if (t == null) {
            throw ApiException.notFound("TEMPLATE_NOT_FOUND", "训练模板不存在");
        }
        if (!"ENABLED".equals(t.getStatus())) {
            throw ApiException.conflict("TEMPLATE_NOT_ENABLED", "仅已启用的模板可以下架（当前状态：" + t.getStatus() + "）");
        }
        int expected = request != null && request.expectedLockVersion() != null ? request.expectedLockVersion() : t.getLockVersion();
        int updated = templateMapper.disable(id, expected);
        if (updated == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "模板已被其他操作更新，请刷新后重试");
        }
        LocalDateTime now = LocalDateTime.now(clock);
        List<Long> affectedPlans = sessionMapper.findAffectedPlanIdsByTemplateCode(t.getCode());
        for (Long planId : affectedPlans) {
            var plan = planMapper.findById(planId);
            if (plan != null) {
                planMapper.expirePastByStudent(plan.getStudentId(), now.toLocalDate());
                plan = planMapper.findById(planId);
            }
            if (plan != null && ("ACTIVE".equals(plan.getStatus()) || "PAUSED".equals(plan.getStatus()))) {
                int frozen = planMapper.freeze(planId, "TEMPLATE_DISABLED", now);
                if (frozen > 0) {
                    auditService.log(staff.getId(), "GROWTH_PLAN_FREEZE", "growth_plan", planId, "TEMPLATE_DISABLED");
                }
            }
        }
        auditService.log(staff.getId(), "GROWTH_TEMPLATE_DISABLE", "exercise_template", id,
                t.getCode() + "; frozenPlans=" + affectedPlans.size());
        return templateMapper.findById(id);
    }

    private void applyRequest(ExerciseTemplate t, TemplateDtos.TemplateRequest r, boolean create) {
        if (r == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少模板内容");
        }
        List<FieldErrorItem> errors = new ArrayList<>();
        if (create) {
            String code = r.code() == null ? "" : r.code().trim().toUpperCase();
            if (!CODE_PATTERN.matcher(code).matches()) {
                errors.add(new FieldErrorItem("code", "模板编码需为 3~40 位大写字母、数字或下划线"));
            } else {
                t.setCode(code);
            }
        }
        if (r.name() == null || r.name().isBlank() || r.name().length() > 80) {
            errors.add(new FieldErrorItem("name", "模板名称不能为空且不超过 80 字"));
        } else {
            t.setName(r.name().trim());
        }
        if (r.category() == null || r.category().isBlank()) {
            errors.add(new FieldErrorItem("category", "类别不能为空"));
        } else {
            t.setCategory(r.category().trim().toUpperCase());
        }
        String itemCode = r.targetItemCode() == null ? "" : r.targetItemCode().trim();
        Item item = itemCode.isBlank() ? null : itemMapper.findByCode(itemCode);
        if (item == null) {
            errors.add(new FieldErrorItem("targetItemCode", "目标体测项目不存在"));
        } else {
            t.setTargetItemCode(item.getCode());
            t.setTargetDimension(dimensionOf(item));
        }
        String venue = r.venue() == null ? "" : r.venue().trim().toUpperCase();
        if (!GrowthLabels.VENUE_LABELS.containsKey(venue) || "ANY".equals(venue)) {
            errors.add(new FieldErrorItem("venue", "场地仅支持 TRACK、GYM、FIELD、DORM"));
        } else {
            t.setVenue(venue);
        }
        Set<String> equipment = new LinkedHashSet<>();
        if (r.equipment() != null) {
            for (String e : r.equipment()) {
                if (e == null || e.isBlank()) continue;
                String code = e.trim().toUpperCase();
                if (!GrowthLabels.EQUIPMENT_LABELS.containsKey(code)) {
                    errors.add(new FieldErrorItem("equipment", "未知的器材类型：" + code));
                } else if (!"NONE".equals(code)) {
                    equipment.add(code);
                }
            }
        }
        t.setEquipment(equipment.isEmpty() ? "NONE" : String.join(",", equipment));
        t.setDifficulty(r.difficulty() == null || r.difficulty().isBlank() ? "MEDIUM" : r.difficulty().trim().toUpperCase());
        t.setDescription(r.description() == null ? "" : r.description().trim());
        t.setInstructions(r.instructions() == null ? "" : r.instructions().trim());
        t.setWarmup(r.warmup() == null ? "" : r.warmup().trim());
        t.setCooldown(r.cooldown() == null ? "" : r.cooldown().trim());
        if (r.durationMinutes() == null || r.durationMinutes() < 5 || r.durationMinutes() > 120) {
            errors.add(new FieldErrorItem("durationMinutes", "单次时长需在 5 至 120 分钟之间"));
        } else {
            t.setDurationMinutes(r.durationMinutes());
        }
        if (r.intensityLow() == null || r.intensityLow() < 1 || r.intensityLow() > 10) {
            errors.add(new FieldErrorItem("intensityLow", "强度下限需为 1~10 的整数"));
        }
        if (r.intensityHigh() == null || r.intensityHigh() < 1 || r.intensityHigh() > 10) {
            errors.add(new FieldErrorItem("intensityHigh", "强度上限需为 1~10 的整数"));
        }
        if (r.intensityLow() != null && r.intensityHigh() != null && r.intensityLow() > r.intensityHigh()) {
            errors.add(new FieldErrorItem("intensityLow", "强度下限不能大于上限"));
        }
        t.setIntensityLow(r.intensityLow());
        t.setIntensityHigh(r.intensityHigh());
        if (r.recoveryHours() == null || r.recoveryHours() < 0 || r.recoveryHours() > 168) {
            errors.add(new FieldErrorItem("recoveryHours", "恢复间隔需为 0~168 小时"));
        } else {
            t.setRecoveryHours(r.recoveryHours());
        }
        Set<String> alternatives = new LinkedHashSet<>();
        if (r.alternatives() != null) {
            for (String a : r.alternatives()) {
                if (a == null || a.isBlank()) continue;
                String code = a.trim().toUpperCase();
                if (create && r.code() != null && code.equals(r.code().trim().toUpperCase())) {
                    errors.add(new FieldErrorItem("alternatives", "替代动作不能是模板自身"));
                    continue;
                }
                if (templateMapper.findLatestByCode(code) == null) {
                    errors.add(new FieldErrorItem("alternatives", "替代动作编码不存在：" + code));
                } else if (!alternatives.add(code)) {
                    errors.add(new FieldErrorItem("alternatives", "替代动作编码重复：" + code));
                }
            }
        }
        t.setAlternatives(alternatives.isEmpty() ? null : String.join(",", alternatives));
        t.setStopTips(r.stopTips() == null ? "" : r.stopTips().trim());
        t.setSource(r.source() == null || r.source().isBlank() ? "MANUAL" : r.source().trim().toUpperCase());
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "训练模板内容不符合要求", errors);
        }
    }

    private String dimensionOf(Item item) {
        String raw = item.getCategory() == null ? "" : item.getCategory().trim();
        String upper = raw.toUpperCase();
        if (GrowthLabels.DIMENSION_LABELS.containsKey(upper)) {
            return upper;
        }
        return switch (raw) {
            case "速度" -> "SPEED";
            case "爆发力", "弹跳" -> "EXPLOSIVE";
            case "耐力" -> "ENDURANCE";
            case "柔韧", "柔韧性" -> "FLEXIBILITY";
            case "力量" -> "STRENGTH";
            case "形态", "身体形态" -> "BODY";
            default -> null;
        };
    }

    private void requireAdmin(SecurityUser user) {
        if (!"ADMIN".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "仅系统管理员可录入、修改与提交训练模板");
        }
    }

    private String truncate(String value, int max) {
        if (value == null) return null;
        return value.length() > max ? value.substring(0, max) : value;
    }
}