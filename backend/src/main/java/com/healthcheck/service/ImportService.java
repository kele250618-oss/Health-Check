package com.healthcheck.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.*;
import com.healthcheck.dto.*;
import com.healthcheck.mapper.*;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.StringReader;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class ImportService {

    private static final List<String> REQUIRED_HEADERS = List.of("student_login", "item_code", "value", "unit");
    private static final String STORED_RESULT_FIELDS = "previewId";

    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final ItemMapper itemMapper;
    private final RuleMapper ruleMapper;
    private final RuleSetMapper ruleSetMapper;
    private final TestMapper testMapper;
    private final ResultMapper resultMapper;
    private final ImportPreviewMapper importPreviewMapper;
    private final ExemptionMapper exemptionMapper;
    private final TestQueryService testQueryService;
    private final AccessService accessService;
    private final AuditService auditService;
    private final StudentGroupResolver studentGroupResolver;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;

    @Transactional
    public CsvPreviewResponse preview(Long batchId, MultipartFile file) {
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        SecurityUser actor = accessService.requireUser();
        if ("CLOSED".equals(batch.getStatus())) {
            throw ApiException.conflict("BATCH_CLOSED", "批次已关闭，不能导入或追加成绩");
        }
        if (file == null || file.isEmpty()) {
            throw ApiException.unprocessable("EMPTY_CSV", "请上传非空的 CSV 文件");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw ApiException.unprocessable("READ_FILE_FAILED", "读取上传文件失败，请重试");
        }
        String text = decodeUtf8(bytes);
        if (!text.isEmpty() && text.charAt(0) == '\uFEFF') {
            text = text.substring(1);
        }
        String digest = sha256(bytes);
        String filename = sanitizeFilename(file.getOriginalFilename());

        List<RawRecord> records = parseCsv(text);
        if (records.size() > appProperties.getImportConfig().getMaxRows()) {
            throw ApiException.unprocessable("CSV_TOO_MANY_ROWS",
                    "CSV 数据行不能超过 " + appProperties.getImportConfig().getMaxRows() + " 行");
        }

        ClassEntity classEntity = accessService.requireClassExists(batch.getClassId());
        RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
        TestQueryService.ParsedFormalConfig parsedConfig = testQueryService.parseFormal(ruleSet);
        Map<String, Map<String, Rule>> ruleByGroup = new LinkedHashMap<>();
        for (Rule rule : ruleMapper.findByRuleSetId(ruleSet.getId())) {
            ruleByGroup.computeIfAbsent(rule.getGroupCode(), k -> new LinkedHashMap<>())
                    .putIfAbsent(rule.getItemCode(), rule);
        }
        Map<String, Item> itemByCode = new LinkedHashMap<>();
        Map<String, String> itemNames = new HashMap<>();
        for (Item item : itemMapper.findAll()) {
            itemByCode.put(item.getCode(), item);
            itemNames.put(item.getCode(), item.getName());
        }
        // 学生分组按“年级 + 性别”解析，缓存每个分组必测项目
        Map<String, Set<String>> requiredByGroup = new HashMap<>();
        requiredByGroup.computeIfAbsent(classEntity.getGroupCode(),
                g -> testQueryService.requiredBaseCodes(g, ruleSet, parsedConfig));
        java.util.function.Function<String, Set<String>> requiredOf = g ->
                requiredByGroup.computeIfAbsent(g, k -> testQueryService.requiredBaseCodes(k, ruleSet, parsedConfig));
        Set<String> allRequired = new LinkedHashSet<>();
        for (String g : ruleByGroup.keySet()) {
            allRequired.addAll(requiredOf.apply(g));
        }
        allRequired.addAll(requiredOf.apply(classEntity.getGroupCode()));
        Map<String, User> studentsByLogin = new HashMap<>();
        for (User student : classMapper.findStudents(classEntity.getId())) {
            studentsByLogin.put(student.getLogin(), student);
        }
        Map<Long, Exemption> exemptionByStudent = new HashMap<>();
        for (ExemptionView ex : exemptionMapper.findViewsByBatch(batchId, null)) {
            Exemption e = new Exemption();
            e.setBatchId(batchId);
            e.setStudentId(ex.getStudentId());
            e.setStatus(ex.getStatus());
            exemptionByStudent.put(ex.getStudentId(), e);
        }

        List<CsvRowError> errors = new ArrayList<>();
        Map<Integer, List<CsvRowError>> errorsByRow = new LinkedHashMap<>();
        List<Candidate> candidates = new ArrayList<>();
        int totalRows = records.size();
        if (totalRows == 0) {
            errors.add(new CsvRowError(2, "file", "CSV 不包含数据行，至少需要一行学生成绩"));
        }

        for (RawRecord raw : records) {
            int row = raw.rowNumber();
            List<String> cols = raw.columns();
            if (cols.size() != REQUIRED_HEADERS.size()) {
                addError(errorsByRow, new CsvRowError(row, "row", "列数必须为 4（student_login,item_code,value,unit），当前为 " + cols.size() + " 列"));
                continue;
            }
            if (cols.stream().allMatch(String::isBlank)) {
                addError(errorsByRow, new CsvRowError(row, "row", "空行，请删除该行或填写完整数据"));
                continue;
            }
            String login = cols.get(0).trim();
            String itemCode = cols.get(1).trim();
            String valueText = cols.get(2).trim();
            String unit = cols.get(3).trim();

            User student = null;
            if (login.isEmpty()) {
                addError(errorsByRow, new CsvRowError(row, "student_login", "学生账号不能为空", List.of(), login, itemCode));
            } else {
                student = studentsByLogin.get(login);
                if (student == null) {
                    addError(errorsByRow, new CsvRowError(row, "student_login",
                            "学生账号 " + login + " 不存在或不属于本批次班级", List.of(), login, itemCode));
                } else if (!Boolean.TRUE.equals(student.getEnabled())) {
                    addError(errorsByRow, new CsvRowError(row, "student_login",
                            "学生账号 " + login + " 已停用", List.of(), login, itemCode));
                    student = null;
                }
            }

            Rule rule = null;
            Item item = null;
            boolean canAddCandidate = false;
            String studentGroup = student == null ? null : studentGroupResolver.resolve(classEntity, student, ruleSet);
            Set<String> studentRequired = studentGroup == null ? allRequired : requiredOf.apply(studentGroup);
            Map<String, Rule> studentRules = studentGroup == null
                    ? Map.of() : ruleByGroup.getOrDefault(studentGroup, Map.of());
            if (itemCode.isEmpty()) {
                addError(errorsByRow, new CsvRowError(row, "item_code", "项目编码不能为空", List.of(), login, itemCode));
            } else if (parsedConfig.derivedCodes().contains(itemCode)) {
                addError(errorsByRow, new CsvRowError(row, "item_code",
                        "项目 " + itemCode + " 为派生指标，由系统计算，不能直接导入", List.of(), login, itemCode));
            } else if (!studentRequired.contains(itemCode)) {
                addError(errorsByRow, new CsvRowError(row, "item_code",
                        "项目 " + itemCode + " 不在本批次评分规则中", List.of(), login, itemCode));
            } else {
                item = itemByCode.get(itemCode);
                rule = studentRules.get(itemCode);
                if (item == null && rule == null) {
                    addError(errorsByRow, new CsvRowError(row, "item_code",
                            "项目 " + itemCode + " 未配置评分区间", List.of(), login, itemCode));
                } else {
                    canAddCandidate = true;
                }
            }

            String expectedUnit = rule != null ? rule.getUnit() : (item == null ? null : item.getUnit());
            if (expectedUnit != null) {
                if (unit.isEmpty()) {
                    addError(errorsByRow, new CsvRowError(row, "unit",
                            "单位不能为空，「" + itemNames.getOrDefault(itemCode, itemCode) + "」应以 " + expectedUnit + " 录入",
                            List.of(), login, itemCode));
                } else if (!expectedUnit.equals(unit)) {
                    addError(errorsByRow, new CsvRowError(row, "unit",
                            "「" + itemNames.getOrDefault(itemCode, itemCode) + "」单位应为 " + expectedUnit
                                    + "，收到 " + unit + "；系统禁止静默换算，请修正后重试",
                            List.of(), login, itemCode));
                }
            }

            BigDecimal value = null;
            if (valueText.isEmpty()) {
                addError(errorsByRow, new CsvRowError(row, "value", "原始值不能为空", List.of(), login, itemCode));
            } else {
                boolean allowNonPositive = item != null && Boolean.TRUE.equals(item.getAllowNonPositive());
                try {
                    BigDecimal parsed = new BigDecimal(valueText);
                    value = MeasurementPrecision.normalize(ruleSet, item, parsed, allowNonPositive);
                } catch (NumberFormatException | ArithmeticException ex) {
                    addError(errorsByRow, new CsvRowError(row, "value", "原始值不是合法数字", List.of(), login, itemCode));
                } catch (IllegalArgumentException ex) {
                    addError(errorsByRow, new CsvRowError(row, "value", ex.getMessage(), List.of(), login, itemCode));
                }
            }

            if (student != null && canAddCandidate) {
                candidates.add(new Candidate(row, student, itemCode, value, unit));
            }
        }

        // 同一学生同一项目重复行：返回涉及的全部行号
        Map<String, List<Candidate>> groupedCandidates = new LinkedHashMap<>();
        for (Candidate c : candidates) {
            groupedCandidates.computeIfAbsent(c.student.getId() + "|" + c.itemCode, k -> new ArrayList<>()).add(c);
        }
        for (List<Candidate> group : groupedCandidates.values()) {
            if (group.size() > 1) {
                List<Integer> rows = group.stream().map(c -> c.rowNumber).sorted().toList();
                for (Candidate c : group) {
                    addError(errorsByRow, new CsvRowError(c.rowNumber, "item_code",
                            "同一学生（" + c.student.getLogin() + "）同一项目（" + c.itemCode + "）在 CSV 中重复出现，涉及第 "
                                    + rows.stream().map(String::valueOf).reduce((a, b) -> a + "、" + b).orElse("") + " 行",
                            rows, c.student.getLogin(), c.itemCode));
                }
            }
        }

        // 与已有成绩、草稿、免测状态交叉检查
        Map<Long, List<TestRecord>> testsCache = new HashMap<>();
        for (Candidate c : candidates) {
            if (errorsByRow.containsKey(c.rowNumber)) {
                continue;
            }
            List<TestRecord> tests = testsCache.computeIfAbsent(c.student.getId(),
                    id -> testMapper.findByBatchAndStudent(batchId, id));
            Exemption exemption = exemptionByStudent.get(c.student.getId());
            if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
                addError(errorsByRow, new CsvRowError(c.rowNumber, "student_login",
                        "学生 " + c.student.getLogin() + " 免测申请已批准，无需导入成绩", List.of(), c.student.getLogin(), c.itemCode));
                continue;
            }
            if (tests.isEmpty()) {
                continue;
            }
            TestRecord latest = tests.get(0);
            if (!"DRAFT".equals(latest.getStatus())) {
                String msg = "PUBLISHED".equals(latest.getStatus()) && Boolean.TRUE.equals(latest.getIsCurrent())
                        ? "该生已有当前发布成绩，请使用更正流程，不能直接导入"
                        : "该生已有 " + statusLabel(latest.getStatus()) + " 状态的体测记录，仅草稿状态可追加导入；请先处理现有记录";
                addError(errorsByRow, new CsvRowError(c.rowNumber, "student_login",
                        "学生 " + c.student.getLogin() + "：" + msg, List.of(), c.student.getLogin(), c.itemCode));
                continue;
            }
            if (latest.getBaseTestId() != null || tests.stream().anyMatch(t -> Boolean.TRUE.equals(t.getIsCurrent())
                    && "PUBLISHED".equals(t.getStatus()))) {
                addError(errorsByRow, new CsvRowError(c.rowNumber, "student_login",
                        "学生 " + c.student.getLogin() + " 存在已发布成绩的更正修订草稿，请通过逐条更正流程修改，不通过 CSV 追加导入",
                        List.of(), c.student.getLogin(), c.itemCode));
                continue;
            }
            ResultRecord existing = resultMapper.findByTestAndItem(latest.getId(), c.itemCode);
            if (existing != null) {
                String msg;
                if (existing.getValue().compareTo(c.value) == 0 && existing.getUnit().equals(c.unit)) {
                    msg = "该生草稿中已存在相同的项目记录（" + itemNames.getOrDefault(c.itemCode, c.itemCode) + " = "
                            + plain(existing.getValue()) + " " + existing.getUnit() + "），无需重复导入";
                } else {
                    msg = "该生草稿中已有 " + itemNames.getOrDefault(c.itemCode, c.itemCode) + " = "
                            + plain(existing.getValue()) + " " + existing.getUnit() + "，与 CSV 值 "
                            + plain(c.value) + " " + c.unit + " 冲突，请先核对";
                }
                addError(errorsByRow, new CsvRowError(c.rowNumber, "item_code", msg, List.of(),
                        c.student.getLogin(), c.itemCode));
            }
        }

        for (List<CsvRowError> list : errorsByRow.values()) {
            errors.addAll(list);
        }
        errors.sort(Comparator.comparingInt(CsvRowError::rowNumber));

        Set<Integer> problematicRows = new HashSet<>(errorsByRow.keySet());
        List<Candidate> validCandidates = candidates.stream()
                .filter(c -> !problematicRows.contains(c.rowNumber))
                .sorted(Comparator.comparingInt(c -> c.rowNumber))
                .toList();
        boolean ready = errors.isEmpty() && !validCandidates.isEmpty();
        String status = ready ? "READY" : "INVALID";

        // 保存预检记录：parsed_rows 仅保存可导入的合法行
        ArrayNode rowsJson = objectMapper.createArrayNode();
        List<CsvPreviewRow> previewRows = new ArrayList<>();
        for (Candidate c : validCandidates) {
            ObjectNode node = rowsJson.addObject();
            node.put("rowNumber", c.rowNumber);
            node.put("studentId", c.student.getId());
            node.put("studentLogin", c.student.getLogin());
            node.put("itemCode", c.itemCode);
            node.put("value", plain(c.value));
            node.put("unit", c.unit);
            previewRows.add(new CsvPreviewRow(c.rowNumber, c.student.getLogin(), c.student.getDisplayName(),
                    c.itemCode, itemNames.getOrDefault(c.itemCode, c.itemCode), c.value, c.unit));
        }

        ImportPreview preview = new ImportPreview();
        preview.setPreviewNo(UUID.randomUUID().toString());
        preview.setBatchId(batchId);
        preview.setTeacherId(actor.getId());
        preview.setFilename(filename);
        preview.setFileDigest(digest);
        preview.setStatus(status);
        preview.setParsedRows(rowsJson.toString());
        preview.setErrorCount(errors.size());
        preview.setErrors(writeJson(errors));
        preview.setExpiresAt(LocalDateTime.now().plusMinutes(appProperties.getImportConfig().getPreviewTtlMinutes()));
        importPreviewMapper.insert(preview);
        auditService.log(actor.getId(), "IMPORT_PREVIEW", "BATCH", batchId,
                "文件=" + filename + "，共 " + totalRows + " 行，可导入 " + previewRows.size() + " 行，错误 " + errors.size() + " 项，状态=" + status);
        return new CsvPreviewResponse(preview.getPreviewNo(), batchId, filename, digest, status, totalRows,
                previewRows.size(), errors.size(), errors, previewRows, preview.getExpiresAt());
    }

    @Transactional
    public CsvCommitResponse commit(Long batchId, CsvCommitRequest request) {
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        SecurityUser actor = accessService.requireUser();
        ImportPreview preview = importPreviewMapper.findByPreviewNoForUpdate(request.previewId().trim());
        if (preview == null) {
            throw ApiException.notFound("PREVIEW_NOT_FOUND", "预检编号不存在");
        }
        if (!preview.getTeacherId().equals(actor.getId())) {
            throw ApiException.forbidden("PREVIEW_FORBIDDEN", "该预检编号不属于当前登录教师，禁止使用他人预检结果");
        }
        if (!preview.getBatchId().equals(batchId)) {
            throw ApiException.conflict("PREVIEW_BATCH_MISMATCH", "预检编号与当前批次不匹配");
        }
        if (!preview.getFileDigest().equalsIgnoreCase(request.digest().trim())) {
            throw ApiException.conflict("PREVIEW_DIGEST_MISMATCH", "文件摘要与预检记录不一致，请重新上传文件进行预检");
        }
        if ("COMMITTED".equals(preview.getStatus())) {
            return replay(preview);
        }
        if ("EXPIRED".equals(preview.getStatus())
                || (preview.getExpiresAt() != null && preview.getExpiresAt().isBefore(LocalDateTime.now()))) {
            importPreviewMapper.markExpired(preview.getPreviewNo());
            throw ApiException.conflict("PREVIEW_EXPIRED", "预检已过期，请重新上传文件进行预检");
        }
        if (!"READY".equals(preview.getStatus())) {
            throw ApiException.unprocessable("PREVIEW_HAS_ERRORS", "预检存在错误，不能确认导入，请修正 CSV 后重新预检");
        }
        if ("CLOSED".equals(batch.getStatus())) {
            throw ApiException.conflict("BATCH_CLOSED", "批次已关闭，不能确认导入");
        }

        JsonNode rows = readJson(preview.getParsedRows(), "预检数据损坏，请重新上传预检");
        Map<Long, List<JsonNode>> byStudent = new LinkedHashMap<>();
        for (JsonNode node : rows) {
            byStudent.computeIfAbsent(node.get("studentId").asLong(), k -> new ArrayList<>()).add(node);
        }
        ClassEntity classEntity = accessService.requireClassExists(batch.getClassId());
        RuleSet commitRuleSet = ruleSetMapper.findById(batch.getRuleSetId());
        Map<String, Item> commitItems = new HashMap<>();
        itemMapper.findAll().forEach(item -> commitItems.put(item.getCode(), item));
        int createdTests = 0;
        int updatedTests = 0;
        int importedRows = 0;
        List<Long> testIds = new ArrayList<>();
        for (Map.Entry<Long, List<JsonNode>> entry : byStudent.entrySet()) {
            Long studentId = entry.getKey();
            Exemption exemption = exemptionMapper.findByBatchAndStudent(batchId, studentId);
            if (exemption != null && "APPROVED".equals(exemption.getStatus())) {
                throw ApiException.conflict("EXEMPTION_APPROVED", "预检后学生免测状态发生变化，请重新预检");
            }
            List<TestRecord> locked = testMapper.findByBatchAndStudentForUpdate(batchId, studentId);
            for (TestRecord t : locked) {
                if (Set.of("SCORED", "REVIEWED", "PUBLISHED").contains(t.getStatus())) {
                    throw ApiException.conflict("TEST_STATE_CHANGED", "预检后学生成绩状态已发生变化，请重新预检");
                }
                if ("DRAFT".equals(t.getStatus()) && t.getRevision() != locked.stream()
                        .filter(x -> "DRAFT".equals(x.getStatus())).mapToInt(TestRecord::getRevision).max().orElse(0)) {
                    throw ApiException.conflict("TEST_STATE_CHANGED", "存在多个草稿修订，请先清理后重新预检");
                }
            }
            TestRecord draft = locked.stream().filter(t -> "DRAFT".equals(t.getStatus()))
                    .max(Comparator.comparingInt(TestRecord::getRevision)).orElse(null);
            if (draft == null) {
                int maxRevision = locked.stream().mapToInt(TestRecord::getRevision).max().orElse(0);
                draft = new TestRecord();
                draft.setBatchId(batchId);
                draft.setStudentId(studentId);
                draft.setRevision(maxRevision + 1);
                draft.setGroupCode(studentGroupResolver.resolve(classEntity, userMapper.findById(studentId), commitRuleSet));
                draft.setRuleSetId(batch.getRuleSetId());
                draft.setStatus("DRAFT");
                draft.setAttemptType("REGULAR");
                draft.setTotal(null);
                draft.setBonusPoints(BigDecimal.ZERO);
                draft.setGrade(null);
                draft.setIsCurrent(false);
                draft.setBaseTestId(null);
                draft.setLockVersion(0);
                draft.setCreatedBy(actor.getId());
                testMapper.insert(draft);
                createdTests++;
            } else {
                updatedTests++;
            }
            for (JsonNode row : entry.getValue()) {
                String itemCode = row.get("itemCode").asText();
                Item item = commitItems.get(itemCode);
                BigDecimal value;
                try {
                    value = MeasurementPrecision.normalize(commitRuleSet, item, new BigDecimal(row.get("value").asText()),
                            item != null && Boolean.TRUE.equals(item.getAllowNonPositive()));
                } catch (IllegalArgumentException ex) {
                    throw ApiException.conflict("IMPORT_CONFLICT", "项目精度校验失败，请重新预检");
                }
                String unit = row.get("unit").asText();
                ResultRecord existing = resultMapper.findByTestAndItem(draft.getId(), itemCode);
                if (existing != null) {
                    throw ApiException.conflict("IMPORT_CONFLICT",
                            "预检后草稿中已出现同一学生的同一项目记录（第 " + row.get("rowNumber").asInt() + " 行），请重新预检");
                }
                ResultRecord record = new ResultRecord();
                record.setTestId(draft.getId());
                record.setItemCode(itemCode);
                record.setValue(value);
                record.setUnit(unit);
                resultMapper.insert(record);
                importedRows++;
            }
            testIds.add(draft.getId());
        }

        ObjectNode resultNode = objectMapper.createObjectNode();
        resultNode.put("previewId", preview.getPreviewNo());
        resultNode.put("batchId", batchId);
        resultNode.put("createdTests", createdTests);
        resultNode.put("updatedTests", updatedTests);
        resultNode.put("importedRows", importedRows);
        ArrayNode ids = resultNode.putArray("testIds");
        testIds.forEach(ids::add);
        resultNode.put("replayed", false);
        int marked = importPreviewMapper.markCommitted(preview.getId(), resultNode.toString());
        if (marked == 0) {
            throw ApiException.conflict("PREVIEW_STATE_CHANGED", "预检状态已变化，请重新预检");
        }
        auditService.log(actor.getId(), "IMPORT_COMMIT", "BATCH", batchId,
                "确认导入预检=" + preview.getPreviewNo() + "，新建草稿 " + createdTests + " 份，追加草稿 "
                        + updatedTests + " 份，导入明细 " + importedRows + " 行");
        return new CsvCommitResponse(preview.getPreviewNo(), batchId, createdTests, updatedTests, importedRows, testIds, false);
    }

    public byte[] csvTemplate(Long batchId) {
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        ClassEntity classEntity = accessService.requireClassExists(batch.getClassId());
        RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
        TestQueryService.ParsedFormalConfig parsed = testQueryService.parseFormal(ruleSet);
        Map<String, Map<String, Rule>> ruleByGroup = new LinkedHashMap<>();
        for (Rule rule : ruleMapper.findByRuleSetId(ruleSet.getId())) {
            ruleByGroup.computeIfAbsent(rule.getGroupCode(), k -> new LinkedHashMap<>())
                    .putIfAbsent(rule.getItemCode(), rule);
        }
        Map<String, Set<String>> requiredByGroup = new HashMap<>();
        List<Item> allItems = itemMapper.findAll();
        Set<Long> exemptStudents = new HashSet<>();
        for (ExemptionView ex : exemptionMapper.findViewsByBatch(batchId, "APPROVED")) {
            exemptStudents.add(ex.getStudentId());
        }
        StringBuilder sb = new StringBuilder("\uFEFF");
        sb.append(String.join(",", REQUIRED_HEADERS)).append("\r\n");
        for (User student : classMapper.findStudents(classEntity.getId())) {
            if (exemptStudents.contains(student.getId())) {
                continue;
            }
            String group = studentGroupResolver.resolve(classEntity, student, ruleSet);
            Set<String> requiredBase = requiredByGroup.computeIfAbsent(group,
                    g -> testQueryService.requiredBaseCodes(g, ruleSet, parsed));
            Map<String, Rule> groupRules = ruleByGroup.getOrDefault(group, Map.of());
            for (Item item : allItems) {
                if (requiredBase.contains(item.getCode())) {
                    Rule rule = groupRules.get(item.getCode());
                    String unit = rule != null ? rule.getUnit() : item.getUnit();
                    sb.append(student.getLogin()).append(',').append(item.getCode()).append(",,")
                            .append(unit).append("\r\n");
                }
            }
        }
        return sb.toString().getBytes(StandardCharsets.UTF_8);
    }

    private CsvCommitResponse replay(ImportPreview preview) {
        try {
            JsonNode node = objectMapper.readTree(preview.getResultJson());
            List<Long> ids = new ArrayList<>();
            for (JsonNode id : node.path("testIds")) {
                ids.add(id.asLong());
            }
            return new CsvCommitResponse(node.path("previewId").asText(), node.path("batchId").asLong(),
                    node.path("createdTests").asInt(), node.path("updatedTests").asInt(),
                    node.path("importedRows").asInt(), ids, true);
        } catch (Exception ex) {
            throw new ApiException(org.springframework.http.HttpStatus.INTERNAL_SERVER_ERROR, "RESULT_CORRUPTED",
                    "已提交的导入结果损坏，请联系管理员");
        }
    }

    private List<RawRecord> parseCsv(String text) {
        CSVFormat format = CSVFormat.DEFAULT.builder()
                .setHeader()
                .setSkipHeaderRecord(true)
                .setIgnoreEmptyLines(false)
                .setTrim(true)
                .build();
        try (CSVParser parser = format.parse(new StringReader(text))) {
            Map<String, Integer> headerMap = parser.getHeaderMap();
            List<String> headers = new ArrayList<>(headerMap.keySet());
            if (!headers.equals(REQUIRED_HEADERS)) {
                throw ApiException.unprocessable("CSV_HEADER_INVALID",
                        "CSV 表头必须为 student_login,item_code,value,unit",
                        List.of(new FieldErrorItem("header", "实际表头：" + String.join(",", headers))));
            }
            List<RawRecord> records = new ArrayList<>();
            for (CSVRecord record : parser) {
                int line = (int) parser.getCurrentLineNumber();
                List<String> cols = new ArrayList<>();
                for (int i = 0; i < record.size(); i++) {
                    cols.add(record.get(i));
                }
                records.add(new RawRecord(line, cols));
            }
            return records;
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.unprocessable("CSV_PARSE_ERROR", "CSV 解析失败，请检查文件格式（需 UTF-8 编码、英文逗号分隔）");
        }
    }

    private String decodeUtf8(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException ex) {
            throw ApiException.unprocessable("INVALID_ENCODING", "CSV 文件必须使用 UTF-8 编码");
        }
    }

    private JsonNode readJson(String json, String message) {
        try {
            return objectMapper.readTree(json);
        } catch (Exception ex) {
            throw ApiException.conflict("PREVIEW_DATA_INVALID", message);
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (Exception ex) {
            throw new IllegalStateException("JSON 序列化失败", ex);
        }
    }

    private void addError(Map<Integer, List<CsvRowError>> errorsByRow, CsvRowError error) {
        errorsByRow.computeIfAbsent(error.rowNumber(), k -> new ArrayList<>()).add(error);
    }

    private String sha256(byte[] bytes) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(bytes);
            StringBuilder sb = new StringBuilder();
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 不可用", ex);
        }
    }

    private String sanitizeFilename(String name) {
        if (name == null || name.isBlank()) {
            return "upload.csv";
        }
        String cleaned = name.replace('\\', '/');
        try {
            cleaned = Paths.get(cleaned).getFileName().toString();
        } catch (Exception ignored) {
            // keep cleaned string
        }
        cleaned = cleaned.replaceAll("[\\r\\n\\t]", "_");
        return cleaned.length() > 200 ? cleaned.substring(0, 200) : cleaned;
    }

    private String plain(BigDecimal value) {
        return value == null ? "" : value.setScale(2, RoundingMode.UNNECESSARY).toPlainString();
    }

    private String statusLabel(String status) {
        return switch (status) {
            case "SCORED" -> "已评分";
            case "REVIEWED" -> "已复核";
            case "PUBLISHED" -> "已发布";
            case "ARCHIVED" -> "已归档";
            case "DRAFT" -> "草稿";
            default -> status;
        };
    }

    private record RawRecord(int rowNumber, List<String> columns) {
    }

    private static class Candidate {
        private final int rowNumber;
        private final User student;
        private final String itemCode;
        private final BigDecimal value;
        private final String unit;

        private Candidate(int rowNumber, User student, String itemCode, BigDecimal value, String unit) {
            this.rowNumber = rowNumber;
            this.student = student;
            this.itemCode = itemCode;
            this.value = value;
            this.unit = unit;
        }
    }
}
