package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.domain.Batch;
import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AccessService {

    private final ClassMapper classMapper;
    private final BatchMapper batchMapper;
    private final TestMapper testMapper;

    public SecurityUser requireUser() {
        return SecurityUtils.requireUser();
    }

    public void requireAdmin() {
        SecurityUser user = SecurityUtils.requireUser();
        if (!"ADMIN".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "仅系统管理员可执行该操作");
        }
    }

    public boolean isAdmin(SecurityUser user) {
        return "ADMIN".equals(user.getRole());
    }

    public ClassEntity requireClassExists(Long classId) {
        ClassEntity entity = classMapper.findById(classId);
        if (entity == null) {
            throw ApiException.notFound("CLASS_NOT_FOUND", "班级不存在");
        }
        return entity;
    }

    /**
     * 班级访问：管理员可访问全部班级，教师仅能访问已授权班级（members 中 role_in_class = TEACHER）。
     * 学生访问教学管理接口一律 403。
     */
    public ClassEntity requireStaffClassAccess(Long classId) {
        SecurityUser user = SecurityUtils.requireUser();
        ClassEntity entity = requireClassExists(classId);
        if ("ADMIN".equals(user.getRole())) {
            return entity;
        }
        if ("TEACHER".equals(user.getRole())) {
            if (classMapper.countMemberRole(classId, user.getId(), "TEACHER") != 1) {
                throw ApiException.forbidden("CLASS_FORBIDDEN", "您未被授权访问该班级，请联系管理员授权");
            }
            return entity;
        }
        throw ApiException.forbidden("FORBIDDEN", "无权访问该班级");
    }

    public Batch requireStaffBatchAccess(Long batchId) {
        Batch batch = batchMapper.findById(batchId);
        if (batch == null) {
            throw ApiException.notFound("BATCH_NOT_FOUND", "批次不存在");
        }
        requireStaffClassAccess(batch.getClassId());
        return batch;
    }

    public TestRecord requireStaffTestAccess(Long testId) {
        TestRecord test = testMapper.findById(testId);
        if (test == null) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        Batch batch = batchMapper.findById(test.getBatchId());
        if (batch == null) {
            throw ApiException.notFound("BATCH_NOT_FOUND", "批次不存在");
        }
        requireStaffClassAccess(batch.getClassId());
        return test;
    }

    public boolean isStaff(SecurityUser user) {
        return "TEACHER".equals(user.getRole()) || "ADMIN".equals(user.getRole());
    }
}
