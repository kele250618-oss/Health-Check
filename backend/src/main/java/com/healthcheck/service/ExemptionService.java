package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.domain.Batch;
import com.healthcheck.domain.Exemption;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.domain.User;
import com.healthcheck.dto.ExemptionApplyRequest;
import com.healthcheck.dto.ExemptionReviewRequest;
import com.healthcheck.dto.ExemptionView;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.ExemptionMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class ExemptionService {

    private final ExemptionMapper exemptionMapper;
    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final TestMapper testMapper;
    private final AccessService accessService;
    private final AuditService auditService;
    private final NotificationService notificationService;

    @Transactional
    public ExemptionView apply(Long batchId, ExemptionApplyRequest request) {
        SecurityUser actor = accessService.requireUser();
        Batch batch = batchMapper.findById(batchId);
        if (batch == null) {
            throw ApiException.notFound("BATCH_NOT_FOUND", "批次不存在");
        }
        Long studentId;
        if ("STUDENT".equals(actor.getRole())) {
            if (request.studentId() != null && !request.studentId().equals(actor.getId())) {
                throw ApiException.forbidden("FORBIDDEN", "学生只能为本人申请免测");
            }
            if (classMapper.countMemberRole(batch.getClassId(), actor.getId(), "STUDENT") != 1) {
                throw ApiException.forbidden("CLASS_FORBIDDEN", "只能申请本人所在班级的批次");
            }
            studentId = actor.getId();
        } else if (accessService.isStaff(actor)) {
            accessService.requireStaffClassAccess(batch.getClassId());
            if (request.studentId() == null) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "代学生申请免测时必须指定 studentId");
            }
            if (classMapper.countMemberRole(batch.getClassId(), request.studentId(), "STUDENT") != 1) {
                throw ApiException.unprocessable("STUDENT_NOT_IN_CLASS", "该学生不在本批次所属班级中");
            }
            studentId = request.studentId();
        } else {
            throw ApiException.forbidden("FORBIDDEN", "无权提交免测申请");
        }
        if ("CLOSED".equals(batch.getStatus())) {
            throw ApiException.conflict("BATCH_CLOSED", "批次已关闭，不能提交免测申请");
        }
        User student = userMapper.findById(studentId);
        if (student == null || !"STUDENT".equals(student.getRole())) {
            throw ApiException.unprocessable("INVALID_STUDENT", "学生账号不存在");
        }
        TestRecord current = testMapper.findCurrentPublished(batchId, studentId);
        if (current != null) {
            throw ApiException.conflict("TEST_ALREADY_PUBLISHED", "该生已有当前发布成绩，无需申请免测");
        }
        Exemption existing = exemptionMapper.findByBatchAndStudent(batchId, studentId);
        String reason = request.reason().trim();
        if (existing != null) {
            switch (existing.getStatus()) {
                case "PENDING" -> throw ApiException.conflict("EXEMPTION_PENDING", "免测申请正在审核中，请勿重复提交");
                case "APPROVED" -> throw ApiException.conflict("EXEMPTION_APPROVED", "免测申请已批准，无需重复申请");
                default -> {
                    exemptionMapper.reapply(existing.getId(), reason, actor.getId());
                    auditService.log(actor.getId(), "EXEMPTION_REAPPLY", "EXEMPTION", existing.getId(),
                            "重新提交免测申请，批次=" + batchId);
                }
            }
        } else {
            Exemption exemption = new Exemption();
            exemption.setBatchId(batchId);
            exemption.setStudentId(studentId);
            exemption.setReason(reason);
            exemption.setStatus("PENDING");
            exemption.setAppliedBy(actor.getId());
            exemptionMapper.insert(exemption);
            auditService.log(actor.getId(), "EXEMPTION_APPLY", "EXEMPTION", exemption.getId(),
                    "提交免测申请，批次=" + batchId);
        }
        if ("STUDENT".equals(actor.getRole())) {
            boolean reapply = existing != null;
            notificationService.notifyClassTeachers(batch.getClassId(),
                    NotificationService.TYPE_EXEMPTION_SUBMITTED,
                    reapply ? "学生重新提交了免测申请" : "有新的免测申请待审核",
                    "学生" + student.getDisplayName() + "（" + student.getLogin() + "）在批次「"
                            + batch.getName() + "」" + (reapply ? "重新提交了" : "提交了")
                            + "免测申请，请及时审核。",
                    "/teacher/batches/" + batchId);
        }
        return exemptionMapper.findViewByBatchAndStudent(batchId, studentId);
    }

    public List<ExemptionView> listByStudent() {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        return exemptionMapper.findViewsByStudent(user.getId());
    }

    public List<ExemptionView> listByBatch(Long batchId, String status) {
        accessService.requireStaffBatchAccess(batchId);
        String normalized = status == null || status.isBlank() ? null : status.trim().toUpperCase();
        return exemptionMapper.findViewsByBatch(batchId, normalized);
    }

    public List<ExemptionView> listAll(String status) {
        accessService.requireAdmin();
        String normalized = status == null || status.isBlank() ? null : status.trim().toUpperCase();
        return exemptionMapper.findAllViews(normalized);
    }

    @Transactional
    public ExemptionView review(Long id, ExemptionReviewRequest request) {
        SecurityUser actor = accessService.requireUser();
        if (!accessService.isStaff(actor)) {
            throw ApiException.forbidden("FORBIDDEN", "只有教师或管理员可以审核免测申请");
        }
        Exemption exemption = exemptionMapper.findById(id);
        if (exemption == null) {
            throw ApiException.notFound("EXEMPTION_NOT_FOUND", "免测申请不存在");
        }
        Batch batch = batchMapper.findById(exemption.getBatchId());
        accessService.requireStaffClassAccess(batch.getClassId());
        if (!"PENDING".equals(exemption.getStatus())) {
            throw ApiException.conflict("EXEMPTION_ALREADY_REVIEWED", "该免测申请已审核，不能重复操作");
        }
        boolean approved = Boolean.TRUE.equals(request.approved());
        if (approved) {
            TestRecord current = testMapper.findCurrentPublished(exemption.getBatchId(), exemption.getStudentId());
            if (current != null) {
                throw ApiException.conflict("TEST_ALREADY_PUBLISHED", "该生已有当前发布成绩，不能批准免测");
            }
        }
        String status = approved ? "APPROVED" : "REJECTED";
        String comment = request.comment() == null || request.comment().isBlank() ? null : request.comment().trim();
        int updated = exemptionMapper.updateReview(id, status, actor.getId(), comment);
        if (updated == 0) {
            throw ApiException.conflict("EXEMPTION_ALREADY_REVIEWED", "该免测申请已被其他教师处理，请刷新后重试");
        }
        auditService.log(actor.getId(), approved ? "EXEMPTION_APPROVE" : "EXEMPTION_REJECT", "EXEMPTION", id,
                (comment == null ? "无补充意见" : comment));
        // 站内通知（EXAM-04）：免测审核结果告知学生本人；写失败不影响审核主流程
        notificationService.notify(exemption.getStudentId(), NotificationService.TYPE_EXEMPTION_REVIEWED,
                approved ? "免测申请已通过" : "免测申请未通过",
                "批次「" + batch.getName() + "」的免测申请已" + (approved ? "通过，该批次无需参加体测。"
                        : "未通过。") + (comment == null || comment.isBlank() ? "" : "审核意见：" + comment),
                "/student");
        return exemptionMapper.findViewByBatchAndStudent(exemption.getBatchId(), exemption.getStudentId());
    }
}
