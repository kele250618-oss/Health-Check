package com.healthcheck.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.*;
import com.healthcheck.dto.*;
import com.healthcheck.mapper.*;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
public class BatchService {

    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final RuleSetMapper ruleSetMapper;
    private final RuleMapper ruleMapper;
    private final ItemMapper itemMapper;
    private final TestMapper testMapper;
    private final ExemptionMapper exemptionMapper;
    private final RuleValidationService ruleValidationService;
    private final AccessService accessService;
    private final AuditService auditService;
    private final TestQueryService testQueryService;
    private final StudentGroupResolver studentGroupResolver;
    private final ObjectMapper objectMapper;

    public List<BatchSummary> listAccessible() {
        SecurityUser user = accessService.requireUser();
        List<Batch> batches;
        if ("ADMIN".equals(user.getRole())) {
            batches = batchMapper.findAll();
        } else if ("TEACHER".equals(user.getRole())) {
            batches = batchMapper.findByTeacher(user.getId());
        } else {
            throw ApiException.forbidden("FORBIDDEN", "学生账号请通过个人首页查看体测批次");
        }
        return batches.stream().map(this::toSummary).toList();
    }

    @Transactional
    public BatchDetail create(Long classId, BatchCreateRequest request) {
        ClassEntity classEntity = accessService.requireStaffClassAccess(classId);
        SecurityUser actor = accessService.requireUser();
        RuleSet ruleSet = ruleSetMapper.findById(request.ruleSetId());
        if (ruleSet == null) {
            throw ApiException.unprocessable("RULE_SET_NOT_FOUND", "所选评分规则版本不存在");
        }
        if (!"ENABLED".equals(ruleSet.getStatus())) {
            throw ApiException.unprocessable("RULE_SET_NOT_ENABLED", "只能使用已启用的评分规则版本创建批次");
        }
        boolean demo = Boolean.TRUE.equals(ruleSet.getIsDemo());
        if (!demo) {
            RuleValidationResponse validation = ruleValidationService.validate(ruleSet,
                    ruleMapper.findByRuleSetId(ruleSet.getId()), itemMapper.findAll());
            if (!validation.valid()) {
                List<FieldErrorItem> fields = validation.issues().stream()
                        .map(i -> new FieldErrorItem(i.code(), i.message())).toList();
                throw ApiException.unprocessable("FORMAL_CONFIG_INVALID",
                        "正式规则版本配置未通过审核，禁止创建正式批次", fields);
            }
        }
        Batch batch = new Batch();
        batch.setClassId(classEntity.getId());
        batch.setName(request.name().trim());
        batch.setTerm(request.term().trim());
        batch.setRuleSetId(ruleSet.getId());
        batch.setMode(demo ? "DEMO" : "FORMAL");
        batch.setStatus("OPEN");
        batch.setCreatedBy(actor.getId());
        batchMapper.insert(batch);
        auditService.log(actor.getId(), "BATCH_CREATE", "BATCH", batch.getId(),
                "创建批次「" + batch.getName() + "」，规则 " + ruleSet.getCode() + " v" + ruleSet.getVersion()
                        + "，模式 " + batch.getMode());
        return detail(batch.getId());
    }

    @Transactional
    public BatchDetail updateStatus(Long batchId, String status) {
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        SecurityUser actor = accessService.requireUser();
        if (status.equals(batch.getStatus())) {
            return detail(batchId);
        }
        batchMapper.updateStatus(batchId, status, "CLOSED".equals(status) ? LocalDateTime.now() : null);
        auditService.log(actor.getId(), "CLOSED".equals(status) ? "BATCH_CLOSE" : "BATCH_REOPEN",
                "BATCH", batchId, "批次状态变为 " + status);
        return detail(batchId);
    }

