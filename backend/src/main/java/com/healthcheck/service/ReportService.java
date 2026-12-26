package com.healthcheck.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.*;
import com.healthcheck.dto.ReportResponse;
import com.healthcheck.dto.ResultView;
import com.healthcheck.dto.ReportTaskResponse;
import com.healthcheck.mapper.*;
import com.healthcheck.report.ReportGenerationOutcome;
import com.healthcheck.report.ReportGenerator;
import com.healthcheck.report.ReportPromptContext;
import com.healthcheck.security.SecurityUser;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Slf4j
@Service
public class ReportService {

    private final ReportMapper reportMapper;
    private final TestMapper testMapper;
    private final ResultMapper resultMapper;
    private final ReportTipMapper reportTipMapper;
    private final RuleSetMapper ruleSetMapper;
    private final BatchMapper batchMapper;
    private final AccessService accessService;
    private final AuditService auditService;
    private final ReportGenerator reportGenerator;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final ThreadPoolTaskExecutor reportTaskExecutor;

    public ReportService(ReportMapper reportMapper, TestMapper testMapper, ResultMapper resultMapper,
                         ReportTipMapper reportTipMapper, RuleSetMapper ruleSetMapper, BatchMapper batchMapper,
                         AccessService accessService, AuditService auditService, ReportGenerator reportGenerator,
                         AppProperties appProperties, ObjectMapper objectMapper,
                         @Qualifier("reportTaskExecutor") ThreadPoolTaskExecutor reportTaskExecutor) {
        this.reportMapper = reportMapper;
        this.testMapper = testMapper;
        this.resultMapper = resultMapper;
        this.reportTipMapper = reportTipMapper;
        this.ruleSetMapper = ruleSetMapper;
        this.batchMapper = batchMapper;
        this.accessService = accessService;
        this.auditService = auditService;
        this.reportGenerator = reportGenerator;
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.reportTaskExecutor = reportTaskExecutor;
    }

    /**
     * 创建异步报告任务。报告状态独立于成绩状态；模型失败只影响报告来源（回退模板），不影响成绩。
     */
    public synchronized ReportTaskResponse createReportTask(Long testId) {
        TestRecord test = accessService.requireStaffTestAccess(testId);
        SecurityUser actor = accessService.requireUser();
        if (!"SCORED".equals(test.getStatus())) {
            throw ApiException.conflict("REPORT_NOT_AVAILABLE", "只有已评分且尚未复核通过的记录可以生成报告");
        }
        Report pending = reportMapper.findPendingByTestId(testId);
        if (pending != null) {
            return new ReportTaskResponse(pending.getId(), pending.getStatus());
        }
        reportMapper.supersedeActiveByTestId(testId);
        Report report = new Report();
        report.setTestId(testId);
        AppProperties.Model model = appProperties.getModel();
        report.setModelName(model.isExternalEnabled() && model.getName() != null && !model.getName().isBlank()
                ? model.getName() : "template-v1");
        report.setPromptVersion(model.getPromptVersion());
        report.setStatus("PENDING");
        report.setCreatedBy(actor.getId());
        reportMapper.insert(report);
        Long reportId = report.getId();
        reportTaskExecutor.execute(() -> processReportTask(reportId, testId));
        return new ReportTaskResponse(reportId, "PENDING");
    }

    public void processReportTask(Long reportId, Long testId) {
        Report report = reportMapper.findById(reportId);
        if (report == null || !"PENDING".equals(report.getStatus())) {
            return;
        }
        try {
            TestRecord test = testMapper.findById(testId);
            ReportPromptContext context = buildContext(test);
            ReportGenerationOutcome outcome = reportGenerator.generate(context);
            int updated = reportMapper.finish(reportId, outcome.status(), outcome.modelName(),
                    outcome.contentJson(), outcome.fallbackReason(), outcome.errorDetail());
            if (updated > 0) {
                auditService.log(report.getCreatedBy(), "REPORT_GENERATED", "REPORT", reportId,
                        "状态=" + outcome.status() + "，模型=" + outcome.modelName()
                                + (outcome.fallbackReason() == null ? "" : "，回退原因=" + outcome.fallbackReason()));
            }
        } catch (Exception ex) {
            log.error("生成报告任务失败 reportId={}", reportId, ex);
            finishWithGenericFallback(reportId, report.getCreatedBy());
        }
    }

