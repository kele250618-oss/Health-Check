package com.healthcheck.ext.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.Batch;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.growth.service.GrowthAccessService;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import com.healthcheck.service.AccessService;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * V2.0 扩展开关、角色与数据归属校验。
 */
@Service
public class ExtAccessService {

    private final AppProperties appProperties;
    private final AccessService accessService;
    private final TestMapper testMapper;
    private final BatchMapper batchMapper;
    private final GrowthAccessService growthAccessService;
    private final ExtFeatureFlagService featureFlagService;

    public ExtAccessService(AppProperties appProperties, AccessService accessService,
                            TestMapper testMapper, BatchMapper batchMapper,
                            GrowthAccessService growthAccessService, ExtFeatureFlagService featureFlagService) {
        this.appProperties = appProperties;
        this.accessService = accessService;
        this.testMapper = testMapper;
        this.batchMapper = batchMapper;
        this.growthAccessService = growthAccessService;
        this.featureFlagService = featureFlagService;
    }

    /**
     * 数据库级灰度开关（10s 内生效）：业务关闭时由调用方回退纯规则或拒绝访问。
     */
    public boolean isBizFeatureEnabled(String bizType, Long classId) {
        String flagKey = ExtFeatureFlagService.flagKeyForBiz(bizType);
        if (flagKey == null) {
            return true;
        }
        return featureFlagService.isEnabled(flagKey, classId);
    }

    /**
     * 敏感用途单独授权校验（LOCATION / SCREENING 等）：未授权返回 403 CONSENT_REQUIRED。
     */
    public void requirePurposeConsent(SecurityUser user, String purpose) {
        growthAccessService.requireConsent(user.getId(), purpose);
    }

    public SecurityUser requireSuperAdmin() {
        SecurityUser user = SecurityUtils.requireUser();
        if (!"ADMIN".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "仅系统管理员可执行该操作");
        }
        String logins = appProperties.getExtV2().getSuperAdminLogins();
        Set<String> allowed = Arrays.stream((logins == null ? "admin" : logins).split(","))
                .map(String::trim).filter(s -> !s.isEmpty()).collect(Collectors.toSet());
        if (!allowed.contains(user.getLogin())) {
            throw ApiException.forbidden("SUPER_ADMIN_REQUIRED", "当前账号不在模型管理白名单内，仅超级管理员可操作");
        }
        return user;
    }

    public SecurityUser requireStudent() {
        SecurityUser user = SecurityUtils.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "仅学生本人可使用该功能");
        }
        return user;
    }

    public SecurityUser requireStaff() {
        SecurityUser user = SecurityUtils.requireUser();
        if (!accessService.isStaff(user)) {
            throw ApiException.forbidden("FORBIDDEN", "仅教师或管理员可使用该功能");
        }
        return user;
    }

    public void requireEnabled(String bizType, Long classId) {
        if (!appProperties.getExtV2().isEnabled()) {
            throw ApiException.forbidden("EXT_V2_DISABLED", "V2.0 扩展功能未启用，请先在服务端开启 EXT_V2_ENABLED；既有体测功能不受影响");
        }
        if (bizType != null && containsToken(appProperties.getExtV2().getDisabledBizTypes(), bizType)) {
            throw ApiException.forbidden("EXT_BIZ_DISABLED", "业务 " + bizType + " 已临时停用（灰度回退），请使用规则结果");
        }
        if (classId != null && containsToken(appProperties.getExtV2().getDisabledClassIds(), String.valueOf(classId))) {
            throw ApiException.forbidden("EXT_CLASS_DISABLED", "当前班级的扩展功能已临时停用（灰度回退）");
        }
    }

    public TestRecord requireStudentPublishedTest(SecurityUser user, Long testId) {
        TestRecord test = testMapper.findById(testId);
        if (test == null || !test.getStudentId().equals(user.getId())) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在或不属于当前学生");
        }
        if (!"PUBLISHED".equals(test.getStatus()) || !Boolean.TRUE.equals(test.getIsCurrent())) {
            throw ApiException.unprocessable("TEST_NOT_PUBLISHED", "仅已发布且当前生效的体测成绩可用于分析");
        }
        return test;
    }

    public TestRecord requireStudentLatestPublishedTest(SecurityUser user, Long testId) {
        if (testId != null) {
            return requireStudentPublishedTest(user, testId);
        }
        TestRecord latest = null;
        var summaries = testMapper.findCurrentPublishedByStudent(user.getId());
        if (summaries != null && !summaries.isEmpty()) {
            latest = testMapper.findById(summaries.get(0).getId());
        }
        if (latest == null) {
            throw ApiException.unprocessable("NO_PUBLISHED_TEST", "暂无已发布且当前生效的体测成绩，无法生成分析");
        }
        return latest;
    }

    public TestRecord requireStaffTest(Long testId) {
        return accessService.requireStaffTestAccess(testId);
    }

    public Long classIdOf(TestRecord test) {
        Batch batch = batchMapper.findById(test.getBatchId());
        return batch == null ? null : batch.getClassId();
    }

    public void requireStudentEnabled(SecurityUser user, String bizType, TestRecord test) {
        requireEnabled(bizType, classIdOf(test));
    }

    private static boolean containsToken(String csv, String token) {
        if (csv == null || csv.isBlank()) {
            return false;
        }
        return Arrays.stream(csv.split(",")).map(String::trim).filter(s -> !s.isEmpty())
                .anyMatch(s -> s.equalsIgnoreCase(token));
    }
}