    public BatchDetail detail(Long batchId) {
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        ClassEntity classEntity = classMapper.findById(batch.getClassId());
        RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
        User creator = batch.getCreatedBy() == null ? null : userMapper.findById(batch.getCreatedBy());
        List<ExemptionView> exemptions = exemptionMapper.findViewsByBatch(batchId, null);
        BatchStats stats = computeStats(batch, classEntity, exemptions);

        List<Rule> allRules = ruleMapper.findByRuleSetId(batch.getRuleSetId());
        Set<String> derivedCodes = derivedCodes(ruleSet);
        TestQueryService.ParsedFormalConfig parsed = testQueryService.parseFormal(ruleSet);
        List<Item> allItems = itemMapper.findAll();
        // 批次页面按“分组”提供必测项目（含仅作派生原料的辅助录入项，如 BMI 的 weight、height）
        Set<String> allGroups = new LinkedHashSet<>();
        if (classEntity.getGroupCode() != null) {
            allGroups.add(classEntity.getGroupCode());
        }
        allRules.forEach(r -> allGroups.add(r.getGroupCode()));
        Map<String, List<BatchDetail.RequiredItem>> groupRequiredItems = new LinkedHashMap<>();
        Set<String> unionCodes = new LinkedHashSet<>();
        for (String group : allGroups) {
            Set<String> displayCodes = new LinkedHashSet<>();
            allRules.stream().filter(r -> group.equals(r.getGroupCode())).forEach(r -> displayCodes.add(r.getItemCode()));
            displayCodes.addAll(testQueryService.requiredBaseCodes(group, ruleSet, parsed));
            List<BatchDetail.RequiredItem> list = new ArrayList<>();
            for (Item item : allItems) {
                if (displayCodes.contains(item.getCode())) {
                    list.add(new BatchDetail.RequiredItem(item.getCode(), item.getName(), item.getUnit(),
                            item.getCategory(), item.getDescription(),
                            Boolean.TRUE.equals(item.getAllowNonPositive()), derivedCodes.contains(item.getCode()),
                            item.getDecimalPlaces(), item.getValueType()));
                }
            }
            groupRequiredItems.put(group, list);
            unionCodes.addAll(displayCodes);
        }
        List<BatchDetail.RequiredItem> requiredItems = new ArrayList<>();
        for (Item item : allItems) {
            if (unionCodes.contains(item.getCode())) {
                requiredItems.add(new BatchDetail.RequiredItem(item.getCode(), item.getName(), item.getUnit(),
                        item.getCategory(), item.getDescription(),
                        Boolean.TRUE.equals(item.getAllowNonPositive()), derivedCodes.contains(item.getCode()),
                            item.getDecimalPlaces(), item.getValueType()));
            }
        }
        Object formalConfig = parseJsonQuietly(ruleSet.getFormalConfig());
        return new BatchDetail(batch.getId(), classEntity.getId(), classEntity.getName(), classEntity.getGroupCode(),
                batch.getName(), batch.getTerm(), ruleSet.getId(), ruleSet.getCode(), ruleSet.getName(),
                ruleSet.getVersion(), Boolean.TRUE.equals(ruleSet.getIsDemo()), ruleSet.getRoundingMode(),
                batch.getMode(), batch.getStatus(), creator == null ? null : creator.getDisplayName(),
                batch.getCreatedAt(), batch.getClosedAt(), formalConfig, requiredItems, groupRequiredItems,
                List.copyOf(derivedCodes), stats, exemptions);
    }

    public BatchStats stats(Long batchId) {
        Batch batch = batchMapper.findById(batchId);
        if (batch == null) {
            throw ApiException.notFound("BATCH_NOT_FOUND", "批次不存在");
        }
        ClassEntity classEntity = classMapper.findById(batch.getClassId());
        return computeStats(batch, classEntity, exemptionMapper.findViewsByBatch(batchId, null));
    }

    public List<RosterRow> roster(Long batchId) {
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        ClassEntity classEntity = accessService.requireClassExists(batch.getClassId());
        List<User> students = classMapper.findStudents(classEntity.getId());
        Map<Long, TestListRow> latestByStudent = new HashMap<>();
        for (TestListRow row : testMapper.findLatestByBatch(batchId, null, null)) {
            latestByStudent.put(row.getStudentId(), row);
        }
        Map<Long, ExemptionView> exemptionByStudent = new HashMap<>();
        for (ExemptionView view : exemptionMapper.findViewsByBatch(batchId, null)) {
            exemptionByStudent.put(view.getStudentId(), view);
        }
        RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
        List<RosterRow> rows = new ArrayList<>();
        for (User student : students) {
            TestListRow row = latestByStudent.get(student.getId());
            ExemptionView ex = exemptionByStudent.get(student.getId());
            rows.add(new RosterRow(student.getId(), student.getLogin(), student.getDisplayName(),
                    studentGroupResolver.resolve(classEntity, student, ruleSet),
                    row == null ? null : row.getId(), row == null ? null : row.getRevision(),
                    row == null ? null : row.getStatus(), row == null ? null : row.getAttemptType(),
                    row == null ? null : row.getTotal(), row == null ? null : row.getGrade(),
                    row == null ? null : row.getIsCurrent(), row == null ? null : row.getLockVersion(),
                    row == null ? null : row.getLatestReportStatus(),
                    ex == null ? null : ex.getStatus(), ex == null ? null : ex.getReason()));
        }
        return rows;
    }

