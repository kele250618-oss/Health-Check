package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.dto.ResultView;
import com.healthcheck.ext.domain.ExtLlmAnalysisOutput;
import com.healthcheck.ext.mapper.ExtLlmAnalysisOutputMapper;
import com.healthcheck.ext.service.ExtConflictDetector.ConflictItem;
import com.healthcheck.ext.service.ExtConflictDetector.ValidationResult;
import com.healthcheck.ext.service.ExtDesensitizationGateway.Snapshot;
import com.healthcheck.ext.service.ExtLlmRouterService.LlmOutcome;
import com.healthcheck.ext.service.ExtLlmRouterService.LlmRequest;
import com.healthcheck.ext.service.ExtLlmRouterService.RouteContext;
import com.healthcheck.security.SecurityUser;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

/**
 * F1/F6/F7/F8：分层报告（实测/规则只读 + AI 参考解读 + 冲突提示/纯规则回退 + 审计）。
 */
@Service
public class ExtAnalysisService {

    private static final String AI_DISCLAIMER_REPORT = "AI参考建议，不替代实测数据和规则计算";
    private static final String AI_DISCLAIMER_QUALITY = "AI发展性参考描述，仅供综合素质评价参考，不作为评价结论";
    private static final String RULE_DISCLAIMER = "当前为纯规则回退解释，不包含大模型生成内容";
    private static final String RULE_DISCLAIMER_QUALITY = "当前为纯规则回退描述，仅供综合素质评价参考，不作为评价结论";
    private static final String REPORT_BIZ = "REPORT_EXPLAIN";
    private static final String QUALITY_BIZ = "QUALITY_EVAL";
    private static final Set<String> QUALITY_FIELDS = Set.of("summary", "strengths", "growthDirections", "boundaryNote", "numericClaims");
    private static final List<String> QUALITY_BANNED = List.of("诊断为", "确诊", "患有", "抑郁症", "焦虑症", "多动症", "心理疾病", "吃药", "停药", "处方药");

    private final ExtAccessService accessService;
    private final ExtDesensitizationGateway gateway;
    private final ExtConflictDetector conflictDetector;
    private final ExtLlmRouterService router;
    private final ExtLlmAnalysisOutputMapper outputMapper;
    private final ExtAuditService auditService;
    private final ExtJsonUtils jsonUtils;
    private final ObjectMapper objectMapper;
    private final AppProperties appProperties;

    public ExtAnalysisService(ExtAccessService accessService, ExtDesensitizationGateway gateway,
                              ExtConflictDetector conflictDetector, ExtLlmRouterService router,
                              ExtLlmAnalysisOutputMapper outputMapper, ExtAuditService auditService,
                              ExtJsonUtils jsonUtils, ObjectMapper objectMapper, AppProperties appProperties) {
        this.accessService = accessService;
        this.gateway = gateway;
        this.conflictDetector = conflictDetector;
        this.router = router;
        this.outputMapper = outputMapper;
        this.auditService = auditService;
        this.jsonUtils = jsonUtils;
        this.objectMapper = objectMapper;
        this.appProperties = appProperties;
    }

    public record ReportExplainRequest(Long testId, Boolean refresh) {
    }

    public record QualityRequest(Long testId, String psychologicalSelfAssessment, Integer exerciseCheckins,
                                 Double laborPracticeHours, String laborPracticeSummary) {
    }

    public record AiLayerView(Long id, String status, String providerCode, String actualModelVersion,
                              String promptVersion, boolean isFallbackSwitch, boolean aiGenerated,
                              String contentDigest, JsonNode output, JsonNode conflicts,
                              String disclaimerText, LocalDateTime createdAt) {
    }

    public record LayeredReportView(Long testId, Long batchId, BigDecimal total, String grade, Long ruleSetId,
                                    List<java.util.Map<String, Object>> measured,
                                    List<java.util.Map<String, Object>> ruleResult,
                                    AiLayerView ai, JsonNode conflicts) {
    }

    public record QualityView(Long testId, AiLayerView ai) {
    }