    /**
     * 复核前确保存在已完成报告：若教师尚未触发生成任务，则同步使用固定模板回退，
     * 保证“教师预览复核后才允许学生查看”，同时模型故障不阻塞复核与发布。
     */
    public Report ensureFinishedReportForReview(Long testId, Long reviewerId) {
        Report finished = reportMapper.findLatestFinishedByTestId(testId);
        if (finished != null) {
            reportMapper.markReviewed(finished.getId(), reviewerId);
            finished.setReviewedBy(reviewerId);
            return finished;
        }
        reportMapper.supersedeActiveByTestId(testId);
        TestRecord test = testMapper.findById(testId);
        ReportPromptContext context = buildContext(test);
        ReportGenerationOutcome outcome = reportGenerator.templateOutcome(context, "AUTO_TEMPLATE_ON_REVIEW",
                "复核时尚未生成模型报告，系统自动采用固定模板供教师预览");
        Report report = new Report();
        report.setTestId(testId);
        report.setModelName("template-v1");
        report.setPromptVersion(appProperties.getModel().getPromptVersion());
        report.setStatus("PENDING");
        report.setCreatedBy(reviewerId);
        reportMapper.insert(report);
        reportMapper.finish(report.getId(), outcome.status(), outcome.modelName(), outcome.contentJson(),
                outcome.fallbackReason(), outcome.errorDetail());
        reportMapper.markReviewed(report.getId(), reviewerId);
        auditService.log(reviewerId, "REPORT_GENERATED", "REPORT", report.getId(),
                "复核时自动使用固定模板，原因=AUTO_TEMPLATE_ON_REVIEW");
        return reportMapper.findById(report.getId());
    }

    public void supersedeActiveReports(Long testId) {
        reportMapper.supersedeActiveByTestId(testId);
    }

    public ReportResponse getReport(Long reportId) {
        Report report = reportMapper.findById(reportId);
        if (report == null || "SUPERSEDED".equals(report.getStatus())) {
            throw ApiException.notFound("REPORT_NOT_FOUND", "报告不存在或已被新版本替代");
        }
        TestRecord test = testMapper.findById(report.getTestId());
        if (test == null) {
            throw ApiException.notFound("REPORT_NOT_FOUND", "报告不存在");
        }
        SecurityUser user = accessService.requireUser();
        boolean includeTechnical;
        if (accessService.isStaff(user)) {
            Batch batch = batchMapper.findById(test.getBatchId());
            accessService.requireStaffClassAccess(batch.getClassId());
            includeTechnical = true;
        } else if ("STUDENT".equals(user.getRole())) {
            if (!user.getId().equals(test.getStudentId())) {
                throw ApiException.forbidden("FORBIDDEN", "无权查看他人报告");
            }
            if (!(Boolean.TRUE.equals(test.getIsCurrent()) && "PUBLISHED".equals(test.getStatus()))) {
                throw ApiException.forbidden("REPORT_NOT_PUBLISHED", "报告尚未随成绩发布，暂不可查看");
            }
            includeTechnical = false;
        } else {
            throw ApiException.forbidden("FORBIDDEN", "无权查看该报告");
        }
        return toResponse(report, includeTechnical);
    }

    public ReportResponse latestForStaff(Long testId) {
        Report report = reportMapper.findLatestByTestId(testId);
        return report == null ? null : toResponse(report, true);
    }

    public ReportResponse latestFinishedForStudent(Long testId) {
        Report report = reportMapper.findLatestFinishedByTestId(testId);
        return report == null ? null : toResponse(report, false);
    }

    public ReportResponse toResponse(Report report, boolean includeTechnical) {
        Object content = null;
        if (report.getContent() != null && !report.getContent().isBlank()) {
            try {
                content = objectMapper.readTree(report.getContent());
            } catch (Exception ex) {
                content = report.getContent();
            }
        }
        return new ReportResponse(report.getId(), report.getTestId(), report.getStatus(), report.getModelName(),
                report.getPromptVersion(), report.getFallbackReason(),
                includeTechnical ? report.getErrorDetail() : null, content,
                report.getReviewedAt(), report.getCreatedAt(), report.getUpdatedAt());
    }