    private BatchStats computeStats(Batch batch, ClassEntity classEntity, List<ExemptionView> exemptions) {
        List<User> students = classMapper.findStudents(classEntity.getId());
        Set<Long> studentIds = new HashSet<>();
        students.forEach(s -> studentIds.add(s.getId()));
        Map<Long, ExemptionView> exemptionByStudent = new HashMap<>();
        for (ExemptionView ex : exemptions) {
            if (studentIds.contains(ex.getStudentId())) {
                exemptionByStudent.put(ex.getStudentId(), ex);
            }
        }
        Set<Long> currentPublished = new HashSet<>();
        for (TestRecord test : testMapper.findCurrentPublishedByBatch(batch.getId())) {
            if (studentIds.contains(test.getStudentId())) {
                currentPublished.add(test.getStudentId());
            }
        }
        Map<Long, TestListRow> latest = new HashMap<>();
        for (TestListRow row : testMapper.findLatestByBatch(batch.getId(), null, null)) {
            latest.put(row.getStudentId(), row);
        }
        int exempt = 0, pendingExempt = 0, tested = 0, draft = 0, scored = 0, reviewed = 0, archived = 0;
        for (User student : students) {
            ExemptionView ex = exemptionByStudent.get(student.getId());
            boolean approved = ex != null && "APPROVED".equals(ex.getStatus());
            if (approved) {
                exempt++;
            }
            if (ex != null && "PENDING".equals(ex.getStatus())) {
                pendingExempt++;
            }
            boolean isTested = currentPublished.contains(student.getId());
            if (isTested) {
                tested++;
            }
            TestListRow row = latest.get(student.getId());
            if (!approved && row != null) {
                switch (row.getStatus()) {
                    case "DRAFT" -> draft++;
                    case "SCORED" -> scored++;
                    case "REVIEWED" -> reviewed++;
                    case "ARCHIVED" -> archived++;
                    default -> {
                    }
                }
            }
        }
        int total = students.size();
        int expected = Math.max(0, total - exempt);
        int testedExpected = 0;
        for (User student : students) {
            ExemptionView ex = exemptionByStudent.get(student.getId());
            boolean approved = ex != null && "APPROVED".equals(ex.getStatus());
            if (!approved && currentPublished.contains(student.getId())) {
                testedExpected++;
            }
        }
        int pendingMakeup = Math.max(0, expected - testedExpected);
        int notStarted = Math.max(0, expected - testedExpected - draft - scored - reviewed);
        return new BatchStats(total, exempt, pendingExempt, expected, testedExpected, pendingMakeup,
                draft, scored, reviewed, notStarted, archived);
    }

    private BatchSummary toSummary(Batch batch) {
        ClassEntity classEntity = classMapper.findById(batch.getClassId());
        RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
        User creator = batch.getCreatedBy() == null ? null : userMapper.findById(batch.getCreatedBy());
        BatchStats stats = computeStats(batch, classEntity, exemptionMapper.findViewsByBatch(batch.getId(), null));
        return new BatchSummary(batch.getId(), batch.getClassId(), classEntity == null ? null : classEntity.getName(),
                batch.getName(), batch.getTerm(), batch.getRuleSetId(), ruleSet == null ? null : ruleSet.getCode(),
                ruleSet == null ? null : ruleSet.getName(), ruleSet == null ? null : ruleSet.getVersion(),
                ruleSet != null && Boolean.TRUE.equals(ruleSet.getIsDemo()), batch.getMode(), batch.getStatus(),
                creator == null ? null : creator.getDisplayName(), batch.getCreatedAt(), batch.getClosedAt(), stats);
    }

    public Set<String> derivedCodes(RuleSet ruleSet) {
        Set<String> codes = new LinkedHashSet<>();
        Object parsed = parseJsonQuietly(ruleSet == null ? null : ruleSet.getFormalConfig());
        if (parsed instanceof JsonNode node) {
            JsonNode derived = node.path("derived");
            if (derived.isArray()) {
                for (JsonNode d : derived) {
                    if (d.path("itemCode").isTextual()) {
                        codes.add(d.path("itemCode").asText());
                    }
                }
            }
        }
        return codes;
    }

    public Object parseJsonQuietly(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readTree(json);
        } catch (Exception ex) {
            return null;
        }
    }
}
