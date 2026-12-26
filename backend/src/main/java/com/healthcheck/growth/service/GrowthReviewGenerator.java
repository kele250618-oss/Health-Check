package com.healthcheck.growth.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.config.AppProperties;
import com.healthcheck.report.ModelCallException;
import com.healthcheck.report.ModelCallResult;
import com.healthcheck.report.ReportModelClient;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * P5 周报解释生成器：候选唯一时直接规则渲染（不调用模型）；多候选时调用模型，
 * 只允许模型在候选模板/候选建议/已有事实编号中选择，输出字段做严格白名单校验，
 * 任何超时、未知事实、额外字段或越界建议（如要求提高强度）都回退为规则首选候选。
 */
public final class GrowthReviewGenerator {

    public static final String PROMPT_TEMPLATE = """
            你是学生体质提升周报的解释选择助手（提示词版本 {promptVersion}）。
            你只能从 allowedChoices.templates 中选择 1 个结论模板、从 allowedChoices.tips 中选择 1 条建议，并引用 facts 中真实存在的编号。
            不得编造事实，不得给出加量、提高强度、节食、减重或补剂建议，不得作疾病诊断。
            只输出如下 JSON，且字段必须且只能包含 templateId、tipId、facts：
            {"templateId":"候选模板编号","tipId":"候选建议编号","facts":["F_编号"]}
            约束：
            1. templateId 必须来自 allowedChoices.templates；tipId 必须来自 allowedChoices.tips。
            2. facts 只能引用输入 facts 中出现的编号，数量 1~4 个，不得重复。
            3. 若输入中出现 F_DISCOMFORT，tipId 必须选择休息或联系教师相关的候选。
            4. 只输出纯 JSON，不要输出 Markdown 代码块或额外解释。
            """;

    private static final List<String> BANNED_PHRASES = List.of(
            "加量", "增加强度", "提高强度", "加大强度", "加练", "翻倍", "节食", "减肥", "减重", "减脂", "补剂");
    private static final Set<String> ALLOWED_FIELDS = Set.of("templateId", "tipId", "facts");
    private static final Set<String> DISCOMFORT_TIPS = Set.of("TIP_REST", "TIP_TALK");

    private final ReportModelClient modelClient;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;

    public GrowthReviewGenerator(ReportModelClient modelClient, AppProperties appProperties, ObjectMapper objectMapper) {
        this.modelClient = modelClient;
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
    }

    public record GenerationResult(String modelSource, String modelName, String fallbackReason, String fallbackDetail,
                                   int durationMs, String templateId, String templateText, String tipId,
                                   String tipText, List<String> citedFacts, String promptVersion,
                                   String conclusionText) {
    }

    public GenerationResult generate(WeeklyReviewBuilder.BuiltReview built) {
        String promptVersion = appProperties.getGrowth().getReviewPromptVersion();
        if (!built.modelNeeded()) {
            return templateResult(built, promptVersion, "TEMPLATE", "rule-engine", null,
                    "候选唯一，由规则直接渲染，未调用模型。", 0);
        }
        AppProperties.Model model = appProperties.getModel();
        if (!model.isExternalEnabled()) {
            return fallback(built, promptVersion, "EXTERNAL_DISABLED",
                    "外部模型调用默认关闭（配置模型：" + safeModelName(model) + "），回退为规则首选候选。", 0);
        }
        String modelName = safeModelName(model);
        long start = System.nanoTime();
        try {
            String systemPrompt = PROMPT_TEMPLATE.replace("{promptVersion}", promptVersion);
            ModelCallResult res = modelClient.generateWithMeta(systemPrompt, buildPayload(built, promptVersion));
            int ms = elapsedMs(start);
            String usedModel = res.modelName() == null || res.modelName().isBlank() ? modelName : res.modelName();
            ValidationResult result = validate(res.content(), built);
            if (!result.valid()) {
                return fallback(built, promptVersion, result.reason(),
                        "模型 " + usedModel + " 输出未通过校验：" + result.detail(), ms);
            }
            String templateText = textOf(built.templateChoices(), result.templateId());
            String tipText = textOf(built.tipChoices(), result.tipId());
            return new GenerationResult("MODEL", usedModel, null, null, ms, result.templateId(), templateText,
                    result.tipId(), tipText, result.facts(), promptVersion, templateText + " " + tipText);
        } catch (ModelCallException ex) {
            return fallback(built, promptVersion, ex.getReason(), failureDetail(modelName, ex), elapsedMs(start));
        } catch (Exception ex) {
            return fallback(built, promptVersion, "MODEL_ERROR",
                    "模型 " + modelName + " 调用异常：" + ex.getClass().getSimpleName(), elapsedMs(start));
        }
    }