    /**
     * 构造模型输入上下文：仅项目编码、得分、可比较变化与已审核建议编号，不包含姓名、学号、班级、联系方式等。
     */
    public ReportPromptContext buildContext(TestRecord test) {
        if (test == null) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
        Set<String> derivedCodes = derivedCodes(ruleSet);
        Set<String> componentCodes = derivedComponentCodes(ruleSet);
        List<ResultView> views = resultMapper.findViewsByTestId(test.getId());
        List<ReportPromptContext.Fact> facts = new ArrayList<>();
        Map<String, BigDecimal> pointsByItem = new LinkedHashMap<>();
        int factSeq = 1;
        for (ResultView view : views) {
            if (derivedCodes.contains(view.getItemCode())) {
                continue;
            }
            if (view.getPoints() == null) {
                // 仅作为派生指标计算原料的辅助录入项（如 BMI 的 weight、height）不直接计分，跳过
                if (componentCodes.contains(view.getItemCode())) {
                    continue;
                }
                throw ApiException.conflict("REPORT_NOT_AVAILABLE", "体测记录尚未完成评分，无法生成报告");
            }
            String factCode = "F" + factSeq++;
            facts.add(new ReportPromptContext.Fact(factCode, view.getItemCode(), view.getItemName(), view.getPoints()));
            pointsByItem.put(view.getItemCode(), view.getPoints());
        }
        if (facts.isEmpty()) {
            throw ApiException.conflict("REPORT_NOT_AVAILABLE", "没有可用于报告的基础评分项目");
        }
        List<ReportPromptContext.Change> changes = new ArrayList<>();
        TestRecord previous = testMapper.findPreviousCurrentForChange(test.getBatchId(), test.getStudentId(),
                test.getId(), test.getRuleSetId());
        if (previous != null) {
            Map<String, BigDecimal> previousPoints = new HashMap<>();
            for (ResultView prev : resultMapper.findViewsByTestId(previous.getId())) {
                if (prev.getPoints() != null) {
                    previousPoints.put(prev.getItemCode(), prev.getPoints());
                }
            }
            for (ReportPromptContext.Fact fact : facts) {
                BigDecimal oldPoints = previousPoints.get(fact.itemCode());
                if (oldPoints != null) {
                    BigDecimal delta = fact.points().subtract(oldPoints);
                    if (delta.compareTo(BigDecimal.ZERO) != 0) {
                        changes.add(new ReportPromptContext.Change("F" + factSeq++, fact.itemCode(),
                                fact.itemName(), delta));
                    }
                }
            }
        }
        List<ReportPromptContext.Tip> tips = reportTipMapper.findApproved().stream()
                .map(t -> new ReportPromptContext.Tip(t.getCode(), t.getItemCode(), t.getTitle(), t.getContent()))
                .toList();
        return new ReportPromptContext(test.getGroupCode(), List.copyOf(facts), List.copyOf(changes), tips);
    }

    private Set<String> derivedCodes(RuleSet ruleSet) {
        Set<String> codes = new LinkedHashSet<>();
        if (ruleSet == null || ruleSet.getFormalConfig() == null || ruleSet.getFormalConfig().isBlank()) {
            return codes;
        }
        try {
            JsonNode derived = objectMapper.readTree(ruleSet.getFormalConfig()).path("derived");
            if (derived.isArray()) {
                for (JsonNode d : derived) {
                    if (d.path("itemCode").isTextual()) {
                        codes.add(d.path("itemCode").asText());
                    }
                }
            }
        } catch (Exception ignored) {
            // 规则配置损坏时按无派生指标处理，评分阶段会拦截
        }
        return codes;
    }

    /** 派生指标引用的全部组成项（含仅作计算原料、不计分的辅助录入项，如 BMI 的 weight、height）。 */
    private Set<String> derivedComponentCodes(RuleSet ruleSet) {
        Set<String> codes = new LinkedHashSet<>();
        if (ruleSet == null || ruleSet.getFormalConfig() == null || ruleSet.getFormalConfig().isBlank()) {
            return codes;
        }
        try {
            JsonNode derived = objectMapper.readTree(ruleSet.getFormalConfig()).path("derived");
            if (derived.isArray()) {
                for (JsonNode d : derived) {
                    JsonNode components = d.path("components");
                    if (components.isArray()) {
                        for (JsonNode c : components) {
                            if (c.path("itemCode").isTextual()) {
                                codes.add(c.path("itemCode").asText());
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
            // 规则配置损坏时按无派生指标处理，评分阶段会拦截
        }
        return codes;
    }

    private void finishWithGenericFallback(Long reportId, Long actorId) {
        try {
            String content = "{\"focus\":null,\"strength\":null,\"facts\":[],\"tip\":null,"
                    + "\"summary\":\"生成报告时遇到异常，暂使用固定提示，请联系教师重新生成。\","
                    + "\"source\":\"TEMPLATE\",\"generatedAt\":\"" + LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS)
                    + "\",\"resolved\":{\"facts\":[],\"focusName\":\"\",\"strengthName\":\"\",\"tipTitle\":\"\",\"tipText\":\"\"}}";
            int updated = reportMapper.finish(reportId, "FALLBACK", "template-v1", content,
                    "GENERATION_ERROR", "报告任务内部异常，已回退固定提示");
            if (updated > 0) {
                auditService.log(actorId, "REPORT_GENERATED", "REPORT", reportId, "状态=FALLBACK，回退原因=GENERATION_ERROR");
            }
        } catch (Exception ex) {
            log.error("写入兜底报告失败 reportId={}", reportId, ex);
        }
    }
}
