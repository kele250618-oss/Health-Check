package com.healthcheck.service;

import com.healthcheck.domain.Batch;
import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.Exemption;
import com.healthcheck.domain.User;
import com.healthcheck.dto.DashboardResponse;
import com.healthcheck.dto.TestListRow;
import com.healthcheck.mapper.*;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
@RequiredArgsConstructor
public class DashboardService {

    private final UserMapper userMapper;
    private final ClassMapper classMapper;
    private final ItemMapper itemMapper;
    private final RuleSetMapper ruleSetMapper;
    private final BatchMapper batchMapper;
    private final TestMapper testMapper;
    private final ExemptionMapper exemptionMapper;
    private final AccessService accessService;

    public DashboardResponse summary() {
        SecurityUser user = accessService.requireUser();
        Map<String, Long> metrics = new LinkedHashMap<>();
        switch (user.getRole()) {
            case "ADMIN" -> {
                metrics.put("users", userMapper.countAll());
                metrics.put("students", userMapper.countByRole("STUDENT"));
                metrics.put("teachers", userMapper.countByRole("TEACHER"));
                metrics.put("classes", classMapper.countAll());
                metrics.put("items", itemMapper.countAll());
                metrics.put("ruleSets", ruleSetMapper.countAll());
                metrics.put("enabledRuleSets", ruleSetMapper.countEnabled());
                metrics.put("batches", batchMapper.countAll());
                metrics.put("tests", testMapper.countAll());
                metrics.put("draftTests", testMapper.countByStatus("DRAFT"));
                metrics.put("scoredTests", testMapper.countByStatus("SCORED"));
                metrics.put("reviewedTests", testMapper.countByStatus("REVIEWED"));
                metrics.put("publishedTests", testMapper.countByStatus("PUBLISHED"));
                metrics.put("archivedTests", testMapper.countByStatus("ARCHIVED"));
                metrics.put("pendingExemptions", (long) exemptionMapper.findAllViews("PENDING").size());
            }
            case "TEACHER" -> {
                List<ClassEntity> classes = classMapper.findByMember(user.getId(), "TEACHER");
                List<Batch> batches = batchMapper.findByTeacher(user.getId());
                Set<Long> studentIds = new HashSet<>();
                for (ClassEntity c : classes) {
                    classMapper.findStudents(c.getId()).forEach(s -> studentIds.add(s.getId()));
                }
                long draft = 0, scored = 0, reviewed = 0, published = 0;
                long pendingExemptions = 0;
                for (Batch b : batches) {
                    pendingExemptions += exemptionMapper.countByBatchAndStatus(b.getId(), "PENDING");
                    for (TestListRow row : testMapper.findLatestByBatch(b.getId(), null, null)) {
                        switch (row.getStatus()) {
                            case "DRAFT" -> draft++;
                            case "SCORED" -> scored++;
                            case "REVIEWED" -> reviewed++;
                            case "PUBLISHED" -> published++;
                            default -> {
                            }
                        }
                    }
                }
                metrics.put("classes", (long) classes.size());
                metrics.put("batches", (long) batches.size());
                metrics.put("students", (long) studentIds.size());
                metrics.put("draftTests", draft);
                metrics.put("scoredTests", scored);
                metrics.put("reviewedTests", reviewed);
                metrics.put("publishedTests", published);
                metrics.put("pendingExemptions", pendingExemptions);
            }
            case "GENERAL_USER", "ACADEMIC_AFFAIRS" -> {
                // 普通用户与院系教务无体测业务概览指标，仅保留个人中心与通知能力
            }
            default -> {
                List<Long> published = testMapper.findCurrentPublishedByStudent(user.getId()).stream()
                        .map(t -> t.getId()).toList();
                long openBatches = batchMapper.findByStudent(user.getId()).stream()
                        .filter(b -> "OPEN".equals(b.getStatus())).count();
                long pendingExemptions = exemptionMapper.findViewsByStudent(user.getId()).stream()
                        .filter(e -> "PENDING".equals(e.getStatus())).count();
                metrics.put("publishedTests", (long) published.size());
                metrics.put("openBatches", openBatches);
                metrics.put("pendingExemptions", pendingExemptions);
            }
        }
        return new DashboardResponse(user.getRole(), metrics);
    }
}
