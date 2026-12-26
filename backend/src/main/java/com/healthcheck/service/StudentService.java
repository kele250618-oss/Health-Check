package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.domain.*;
import com.healthcheck.dto.ExemptionView;
import com.healthcheck.dto.MyTestSummary;
import com.healthcheck.dto.StudentBatchView;
import com.healthcheck.dto.StudentTestDetailResponse;
import com.healthcheck.mapper.*;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class StudentService {

    private final TestMapper testMapper;
    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final ExemptionMapper exemptionMapper;
    private final RuleSetMapper ruleSetMapper;
    private final ReportService reportService;
    private final TestQueryService testQueryService;
    private final AccessService accessService;

    public List<MyTestSummary> myTests() {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        List<MyTestSummary> tests = testMapper.findCurrentPublishedByStudent(user.getId());
        return tests;
    }

    public StudentTestDetailResponse myTestDetail(Long testId) {
        return testQueryService.getStudentDetail(testId);
    }

    public List<StudentBatchView> myBatches() {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        List<StudentBatchView> result = new ArrayList<>();
        List<ExemptionView> exemptions = exemptionMapper.findViewsByStudent(user.getId());
        Map<Long, ExemptionView> exemptionByBatch = new HashMap<>();
        exemptions.forEach(e -> exemptionByBatch.put(e.getBatchId(), e));
        for (Batch batch : batchMapper.findByStudent(user.getId())) {
            ClassEntity classEntity = classMapper.findById(batch.getClassId());
            RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
            TestRecord current = testMapper.findCurrentPublished(batch.getId(), user.getId());
            ExemptionView ex = exemptionByBatch.get(batch.getId());
            result.add(new StudentBatchView(batch.getId(), batch.getName(), batch.getTerm(), batch.getStatus(),
                    batch.getMode(), batch.getRuleSetId(), ruleSet == null ? null : ruleSet.getName(),
                    classEntity == null ? null : classEntity.getName(), current != null,
                    current == null ? null : current.getId(), current == null ? null : current.getTotal(),
                    ex == null ? null : ex.getStatus(), ex == null ? null : ex.getReason(),
                    ex == null ? null : ex.getReviewedAt()));
        }
        return result;
    }
}