    private String failureDetail(String modelName, ModelCallException ex) {
        String msg = ex.getMessage();
        if (msg == null || msg.isBlank()) {
            return "模型 " + modelName + " 调用失败（原因：" + ex.getReason() + "）";
        }
        return msg.startsWith("模型 ") ? msg : "模型 " + modelName + " 调用失败：" + msg;
    }

    private GenerationResult templateResult(WeeklyReviewBuilder.BuiltReview built, String promptVersion, String source,
                                            String modelName, String reason, String note, int ms) {
        String templateText = textOf(built.templateChoices(), built.defaultTemplateId());
        String tipText = textOf(built.tipChoices(), built.defaultTipId());
        List<String> cited = defaultFacts(built);
        return new GenerationResult(source, modelName, reason, note, ms,
                built.defaultTemplateId(), templateText, built.defaultTipId(), tipText, cited, promptVersion,
                templateText + " " + tipText);
    }

    private GenerationResult fallback(WeeklyReviewBuilder.BuiltReview built, String promptVersion, String reason,
                                      String detail, int ms) {
        return templateResult(built, promptVersion, "FALLBACK", safeModelName(appProperties.getModel()), reason, detail, ms);
    }

    private List<String> defaultFacts(WeeklyReviewBuilder.BuiltReview built) {
        List<String> cited = new ArrayList<>();
        for (String key : List.of("F_DUE", "F_DONE", "F_RATE", "F_DISCOMFORT")) {
            if (built.facts().containsKey(key) && cited.size() < 4) {
                cited.add(key);
            }
        }
        if (cited.isEmpty() && !built.facts().isEmpty()) {
            cited.add(built.facts().keySet().iterator().next());
        }
        return cited;
    }

    private String textOf(List<WeeklyReviewBuilder.Choice> choices, String id) {
        return choices.stream().filter(c -> c.id().equals(id)).map(WeeklyReviewBuilder.Choice::text).findFirst().orElse("");
    }

    public String buildPayload(WeeklyReviewBuilder.BuiltReview built, String promptVersion) {
        ObjectNode payload = objectMapper.createObjectNode();
        payload.put("promptVersion", promptVersion);
        ObjectNode week = payload.putObject("week");
        week.put("weekStart", built.stats().weekStart().toString());
        week.put("weekEnd", built.stats().weekEnd().toString());
        ObjectNode stats = payload.putObject("stats");
        stats.put("due", built.stats().dueSessions());
        stats.put("done", built.stats().doneSessions());
        stats.put("partial", built.stats().partialSessions());
        stats.put("skipped", built.stats().skippedSessions());
        stats.put("aborted", built.stats().abortedSessions());
        stats.put("completionRate", built.stats().completionRateText());
        if (built.stats().selfReportedLoad() != null) {
            stats.put("selfReportedLoad", built.stats().selfReportedLoad());
        }
        ArrayNode facts = payload.putArray("facts");
        built.facts().forEach((id, text) -> {
            ObjectNode f = facts.addObject();
            f.put("id", id);
            f.put("text", text);
        });
        ObjectNode allowed = payload.putObject("allowedChoices");
        ArrayNode templates = allowed.putArray("templates");
        for (WeeklyReviewBuilder.Choice c : built.templateChoices()) {
            ObjectNode n = templates.addObject();
            n.put("id", c.id());
            n.put("text", c.text());
        }
        ArrayNode tips = allowed.putArray("tips");
        for (WeeklyReviewBuilder.Choice c : built.tipChoices()) {
            ObjectNode n = tips.addObject();
            n.put("id", c.id());
            n.put("text", c.text());
        }
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (Exception ex) {
            throw new IllegalStateException("无法序列化周报模型输入", ex);
        }
    }

