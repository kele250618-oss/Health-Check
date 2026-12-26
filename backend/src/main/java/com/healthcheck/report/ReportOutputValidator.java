package com.healthcheck.report;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.*;

/**
 * 严格校验模型 JSON：字段集合、项目编码、事实归属、强弱排序、建议白名单与摘要（不含数字）。
 */
public class ReportOutputValidator {

    private static final Set<String> REQUIRED_FIELDS = Set.of("focus", "strength", "facts", "tip", "summary");
    private final ObjectMapper strictMapper;

    public ReportOutputValidator(ObjectMapper objectMapper) {
        this.strictMapper = objectMapper.copy().enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    }

    public ValidatedReport.Result validate(String raw, ReportPromptContext ctx) {
        if (raw == null || raw.isBlank()) {
            return ValidatedReport.Result.fail("INVALID_JSON", "模型返回为空");
        }
        String text = raw.trim();
        if (text.startsWith("```")) {
            return ValidatedReport.Result.fail("INVALID_JSON", "模型返回了 Markdown 代码块而非纯 JSON");
        }
        JsonNode root;
        try {
            root = strictMapper.readTree(text);
        } catch (JsonProcessingException ex) {
            return ValidatedReport.Result.fail("INVALID_JSON", "模型返回不是合法 JSON");
        }
        if (root == null || !root.isObject()) {
            return ValidatedReport.Result.fail("INVALID_JSON", "模型返回必须是 JSON 对象");
        }
        Set<String> fields = new HashSet<>();
        root.fieldNames().forEachRemaining(fields::add);
        if (!fields.equals(REQUIRED_FIELDS)) {
            return ValidatedReport.Result.fail("INVALID_SHAPE",
                    "模型输出字段必须且只能是 focus、strength、facts、tip、summary");
        }
        JsonNode focusNode = root.get("focus");
        JsonNode strengthNode = root.get("strength");
        JsonNode factsNode = root.get("facts");
        JsonNode tipNode = root.get("tip");
        JsonNode summaryNode = root.get("summary");
        if (!focusNode.isTextual() || !strengthNode.isTextual() || !tipNode.isTextual()
                || !summaryNode.isTextual() || !factsNode.isArray() || factsNode.isEmpty()) {
            return ValidatedReport.Result.fail("INVALID_SHAPE", "模型输出字段类型或长度不符合约定");
        }
        String focus = focusNode.asText().trim();
        String strength = strengthNode.asText().trim();
        String tip = tipNode.asText().trim();
        String summary = summaryNode.asText().trim();

        Map<String, ReportPromptContext.Fact> factByItem = new LinkedHashMap<>();
        Map<String, ReportPromptContext.Fact> factByCode = new LinkedHashMap<>();
        for (ReportPromptContext.Fact fact : ctx.facts()) {
            factByItem.put(fact.itemCode(), fact);
            factByCode.put(fact.factCode(), fact);
        }
        if (!factByItem.containsKey(focus) || !factByItem.containsKey(strength)) {
            return ValidatedReport.Result.fail("INVALID_SHAPE", "focus 或 strength 不是本次评分的项目编码");
        }
        if (ctx.facts().size() > 1 && focus.equals(strength)) {
            return ValidatedReport.Result.fail("FACT_ORDER", "存在多个评分项目时，优势项目与可关注项目不能相同");
        }
        java.math.BigDecimal focusPoints = factByItem.get(focus).points();
        java.math.BigDecimal strengthPoints = factByItem.get(strength).points();
        if (strengthPoints.compareTo(focusPoints) < 0) {
            return ValidatedReport.Result.fail("FACT_ORDER", "strength 得分低于 focus，不符合强弱排序");
        }

        Set<String> allowedFactCodes = new HashSet<>(factByCode.keySet());
        ctx.changes().forEach(c -> allowedFactCodes.add(c.factCode()));
        Set<String> cited = new LinkedHashSet<>();
        for (JsonNode item : factsNode) {
            if (!item.isTextual() || item.asText().isBlank()) {
                return ValidatedReport.Result.fail("INVALID_SHAPE", "facts 必须是非空事实编号字符串数组");
            }
            String code = item.asText().trim();
            if (!allowedFactCodes.contains(code)) {
                return ValidatedReport.Result.fail("UNKNOWN_FACT", "引用了未知事实编号：" + code);
            }
            if (!cited.add(code)) {
                return ValidatedReport.Result.fail("INVALID_SHAPE", "facts 中存在重复事实编号：" + code);
            }
        }
        String focusFact = factByItem.get(focus).factCode();
        String strengthFact = factByItem.get(strength).factCode();
        if (!cited.contains(focusFact) || !cited.contains(strengthFact)) {
            return ValidatedReport.Result.fail("FACT_MISMATCH", "facts 未包含 focus 与 strength 对应的基础事实编号");
        }

        Optional<ReportPromptContext.Tip> tipOpt = ctx.tips().stream().filter(t -> t.code().equals(tip)).findFirst();
        if (tipOpt.isEmpty()) {
            return ValidatedReport.Result.fail("TIP_NOT_ALLOWED", "建议编号不在已审核白名单中");
        }
        ReportPromptContext.Tip selectedTip = tipOpt.get();
        if (selectedTip.itemCode() != null && !selectedTip.itemCode().equals(focus)) {
            return ValidatedReport.Result.fail("TIP_NOT_ALLOWED", "建议编号与可关注项目不匹配");
        }

        if (summary.length() < 2 || summary.length() > 200) {
            return ValidatedReport.Result.fail("SUMMARY_INVALID", "summary 长度须为 2~200 个字符");
        }
        if (containsDigit(summary)) {
            return ValidatedReport.Result.fail("SUMMARY_INVALID", "summary 不得包含数字，数字由程序填入");
        }
        return ValidatedReport.Result.ok(new ValidatedReport(focus, strength, List.copyOf(cited), tip, summary));
    }

    private boolean containsDigit(String s) {
        for (int i = 0; i < s.length(); i++) {
            if (Character.isDigit(s.charAt(i))) {
                return true;
            }
        }
        return false;
    }
}
