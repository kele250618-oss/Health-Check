package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.*;
import com.healthcheck.dto.*;
import com.healthcheck.mapper.*;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.scoring.Measurement;
import com.healthcheck.service.scoring.ScoringException;
import com.healthcheck.service.scoring.ScoringOutcome;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

@Service
@RequiredArgsConstructor
public class TestService {

    private final TestMapper testMapper;
    private final ResultMapper resultMapper;
    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final RuleMapper ruleMapper;
    private final RuleSetMapper ruleSetMapper;
    private final ItemMapper itemMapper;
    private final ExemptionMapper exemptionMapper;
    private final ScoringEngine scoringEngine;
    private final RuleValidationService ruleValidationService;
    private final TestQueryService testQueryService;
    private final ReportService reportService;
    private final AccessService accessService;
    private final AuditService auditService;
    private final NotificationService notificationService;
    private final ScoreAppealMapper scoreAppealMapper;
    private final StudentGroupResolver studentGroupResolver;

    public List<TestListRow> listBatchTests(Long batchId, String status, String keyword) {
        accessService.requireStaffBatchAccess(batchId);
        String normalizedStatus = status == null || status.isBlank() ? null : status.trim().toUpperCase();
        String kw = keyword == null || keyword.isBlank() ? null : keyword.trim();
        return testMapper.findLatestByBatch(batchId, normalizedStatus, kw);
    }