    public record ValidationResult(boolean valid, String reason, String detail, String templateId, String tipId,
                                   List<String> facts) {
    }

    public ValidationResult validate(String raw, WeeklyReviewBuilder.BuiltReview built) {
        if (raw == null || raw.isBlank()) {
            return invalid("EMPTY_RESPONSE", "模型返回为空");
        }
        String text = raw.trim();
        for (String banned : BANNED_PHRASES) {
            if (text.contains(banned)) {
                return invalid("UNSAFE_SUGGESTION", "模型输出包含越界建议关键词：" + banned);
            }
        }
        if (text.startsWith("```")) {
            return invalid("NON_JSON", "模型输出包含 Markdown 代码块，要求纯 JSON");
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(text);
        } catch (Exception ex) {
            return invalid("INVALID_JSON", "模型输出不是合法 JSON");
        }
        if (root == null || !root.isObject()) {
            return invalid("INVALID_JSON", "模型输出顶层必须是 JSON 对象");
        }
        Set<String> fields = new HashSet<>();
        Iterator<String> names = root.fieldNames();
        while (names.hasNext()) {
            fields.add(names.next());
        }
        for (String field : fields) {
            if (!ALLOWED_FIELDS.contains(field)) {
                return invalid("EXTRA_FIELD", "模型输出包含约定之外的字段：" + field);
            }
        }
        for (String required : ALLOWED_FIELDS) {
            if (!fields.contains(required)) {
                return invalid("SCHEMA_MISMATCH", "模型输出缺少必需字段：" + required);
            }
        }
        if (!root.get("templateId").isTextual() || !root.get("tipId").isTextual() || !root.get("facts").isArray()) {
            return invalid("SCHEMA_MISMATCH", "模型输出字段类型不符合约定");
        }
        String templateId = root.get("templateId").asText();
        String tipId = root.get("tipId").asText();
        if (built.templateChoices().stream().noneMatch(c -> c.id().equals(templateId))) {
            return invalid("UNKNOWN_TEMPLATE", "模型选择了候选之外的模板：" + templateId);
        }
        if (built.tipChoices().stream().noneMatch(c -> c.id().equals(tipId))) {
            return invalid("UNKNOWN_TIP", "模型选择了候选之外的建议：" + tipId);
        }
        JsonNode factsNode = root.get("facts");
        if (factsNode.isEmpty() || factsNode.size() > 4) {
            return invalid("INVALID_FACTS", "facts 需为 1 至 4 个事实编号");
        }
        LinkedHashSet<String> cited = new LinkedHashSet<>();
        for (JsonNode n : factsNode) {
            if (!n.isTextual()) {
                return invalid("INVALID_FACTS", "facts 元素必须为字符串编号");
            }
            String id = n.asText();
            if (!built.facts().containsKey(id)) {
                return invalid("UNKNOWN_FACT", "模型引用了输入中不存在的事实编号：" + id);
            }
            if (!cited.add(id)) {
                return invalid("DUPLICATE_FACT", "模型重复引用事实编号：" + id);
            }
        }
        if (built.facts().containsKey("F_DISCOMFORT") && !DISCOMFORT_TIPS.contains(tipId)) {
            return invalid("DISCOMFORT_TIP_REQUIRED", "本周存在身体不适反馈，模型未选择休息/联系教师类候选建议");
        }
        return new ValidationResult(true, null, null, templateId, tipId, new ArrayList<>(cited));
    }

    private ValidationResult invalid(String reason, String detail) {
        return new ValidationResult(false, reason, detail, null, null, List.of());
    }

    private int elapsedMs(long startNanos) {
        return (int) Math.min(Integer.MAX_VALUE, (System.nanoTime() - startNanos) / 1_000_000L);
    }

    private String safeModelName(AppProperties.Model model) {
        return model.getName() == null || model.getName().isBlank() ? "unconfigured-model" : model.getName();
    }
}