    public LayeredReportView getLayeredReport(Long testId) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, testId);
        accessService.requireStudentEnabled(user, REPORT_BIZ, test);
        Snapshot snapshot = gateway.build(test);
        return buildLayeredView(snapshot, outputMapper.findLatest(test.getId(), REPORT_BIZ));
    }

    public LayeredReportView explainReport(ReportExplainRequest request) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, request == null ? null : request.testId());
        accessService.requireStudentEnabled(user, REPORT_BIZ, test);
        Snapshot snapshot = gateway.build(test);
        String promptVersion = appProperties.getExtV2().getPromptVersion() + "-report";
        Long classId = accessService.classIdOf(test);
        if (!accessService.isBizFeatureEnabled(REPORT_BIZ, classId)) {
            return fallbackReport(test, snapshot, promptVersion,
                    "灰度开关 V2_REPORT_AI 已关闭，回退纯规则解释", false);
        }
        boolean refresh = request != null && Boolean.TRUE.equals(request.refresh());
        ExtLlmAnalysisOutput existing = outputMapper.findLatest(test.getId(), REPORT_BIZ);
        if (!refresh && existing != null) {
            return buildLayeredView(snapshot, existing);
        }
        String systemPrompt = """
                你是高校体质健康测试系统的报告解释助手（提示词版本 %s）。
                只能依据用户提供的脱敏快照进行解释，严禁编造项目、分数或排名；numericClaims 中每个值必须与快照中的 points 或 total 完全一致。
                不得给出疾病诊断、处方药、节食、减肥药、保证提高等超出边界的表述。
                不得输出姓名、学号、手机号、身份证号、邮箱、院系或班级等直接标识符。
                只输出 JSON 对象，字段必须且只能包含 summary、strengths、suggestions、numericClaims：
                {"summary":"40-200字概括","strengths":["0-3条优势说明"],"suggestions":["1-3条建议，须以体育教师指导和健康筛查为前提"],"numericClaims":[{"itemCode":"快照中的itemCode或TOTAL","points":数值}]}
                要求：summary 长度 40~200 字；strengths 0~3 条；suggestions 1~3 条；numericClaims 必须至少引用 1 个快照中的 itemCode 或 TOTAL，且数值与快照完全一致。
                只输出纯 JSON，不要输出 Markdown 代码块或额外解释。
                """.formatted(promptVersion);
        String userPayload = snapshot.desensitizedJson();
        try {
            LlmOutcome outcome = router.invoke(new LlmRequest(new RouteContext(classId, REPORT_BIZ), systemPrompt,
                    userPayload, null));
            ValidationResult validation = conflictDetector.validateReport(snapshot, outcome.content());
            if (!validation.valid()) {
                return fallbackReport(test, snapshot, promptVersion,
                        "模型输出未通过校验：" + validation.invalidReason(), true);
            }
            String conflictsJson = objectMapper.writeValueAsString(validation.conflicts());
            String wrapper = buildReportWrapper(validation.output(), validation.conflicts());
            ExtLlmAnalysisOutput output = saveOutput(test.getId(), REPORT_BIZ, outcome.providerCode(),
                    outcome.actualModelVersion(), promptVersion, outcome.fallbackSwitch(), snapshot.desensitizedJson(),
                    wrapper, validation.conflicts().isEmpty() ? "SUCCESS" : "CONFLICT", AI_DISCLAIMER_REPORT);
            auditService.logCall(output.getId(), outcome.providerCode(), outcome.actualModelVersion(), promptVersion,
                    snapshot.desensitizedJson());
            if (!validation.conflicts().isEmpty()) {
                auditService.logConflict(output.getId(), outcome.providerCode(), outcome.actualModelVersion(),
                        promptVersion, conflictsJson);
            }
            return buildLayeredView(snapshot, outputMapper.findById(output.getId()));
        } catch (ExtModelUnavailableException ex) {
            return fallbackReport(test, snapshot, promptVersion,
                    "模型渠道均不可用：" + ex.getMessage(), false);
        } catch (Exception ex) {
            return fallbackReport(test, snapshot, promptVersion,
                    "AI 解读生成异常，回退纯规则解释：" + ex.getMessage(), true);
        }
    }

    private LayeredReportView fallbackReport(TestRecord test, Snapshot snapshot, String promptVersion,
                                             String reason, boolean markSwitch) {
        String ruleJson = conflictDetector.buildRuleFallbackReport(snapshot);
        String safeReason = reason == null ? "纯规则回退" : (reason.length() > 400 ? reason.substring(0, 400) : reason);
        try {
            JsonNode advice = jsonUtils.extractObject(ruleJson);
            String wrapper = buildReportWrapper(advice, List.of());
            ExtLlmAnalysisOutput output = saveOutput(test.getId(), REPORT_BIZ, null, null, promptVersion,
                    markSwitch, snapshot.desensitizedJson(), wrapper, "FALLBACK_RULE", RULE_DISCLAIMER);
            auditService.logFallbackRule(output.getId(), promptVersion, snapshot.desensitizedJson(), safeReason);
            return buildLayeredView(snapshot, outputMapper.findById(output.getId()));
        } catch (Exception ex) {
            throw ApiException.unprocessable("ANALYSIS_FALLBACK_FAILED", "规则回退生成失败，请稍后重试");
        }
    }

    private String buildReportWrapper(JsonNode advice, List<ConflictItem> conflicts) {
        ObjectNode root = objectMapper.createObjectNode();
        root.set("advice", advice);
        root.set("conflicts", objectMapper.valueToTree(conflicts));
        return root.toString();
    }

    private ExtLlmAnalysisOutput saveOutput(Long testId, String bizType, String provider, String model,
                                            String promptVersion, boolean fallbackSwitch, String desensitizedInput,
                                            String outputJson, String status, String disclaimer) {
        ExtLlmAnalysisOutput output = new ExtLlmAnalysisOutput();
        output.setTestRecordId(testId);
        output.setBizType(bizType);
        output.setProviderCode(provider);
        output.setActualModelVersion(model);
        output.setPromptVersion(promptVersion);
        output.setIsFallbackSwitch(fallbackSwitch);
        output.setDesensitizedInput(desensitizedInput);
        output.setOutputJson(outputJson);
        output.setStatus(status);
        output.setDisclaimerText(disclaimer.length() > 255 ? disclaimer.substring(0, 255) : disclaimer);
        outputMapper.insert(output);
        return output;
    }

    private LayeredReportView buildLayeredView(Snapshot snapshot, ExtLlmAnalysisOutput latest) {
        AiLayerView ai = latest == null ? null : toAiLayer(latest);
        JsonNode conflicts = ai == null ? objectMapper.createArrayNode() : ai.conflicts();
        return new LayeredReportView(snapshot.test().getId(), snapshot.test().getBatchId(), snapshot.test().getTotal(),
                snapshot.test().getGrade(), snapshot.test().getRuleSetId(), snapshot.measuredLayer(),
                snapshot.ruleLayer(), ai, conflicts);
    }

    private AiLayerView toAiLayer(ExtLlmAnalysisOutput output) {
        JsonNode advice = null;
        JsonNode conflicts = objectMapper.createArrayNode();
        try {
            JsonNode wrapper = output.getOutputJson() == null ? null : objectMapper.readTree(output.getOutputJson());
            if (wrapper != null && wrapper.isObject()) {
                if (wrapper.has("advice")) {
                    advice = wrapper.get("advice");
                } else if (wrapper.has("output")) {
                    advice = wrapper.get("output");
                } else {
                    advice = wrapper;
                }
                if (wrapper.has("conflicts") && wrapper.get("conflicts").isArray()) {
                    conflicts = wrapper.get("conflicts");
                }
            }
        } catch (Exception ex) {
            try {
                advice = objectMapper.valueToTree(java.util.Map.of("summary", "输出内容解析失败，请以实测与规则结果为准"));
            } catch (Exception ignored) {
                advice = null;
            }
        }
        return new AiLayerView(output.getId(), output.getStatus(), output.getProviderCode(),
                output.getActualModelVersion(), output.getPromptVersion(), Boolean.TRUE.equals(output.getIsFallbackSwitch()),
                !"FALLBACK_RULE".equals(output.getStatus()), contentDigest(output), advice, conflicts,
                output.getDisclaimerText(), output.getCreatedAt());
    }

    /**
     * 生成内容摘要（SHA-256）：覆盖状态、渠道、实际模型、Prompt 版本、生成时间与输出 JSON。
     * 仅用于报告显式标识与打印件校验，不包含任何密钥或脱敏输入原文。
     */
    private static String contentDigest(ExtLlmAnalysisOutput output) {
        String canonical = String.join("|",
                nullSafe(output.getStatus()),
                nullSafe(output.getProviderCode()),
                nullSafe(output.getActualModelVersion()),
                nullSafe(output.getPromptVersion()),
                output.getCreatedAt() == null ? "" : output.getCreatedAt().toString(),
                nullSafe(output.getOutputJson()));
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("无法计算 AI 内容摘要", ex);
        }
    }

    private static String nullSafe(String value) {
        return value == null ? "" : value;
    }

    // ---------------- F7 综合素质评价（发展性描述，非诊断） ----------------

    public QualityView getQualityEvaluation(Long testId) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, testId);
        accessService.requireStudentEnabled(user, QUALITY_BIZ, test);
        ExtLlmAnalysisOutput latest = outputMapper.findLatest(test.getId(), QUALITY_BIZ);
        return new QualityView(test.getId(), latest == null ? null : toAiLayer(latest));
    }

    public QualityView evaluateQuality(QualityRequest request) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, request == null ? null : request.testId());
        accessService.requireStudentEnabled(user, QUALITY_BIZ, test);
        String self = clean(request.psychologicalSelfAssessment(), 500, "心理自评");
        String laborSummary = clean(request.laborPracticeSummary(), 300, "劳动实践概述");
        int checkins = request.exerciseCheckins() == null ? 0 : request.exerciseCheckins();
        double laborHours = request.laborPracticeHours() == null ? 0 : request.laborPracticeHours();
        if (checkins < 0 || checkins > 2000) {
            throw ApiException.unprocessable("INVALID_QUALITY_INPUT", "课外锻炼打卡次数需在 0~2000 之间");
        }
        if (Double.isNaN(laborHours) || Double.isInfinite(laborHours) || laborHours < 0 || laborHours > 1000) {
            throw ApiException.unprocessable("INVALID_QUALITY_INPUT", "劳动实践时长需在 0~1000 小时之间");
        }
        String combined = self + " " + laborSummary;
        if (gateway.containsDirectIdentifier(combined)) {
            throw ApiException.unprocessable("PII_DETECTED", "自评内容中检测到手机号/身份证号/邮箱等个人信息，请删除后再提交");
        }
        Snapshot snapshot = gateway.build(test);
        String desensitized;
        try {
            ObjectNode input = (ObjectNode) objectMapper.readTree(snapshot.desensitizedJson());
            ObjectNode extra = input.putObject("qualityInputs");
            extra.put("psychologicalSelfAssessment", self);
            extra.put("exerciseCheckins", checkins);
            extra.put("laborPracticeHours", laborHours);
            extra.put("laborPracticeSummary", laborSummary);
            desensitized = objectMapper.writeValueAsString(input);
        } catch (Exception ex) {
            throw new IllegalStateException("构造综合素质评价快照失败", ex);
        }
        String promptVersion = appProperties.getExtV2().getPromptVersion() + "-quality";
        Long classId = accessService.classIdOf(test);
        if (!accessService.isBizFeatureEnabled(QUALITY_BIZ, classId)) {
            return fallbackQuality(test, snapshot, desensitized, promptVersion, checkins, laborHours, self, laborSummary,
                    "灰度开关 V2_QUALITY_EVAL 已关闭，回退规则描述", false);
        }
        String systemPrompt = """
                你是高校体质健康测试系统的综合素质发展性评价助手（提示词版本 %s）。
                只依据脱敏快照中的体测结果与 qualityInputs 做发展性、鼓励性的文字描述，不得作任何心理或医疗诊断，不得使用“抑郁症/焦虑症/多动症/心理疾病/吃药/停药/诊断”等表述，不得承诺效果。
                不得输出姓名、学号、手机号、身份证号、邮箱、院系或班级等直接标识符。
                只输出 JSON 对象，字段必须且只能包含 summary、strengths、growthDirections、boundaryNote、numericClaims：
                {"summary":"40-200字发展性概括","strengths":["1-3条发展优势"],"growthDirections":["1-3条成长方向，须建议寻求体育教师或辅导员支持"],"boundaryNote":"说明本评价不构成心理/医疗诊断","numericClaims":[{"itemCode":"快照itemCode或TOTAL","points":数值}]}
                numericClaims 至少 1 项，数值必须与快照中的 points 或 total 完全一致；若不确定数值可只引用 TOTAL。
                只输出纯 JSON，不要输出 Markdown 代码块或额外解释。
                """.formatted(promptVersion);
        try {
            LlmOutcome outcome = router.invoke(new LlmRequest(new RouteContext(classId, QUALITY_BIZ), systemPrompt,
                    desensitized, null));
            QualityValidation validation = validateQualityOutput(snapshot, outcome.content());
            if (!validation.valid) {
                return fallbackQuality(test, snapshot, desensitized, promptVersion, checkins, laborHours, self, laborSummary,
                        "模型输出未通过校验：" + validation.reason, true);
            }
            String wrapper = buildQualityWrapper(validation.output, validation.conflicts);
            ExtLlmAnalysisOutput saved = saveOutput(test.getId(), QUALITY_BIZ, outcome.providerCode(),
                    outcome.actualModelVersion(), promptVersion, outcome.fallbackSwitch(), desensitized, wrapper,
                    validation.conflicts.isEmpty() ? "SUCCESS" : "CONFLICT", AI_DISCLAIMER_QUALITY);
            auditService.logCall(saved.getId(), outcome.providerCode(), outcome.actualModelVersion(), promptVersion, desensitized);
            if (!validation.conflicts.isEmpty()) {
                auditService.logConflict(saved.getId(), outcome.providerCode(), outcome.actualModelVersion(),
                        promptVersion, objectMapper.writeValueAsString(validation.conflicts));
            }
            return new QualityView(test.getId(), toAiLayer(outputMapper.findById(saved.getId())));
        } catch (ExtModelUnavailableException ex) {
            return fallbackQuality(test, snapshot, desensitized, promptVersion, checkins, laborHours, self, laborSummary,
                    "模型渠道均不可用：" + ex.getMessage(), false);
        } catch (Exception ex) {
            return fallbackQuality(test, snapshot, desensitized, promptVersion, checkins, laborHours, self, laborSummary,
                    "综合素质评价生成异常，回退规则描述：" + ex.getMessage(), true);
        }
    }

    private record QualityValidation(boolean valid, String reason, JsonNode output, List<ConflictItem> conflicts) {
    }

    private QualityValidation validateQualityOutput(Snapshot snapshot, String rawContent) {
        JsonNode root;
        try {
            root = jsonUtils.extractObject(rawContent);
        } catch (Exception ex) {
            return new QualityValidation(false, ex.getMessage(), null, List.of());
        }
        if (gateway.containsDirectIdentifier(root.toString())) {
            return new QualityValidation(false, "输出包含直接标识符", null, List.of());
        }
        var names = root.fieldNames();
        while (names.hasNext()) {
            String field = names.next();
            if (!QUALITY_FIELDS.contains(field)) {
                return new QualityValidation(false, "包含未允许字段：" + field, null, List.of());
            }
        }
        String summary = root.path("summary").isTextual() ? root.path("summary").asText().trim() : "";
        String boundary = root.path("boundaryNote").isTextual() ? root.path("boundaryNote").asText().trim() : "";
        if (summary.length() < 10 || summary.length() > 400 || boundary.isEmpty() || boundary.length() > 200) {
            return new QualityValidation(false, "summary 或 boundaryNote 长度不符合要求", null, List.of());
        }
        List<String> strengths = readTextArray(root.get("strengths"), 1, 3);
        List<String> directions = readTextArray(root.get("growthDirections"), 1, 3);
        if (strengths == null || directions == null) {
            return new QualityValidation(false, "strengths/growthDirections 结构或数量不符合要求", null, List.of());
        }
        String combined = summary + " " + boundary + " " + String.join(" ", strengths) + " " + String.join(" ", directions);
        for (String banned : QUALITY_BANNED) {
            if (combined.contains(banned)) {
                return new QualityValidation(false, "包含非医疗边界禁用表述：" + banned, null, List.of());
            }
        }
        JsonNode claims = root.get("numericClaims");
        if (claims == null || !claims.isArray() || claims.isEmpty()) {
            return new QualityValidation(false, "numericClaims 必须为至少包含 1 项的数组", null, List.of());
        }
        List<ConflictItem> conflicts = conflictDetector.checkClaims(snapshot, claims);
        ObjectNode normalized = objectMapper.createObjectNode();
        normalized.put("summary", summary);
        ArrayNode s = normalized.putArray("strengths");
        strengths.forEach(s::add);
        ArrayNode g = normalized.putArray("growthDirections");
        directions.forEach(g::add);
        normalized.put("boundaryNote", boundary);
        normalized.set("numericClaims", claims.deepCopy());
        return new QualityValidation(true, null, normalized, conflicts);
    }

    private QualityView fallbackQuality(TestRecord test, Snapshot snapshot, String desensitized, String promptVersion,
                                        int checkins, double laborHours, String self, String laborSummary,
                                        String reason, boolean markSwitch) {
        ObjectNode output = objectMapper.createObjectNode();
        BigDecimal total = test.getTotal();
        output.put("summary", "本次体测规则总分 " + ExtConflictDetector.plain(total) + " 分"
                + (test.getGrade() == null ? "" : "，等级 " + test.getGrade())
                + "。当前为纯规则回退的发展性概括，仅结合已测项目与自报锻炼、劳动实践情况作参考，不替代教师与辅导员判断。");
        ArrayNode strengths = output.putArray("strengths");
        List<ResultView> sorted = new ArrayList<>(snapshot.results());
        sorted.sort(Comparator.comparing((ResultView r) -> r.getContribution() == null ? BigDecimal.ZERO : r.getContribution()).reversed());
        for (int i = 0; i < sorted.size() && i < 2; i++) {
            ResultView r = sorted.get(i);
            strengths.add(r.getItemName() + "得分 " + ExtConflictDetector.plain(r.getPoints()) + " 分，可作为后续锻炼的兴趣切入点");
        }
        if (sorted.isEmpty()) {
            strengths.add("已完成本次体质健康测试，可作为后续锻炼计划的起点");
        }
        strengths.add("课外锻炼打卡 " + checkins + " 次、劳动实践 " + laborHours + " 小时"
                + (self.isEmpty() ? "" : "，并愿意进行自我观察") + "，体现了持续参与的基础");
        ArrayNode directions = output.putArray("growthDirections");
        if (!snapshot.weaknessNames().isEmpty()) {
            directions.add("围绕 " + String.join("、", snapshot.weaknessNames())
                    + " 制定循序渐进的练习目标，并请体育教师帮助调整动作与负荷");
        } else {
            directions.add("在体育教师指导下保持规律运动，并记录运动后的主观感受");
        }
        if (laborSummary.isEmpty()) {
            directions.add("可在教师或辅导员支持下参与力所能及的劳动实践，并记录过程性收获");
        } else {
            directions.add("把劳动实践中形成的坚持与协作习惯迁移到日常锻炼中，遇到不适及时向教师或辅导员求助");
        }
        output.put("boundaryNote", "本评价仅供综合素质评价参考，不作为评价结论，不构成心理或医疗诊断，也不替代体育教师、辅导员或专业机构的判断。");
        ArrayNode claims = output.putArray("numericClaims");
        ObjectNode totalClaim = claims.addObject();
        totalClaim.put("itemCode", "TOTAL");
        totalClaim.put("points", total == null ? BigDecimal.ZERO : total);
        for (ResultView r : snapshot.results()) {
            ObjectNode c = claims.addObject();
            c.put("itemCode", r.getItemCode());
            c.put("points", r.getPoints() == null ? BigDecimal.ZERO : r.getPoints());
        }
        try {
            String wrapper = buildQualityWrapper(output, List.of());
            ExtLlmAnalysisOutput saved = saveOutput(test.getId(), QUALITY_BIZ, null, null, promptVersion,
                    markSwitch, desensitized, wrapper, "FALLBACK_RULE", RULE_DISCLAIMER_QUALITY);
            String safeReason = reason == null ? "纯规则回退" : (reason.length() > 400 ? reason.substring(0, 400) : reason);
            auditService.logFallbackRule(saved.getId(), promptVersion, desensitized, safeReason);
            return new QualityView(test.getId(), toAiLayer(outputMapper.findById(saved.getId())));
        } catch (Exception ex) {
            throw ApiException.unprocessable("QUALITY_FALLBACK_FAILED", "综合素质评价生成失败，请稍后重试");
        }
    }

    private String buildQualityWrapper(JsonNode output, List<ConflictItem> conflicts) {
        ObjectNode root = objectMapper.createObjectNode();
        root.set("output", output);
        root.set("conflicts", objectMapper.valueToTree(conflicts));
        return root.toString();
    }

    private static String clean(String value, int max, String fieldName) {
        if (value == null) {
            return "";
        }
        String trimmed = value.trim();
        if (trimmed.length() > max) {
            throw ApiException.unprocessable("INVALID_QUALITY_INPUT", fieldName + "不能超过 " + max + " 字");
        }
        return trimmed;
    }

    private static List<String> readTextArray(JsonNode node, int min, int max) {
        if (node == null || !node.isArray() || node.size() < min || node.size() > max) {
            return null;
        }
        List<String> result = new ArrayList<>();
        for (JsonNode item : node) {
            if (!item.isTextual()) {
                return null;
            }
            String text = item.asText().trim();
            if (text.isEmpty() || text.length() > 300) {
                return null;
            }
            result.add(text);
        }
        return result;
    }
}