    @Transactional
    public TestDetailResponse createTest(Long batchId, TestCreateRequest request) {
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        SecurityUser actor = accessService.requireUser();
        ClassEntity classEntity = accessService.requireClassExists(batch.getClassId());
        String attemptType = request.attemptType() == null || request.attemptType().isBlank()
                ? "REGULAR" : request.attemptType();
        User student = userMapper.findById(request.studentId());
        if (student == null || !"STUDENT".equals(student.getRole())) {
            throw ApiException.unprocessable("INVALID_STUDENT", "所选账号不是学生");
        }
        if (!Boolean.TRUE.equals(student.getEnabled())) {
            throw ApiException.unprocessable("STUDENT_DISABLED", "学生账号已停用");
        }
        if (classMapper.countMemberRole(classEntity.getId(), student.getId(), "STUDENT") != 1) {
            throw ApiException.unprocessable("STUDENT_NOT_IN_CLASS", "该学生不在本批次所属班级中");
        }
        Exemption exemption = exemptionMapper.findByBatchAndStudent(batchId, student.getId());
        if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
            throw ApiException.conflict("EXEMPTION_APPROVED", "该生免测申请已批准，不能创建体测记录");
        }
        if ("REGULAR".equals(attemptType) && "CLOSED".equals(batch.getStatus())) {
            throw ApiException.conflict("BATCH_CLOSED", "批次已关闭，不能新增常规体测记录；如需补测请使用补测流程");
        }
        List<TestRecord> locked = testMapper.findByBatchAndStudentForUpdate(batchId, student.getId());
        for (TestRecord t : locked) {
            if (Set.of("DRAFT", "SCORED", "REVIEWED").contains(t.getStatus())) {
                throw ApiException.conflict("ACTIVE_TEST_EXISTS", "该生在本批次已有进行中的体测记录（修订 " + t.getRevision() + "），请先处理");
            }
        }
        TestRecord current = locked.stream().filter(t -> Boolean.TRUE.equals(t.getIsCurrent()) && "PUBLISHED".equals(t.getStatus()))
                .findFirst().orElse(null);
        Long baseTestId = null;
        if ("REGULAR".equals(attemptType)) {
            if (current != null) {
                throw ApiException.conflict("CURRENT_PUBLISHED_EXISTS", "该生已有当前发布成绩，请使用更正流程创建新修订");
            }
        } else {
            baseTestId = current == null ? null : current.getId();
        }
        int maxRevision = locked.stream().mapToInt(TestRecord::getRevision).max().orElse(0);
        RuleSet batchRuleSet = ruleSetMapper.findById(batch.getRuleSetId());
        TestRecord test = new TestRecord();
        test.setBatchId(batchId);
        test.setStudentId(student.getId());
        test.setRevision(maxRevision + 1);
        test.setGroupCode(studentGroupResolver.resolve(classEntity, student, batchRuleSet));
        test.setRuleSetId(batch.getRuleSetId());
        test.setStatus("DRAFT");
        test.setAttemptType(attemptType);
        test.setTotal(null);
        test.setBonusPoints(BigDecimal.ZERO);
        test.setGrade(null);
        test.setIsCurrent(false);
        test.setBaseTestId(baseTestId);
        test.setLockVersion(0);
        test.setCreatedBy(actor.getId());
        testMapper.insert(test);
        auditService.log(actor.getId(), "TEST_CREATE", "TEST", test.getId(),
                ("MAKEUP".equals(attemptType) ? "创建补测草稿" : "创建体测草稿") + "，批次=" + batchId
                        + "，修订=" + test.getRevision() + "，基准版本=" + baseTestId);
        if ("MAKEUP".equals(attemptType)) {
            // 站内通知（EXAM-04）：补测安排告知学生本人；写失败不影响主流程
            notificationService.notify(student.getId(), NotificationService.TYPE_MAKEUP_CREATED,
                    "补测安排已创建",
                    "教师为你在批次「" + batch.getName() + "」创建了补测记录（修订 " + test.getRevision()
                            + "），完成录入评分并发布后可在历史成绩中查看。",
                    "/student/history");
        }
        return testQueryService.buildStaffDetail(testMapper.findById(test.getId()));
    }

    @Transactional
    public TestDetailResponse updateResults(Long testId, UpdateResultsRequest request) {
        TestRecord initial = accessService.requireStaffTestAccess(testId);
        TestRecord test = lockRangeAndGet(initial);
        SecurityUser actor = accessService.requireUser();
        Batch batch = batchMapper.findById(test.getBatchId());
        if (!Set.of("DRAFT", "SCORED").contains(test.getStatus())) {
            throw ApiException.conflict("TEST_NOT_EDITABLE", "当前状态为 " + test.getStatus() + "，只有草稿或已评分未复核的记录可以修改录入值");
        }
        if ("CLOSED".equals(batch.getStatus()) && "REGULAR".equals(test.getAttemptType()) && test.getBaseTestId() == null) {
            throw ApiException.conflict("BATCH_CLOSED", "批次已关闭，不能修改常规体测录入值");
        }
        Exemption exemption = exemptionMapper.findByBatchAndStudent(test.getBatchId(), test.getStudentId());
        if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
            throw ApiException.conflict("EXEMPTION_APPROVED", "该生免测申请已批准，不能录入成绩");
        }
        RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
        TestQueryService.ParsedFormalConfig parsed = testQueryService.parseFormal(ruleSet);
        Set<String> requiredBase = testQueryService.requiredBaseCodes(test.getGroupCode(), ruleSet, parsed);
        Map<String, Rule> ruleByItem = new LinkedHashMap<>();
        for (Rule rule : ruleMapper.findByRuleSetId(test.getRuleSetId())) {
            if (test.getGroupCode().equals(rule.getGroupCode())) {
                ruleByItem.putIfAbsent(rule.getItemCode(), rule);
            }
        }
        Map<String, Item> itemByCode = new HashMap<>();
        Map<String, String> itemNames = new HashMap<>();
        for (Item item : itemMapper.findAll()) {
            itemByCode.put(item.getCode(), item);
            itemNames.put(item.getCode(), item.getName());
        }

        List<FieldErrorItem> errors = new ArrayList<>();
        Map<String, ResultInput> normalized = new LinkedHashMap<>();
        for (ResultInput input : request.results()) {
            String code = input.itemCode() == null ? "" : input.itemCode().trim();
            if (normalized.containsKey(code)) {
                errors.add(new FieldErrorItem(code, "同一项目不能重复提交"));
                continue;
            }
            if (parsed.derivedCodes().contains(code) || !requiredBase.contains(code)) {
                errors.add(new FieldErrorItem(code, "项目 " + code + " 不是本批次可录入的必测项目"));
                continue;
            }
            Item item = itemByCode.get(code);
            Rule rule = ruleByItem.get(code);
            String expectedUnit = rule != null ? rule.getUnit() : (item == null ? null : item.getUnit());
            if (expectedUnit == null) {
                errors.add(new FieldErrorItem(code, "项目未配置评分区间"));
                continue;
            }
            boolean allowNonPositive = item != null && Boolean.TRUE.equals(item.getAllowNonPositive());
            BigDecimal normalizedValue;
            try {
                normalizedValue = MeasurementPrecision.normalize(ruleSet, item, input.value(), allowNonPositive);
            } catch (IllegalArgumentException ex) {
                errors.add(new FieldErrorItem(code, ex.getMessage()));
                continue;
            }
            String unit = input.unit() == null ? "" : input.unit().trim();
            if (!expectedUnit.equals(unit)) {
                String name = itemNames.getOrDefault(code, code);
                errors.add(new FieldErrorItem(code + ".unit",
                        "「" + name + "」单位应为 " + expectedUnit + "，收到 " + (unit.isEmpty() ? "空" : unit) + "；禁止自动换算"));
            }
            normalized.put(code, new ResultInput(code, normalizedValue, unit));
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "录入值校验失败，请修正后重试", errors);
        }

        Map<String, ResultRecord> existing = new HashMap<>();
        for (ResultRecord record : resultMapper.findRawByTestId(testId)) {
            existing.put(record.getItemCode(), record);
        }
        // 删除本次未提交的旧明细（包括旧的派生指标行）
        for (String code : existing.keySet()) {
            if (!normalized.containsKey(code)) {
                resultMapper.deleteByTestAndItem(testId, code);
            }
        }
        for (ResultInput input : normalized.values()) {
            BigDecimal value = input.value().setScale(2, RoundingMode.UNNECESSARY);
            if (existing.containsKey(input.itemCode())) {
                resultMapper.updateRaw(testId, input.itemCode(), value, input.unit());
            } else {
                ResultRecord record = new ResultRecord();
                record.setTestId(testId);
                record.setItemCode(input.itemCode());
                record.setValue(value);
                record.setUnit(input.unit());
                resultMapper.insert(record);
            }
        }
        testMapper.resetToDraft(testId);
        reportService.supersedeActiveReports(testId);
        auditService.log(actor.getId(), "TEST_RESULTS_UPDATE", "TEST", testId,
                "更新录入值 " + normalized.size() + " 项，原状态=" + test.getStatus());
        return testQueryService.buildStaffDetail(testMapper.findById(testId));
    }

    @Transactional
    public TestDetailResponse score(Long testId) {
        TestRecord initial = accessService.requireStaffTestAccess(testId);
        TestRecord test = lockRangeAndGet(initial);
        SecurityUser actor = accessService.requireUser();
        if (!Set.of("DRAFT", "SCORED").contains(test.getStatus())) {
            throw ApiException.conflict("TEST_NOT_SCORABLE", "当前状态为 " + test.getStatus() + "，不能重新计算评分");
        }
        Exemption exemption = exemptionMapper.findByBatchAndStudent(test.getBatchId(), test.getStudentId());
        if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
            throw ApiException.conflict("EXEMPTION_APPROVED", "该生免测申请已批准，不能计算评分");
        }
        RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
        List<Rule> rules = ruleMapper.findByRuleSetId(test.getRuleSetId());
        List<ResultRecord> raw = resultMapper.findRawByTestId(testId);
        TestQueryService.ParsedFormalConfig parsed = testQueryService.parseFormal(ruleSet);
        Set<String> requiredBase = testQueryService.requiredBaseCodes(test.getGroupCode(), ruleSet, parsed);
        // 只把基础必测项目交给评分引擎；派生指标由引擎重新计算，不能作为录入项
        List<Measurement> measurements = raw.stream()
                .filter(r -> requiredBase.contains(r.getItemCode()))
                .map(r -> new Measurement(r.getItemCode(), r.getValue(), r.getUnit())).toList();
        Set<String> allowNonPositive = new HashSet<>();
        List<Item> scoreItems = itemMapper.findAll();
        for (Item item : scoreItems) {
            if (Boolean.TRUE.equals(item.getAllowNonPositive())) {
                allowNonPositive.add(item.getCode());
            }
        }

        ScoringOutcome outcome;
        try {
            outcome = scoringEngine.score(ruleSet, test.getGroupCode(), rules, measurements, allowNonPositive, scoreItems);
        } catch (ScoringException ex) {
            if ("MISSING_ITEMS".equals(ex.getCode())) {
                if (!"DRAFT".equals(test.getStatus()) || test.getTotal() != null) {
                    resultMapper.resetScoringByTestId(testId);
                    testMapper.resetToDraft(testId);
                    reportService.supersedeActiveReports(testId);
                }
                Map<String, String> names = new HashMap<>();
                itemMapper.findAll().forEach(i -> names.put(i.getCode(), i.getName()));
                List<FieldErrorItem> fields = ex.getFieldErrors().stream()
                        .map(f -> new FieldErrorItem(f.field(), "缺少必测项目：" + names.getOrDefault(f.field(), f.field())))
                        .toList();
                String missingNames = fields.stream().map(FieldErrorItem::message)
                        .map(m -> m.substring("缺少必测项目：".length()))
                        .reduce((a, b) -> a + "、" + b).orElse("");
                throw ApiException.unprocessable("MISSING_ITEMS",
                        "缺少必测项目：" + missingNames + "，总分保持为空且无法发布", fields);
            }
            throw ApiException.unprocessable(ex.getCode(), ex.getMessage(), ex.getFieldErrors());
        }

        Map<String, ResultRecord> existing = new HashMap<>();
        for (ResultRecord record : resultMapper.findRawByTestId(testId)) {
            existing.put(record.getItemCode(), record);
        }
        for (ScoringOutcome.ScoredItem item : outcome.items()) {
            ResultRecord record = existing.get(item.itemCode());
            if (record != null) {
                resultMapper.updateScore(record.getId(), item.ruleId(), item.points(), item.contribution());
            } else {
                ResultRecord derived = new ResultRecord();
                derived.setTestId(testId);
                derived.setItemCode(item.itemCode());
                derived.setValue(item.value());
                derived.setUnit(item.unit());
                derived.setRuleId(item.ruleId());
                derived.setPoints(item.points());
                derived.setContribution(item.contribution());
                resultMapper.insert(derived);
            }
        }
        testMapper.updateScore(testId, outcome.total(), outcome.bonusPoints(), outcome.grade());
        reportService.supersedeActiveReports(testId);
        auditService.log(actor.getId(), "TEST_SCORED", "TEST", testId,
                "计算评分：总分 " + outcome.total().toPlainString() + "，规则 " + ruleSet.getCode()
                        + " v" + ruleSet.getVersion() + "，加分 " + outcome.bonusPoints().toPlainString());
        return testQueryService.buildStaffDetail(testMapper.findById(testId));
    }

    @Transactional
    public TestDetailResponse review(Long testId, ReviewRequest request) {
        TestRecord initial = accessService.requireStaffTestAccess(testId);
        TestRecord test = lockRangeAndGet(initial);
        SecurityUser actor = accessService.requireUser();
        checkExpectedVersion(test, request == null ? null : request.expectedVersion());
        if (!"SCORED".equals(test.getStatus())) {
            throw ApiException.conflict("TEST_NOT_REVIEWABLE", "仅已评分记录可以复核，当前状态为 " + test.getStatus());
        }
        Exemption exemption = exemptionMapper.findByBatchAndStudent(test.getBatchId(), test.getStudentId());
        if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
            throw ApiException.conflict("EXEMPTION_APPROVED", "该生免测申请已批准，不能复核体测成绩");
        }
        Report report = reportService.ensureFinishedReportForReview(testId, actor.getId());
        String comment = request == null || request.comment() == null || request.comment().isBlank()
                ? null : request.comment().trim();
        testMapper.updateReviewed(testId, actor.getId(), comment);
        auditService.log(actor.getId(), "TEST_REVIEWED", "TEST", testId,
                "复核通过，报告=" + report.getId() + "（" + report.getStatus() + "），修订版本=" + test.getRevision());
        return testQueryService.buildStaffDetail(testMapper.findById(testId));
    }

    @Transactional
    public TestDetailResponse publish(Long testId, PublishRequest request) {
        TestRecord initial = accessService.requireStaffTestAccess(testId);
        List<TestRecord> locked = testMapper.findByBatchAndStudentForUpdate(initial.getBatchId(), initial.getStudentId());
        TestRecord test = locked.stream().filter(t -> t.getId().equals(testId)).findFirst()
                .orElseThrow(() -> ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在"));
        SecurityUser actor = accessService.requireUser();
        Integer expectedVersion = request == null ? null : request.expectedVersion();
        if (expectedVersion != null && !expectedVersion.equals(test.getLockVersion())) {
            throw ApiException.conflict("VERSION_CONFLICT", "成绩版本已变化，请刷新后重试");
        }
        if ("PUBLISHED".equals(test.getStatus())) {
            throw ApiException.conflict("VERSION_CONFLICT", "该版本已发布或版本已变化，请刷新后重试");
        }
        if (!"REVIEWED".equals(test.getStatus())) {
            throw ApiException.conflict("TEST_NOT_PUBLISHABLE", "仅已复核记录可以发布，当前状态为 " + test.getStatus());
        }
        Exemption exemption = exemptionMapper.findByBatchAndStudent(test.getBatchId(), test.getStudentId());
        if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
            throw ApiException.conflict("EXEMPTION_APPROVED", "该生免测申请已批准，不能发布体测成绩");
        }
        RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
        if (!Boolean.TRUE.equals(ruleSet.getIsDemo())) {
            RuleValidationResponse validation = ruleValidationService.validate(ruleSet,
                    ruleMapper.findByRuleSetId(ruleSet.getId()), itemMapper.findAll());
            if (!validation.valid()) {
                List<FieldErrorItem> fields = validation.issues().stream()
                        .map(i -> new FieldErrorItem(i.code(), i.message())).toList();
                throw ApiException.unprocessable("FORMAL_CONFIG_INVALID",
                        "正式规则配置未通过校验，禁止正式发布", fields);
            }
        }
        ReportResponse report = reportService.latestForStaff(testId);
        if (report == null || !Set.of("COMPLETED", "FALLBACK").contains(report.status())
                || report.reviewedAt() == null) {
            throw ApiException.unprocessable("REPORT_NOT_REVIEWED", "报告尚未完成并经教师预览复核，不能发布成绩");
        }
        TestRecord current = locked.stream()
                .filter(t -> !t.getId().equals(testId) && Boolean.TRUE.equals(t.getIsCurrent()) && "PUBLISHED".equals(t.getStatus()))
                .findFirst().orElse(null);
        Long oldId = null;
        if (current != null) {
            if (test.getBaseTestId() == null || !test.getBaseTestId().equals(current.getId())) {
                throw ApiException.conflict("VERSION_CONFLICT", "当前发布版本已变化，该修订已失效，请重新创建修订");
            }
            testMapper.archive(current.getId());
            oldId = current.getId();
            auditService.log(actor.getId(), "TEST_ARCHIVED", "TEST", current.getId(),
                    "被修订版本 " + testId + " 替代，归档旧版");
        } else if (test.getBaseTestId() != null) {
            throw ApiException.conflict("VERSION_CONFLICT", "基准版本已不再是当前发布版本，请重新创建修订");
        }
        testMapper.publish(testId, actor.getId());
        auditService.log(actor.getId(), "TEST_PUBLISHED", "TEST", testId,
                "发布修订 " + test.getRevision() + (oldId == null ? "（首次发布）" : "，替代旧版 " + oldId));
        Batch publishBatch = batchMapper.findById(test.getBatchId());
        String publishBatchName = publishBatch == null ? String.valueOf(test.getBatchId()) : publishBatch.getName();
        // 站内通知（EXAM-04）：成绩发布告知学生本人；写失败不影响发布主流程
        notificationService.notify(test.getStudentId(), NotificationService.TYPE_REPORT_PUBLISHED,
                "体测成绩已发布",
                "批次「" + publishBatchName + "」修订 " + test.getRevision()
                        + " 的成绩已发布，可查看报告与历史成绩。",
                "/student/history");
        // EXAM-03：更正修订发布后，旧成绩上 PENDING/ACCEPTED 的申诉自动办结为 CORRECTED。
        // 直接使用 ScoreAppealMapper + AuditService + NotificationService，避免 TestService 依赖 ScoreAppealService 形成环。
        if (oldId != null) {
            for (ScoreAppeal appeal : scoreAppealMapper.findOpenByTestId(oldId)) {
                if (scoreAppealMapper.markCorrected(appeal.getId(), testId, "更正成绩已发布") == 0) {
                    continue;
                }
                auditService.log(actor.getId(), "SCORE_APPEAL_CORRECTED", "SCORE_APPEAL", appeal.getId(),
                        "更正修订 " + testId + " 已发布，原成绩版本 " + oldId + " 的申诉自动办结");
                notificationService.notify(appeal.getStudentId(), NotificationService.TYPE_SCORE_APPEAL_CORRECTED,
                        "成绩更正已发布",
                        "批次「" + publishBatchName + "」修订 " + test.getRevision()
                                + " 的成绩已更正并发布，可查看最新成绩。",
                        "/student/history?tab=appeals");
            }
        }
        return testQueryService.buildStaffDetail(testMapper.findById(testId));
    }

    @Transactional
    public TestDetailResponse createRevision(Long testId, RevisionRequest request) {
        TestRecord initial = accessService.requireStaffTestAccess(testId);
        List<TestRecord> locked = testMapper.findByBatchAndStudentForUpdate(initial.getBatchId(), initial.getStudentId());
        TestRecord source = locked.stream().filter(t -> t.getId().equals(testId)).findFirst()
                .orElseThrow(() -> ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在"));
        SecurityUser actor = accessService.requireUser();
        if (!(Boolean.TRUE.equals(source.getIsCurrent()) && "PUBLISHED".equals(source.getStatus()))) {
            throw ApiException.conflict("NOT_CURRENT_PUBLISHED", "仅当前已发布版本可以创建更正修订");
        }
        Exemption exemption = exemptionMapper.findByBatchAndStudent(source.getBatchId(), source.getStudentId());
        if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
            throw ApiException.conflict("EXEMPTION_APPROVED", "该生免测申请已批准，不能更正体测成绩");
        }
        for (TestRecord t : locked) {
            if (t.getRevision() > source.getRevision() && Set.of("DRAFT", "SCORED", "REVIEWED").contains(t.getStatus())) {
                throw ApiException.conflict("ACTIVE_REVISION_EXISTS",
                        "该生已存在进行中的更正修订（修订 " + t.getRevision() + "，状态 " + t.getStatus() + "），请先完成或处理");
            }
        }
        int maxRevision = locked.stream().mapToInt(TestRecord::getRevision).max().orElse(source.getRevision());
        TestRecord revision = new TestRecord();
        revision.setBatchId(source.getBatchId());
        revision.setStudentId(source.getStudentId());
        revision.setRevision(maxRevision + 1);
        revision.setGroupCode(source.getGroupCode());
        revision.setRuleSetId(source.getRuleSetId());
        revision.setStatus("DRAFT");
        revision.setAttemptType("REGULAR");
        revision.setTotal(null);
        revision.setBonusPoints(BigDecimal.ZERO);
        revision.setGrade(null);
        revision.setIsCurrent(false);
        revision.setBaseTestId(source.getId());
        revision.setLockVersion(0);
        revision.setCreatedBy(actor.getId());
        testMapper.insert(revision);
        RuleSet ruleSet = ruleSetMapper.findById(source.getRuleSetId());
        Set<String> derivedCodes = testQueryService.parseFormal(ruleSet).derivedCodes();
        for (ResultRecord old : resultMapper.findRawByTestId(source.getId())) {
            if (derivedCodes.contains(old.getItemCode())) {
                continue;
            }
            ResultRecord copy = new ResultRecord();
            copy.setTestId(revision.getId());
            copy.setItemCode(old.getItemCode());
            copy.setValue(old.getValue());
            copy.setUnit(old.getUnit());
            resultMapper.insert(copy);
        }
        auditService.log(actor.getId(), "TEST_REVISION_CREATED", "TEST", revision.getId(),
                "更正原因：" + request.reason().trim() + "；基准版本=" + source.getId() + "，新修订=" + revision.getRevision());
        return testQueryService.buildStaffDetail(testMapper.findById(revision.getId()));
    }

    @Transactional
    public void deleteDraft(Long testId) {
        TestRecord initial = accessService.requireStaffTestAccess(testId);
        List<TestRecord> locked = testMapper.findByBatchAndStudentForUpdate(initial.getBatchId(), initial.getStudentId());
        TestRecord test = locked.stream().filter(t -> t.getId().equals(testId)).findFirst()
                .orElseThrow(() -> ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在"));
        SecurityUser actor = accessService.requireUser();
        if (!"DRAFT".equals(test.getStatus())) {
            throw ApiException.conflict("TEST_NOT_DELETABLE", "只有草稿状态的记录可以删除");
        }
        auditService.log(actor.getId(), "TEST_DRAFT_DELETE", "TEST", testId,
                "删除草稿，批次=" + test.getBatchId() + "，修订=" + test.getRevision());
        testMapper.deleteDraft(testId);
    }

    private TestRecord lockRangeAndGet(TestRecord initial) {
        List<TestRecord> locked = testMapper.findByBatchAndStudentForUpdate(initial.getBatchId(), initial.getStudentId());
        return locked.stream().filter(t -> t.getId().equals(initial.getId())).findFirst()
                .orElseThrow(() -> ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在"));
    }

    private void checkExpectedVersion(TestRecord test, Integer expectedVersion) {
        if (expectedVersion != null && !expectedVersion.equals(test.getLockVersion())) {
            throw ApiException.conflict("VERSION_CONFLICT", "成绩版本已变化，请刷新后重试");
        }
    }
}
