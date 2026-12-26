package com.healthcheck.report;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.config.AppProperties;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * 报告生成编排：调用可配置的大模型适配器、严格校验输出，任何失败均回退到固定模板。
 * 发送给模型的上下文只包含项目编码、得分、可比较变化与已审核建议编号，不含任何实名信息。
 */
@Component
public class ReportGenerator {

    public static final String SYSTEM_PROMPT = """
            你是体测报告助手。仅依据给定事实，选择一个优势项目和一个可关注项目，写一句简短说明。
            引用事实编号，不推断病因，不编造历史记录。只输出约定的 JSON。
            输出字段必须且只能是：
            {"focus":"项目编码","strength":"项目编码","facts":["F1","F2"],"tip":"T01","summary":"一句简短说明"}
            约束：
            1. focus 为可关注项目编码，strength 为优势项目编码；有多个项目时二者不能相同，且 strength 得分不得低于 focus。
            2. facts 必须包含 focus 与 strength 对应的基础事实编号，只能引用输入中出现的编号，不得重复。
            3. tip 必须从 allowedTips 中选择；当 allowedTips 中该项的 for 不为 null 时，必须等于 focus。
            4. summary 不得出现任何数字（数字与建议原文由程序填入），不得作疾病诊断或病因推断，长度 2~200 字。
            5. 只输出纯 JSON，不要输出 Markdown 代码块或额外解释。
            """;

    private final ReportModelClient modelClient;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final ReportOutputValidator validator;

    public ReportGenerator(ReportModelClient modelClient, AppProperties appProperties, ObjectMapper objectMapper) {
        this.modelClient = modelClient;
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.validator = new ReportOutputValidator(objectMapper);
    }

    public ReportGenerationOutcome generate(ReportPromptContext ctx) {
        AppProperties.Model model = appProperties.getModel();
        if (!model.isExternalEnabled()) {
            return templateOutcome(ctx, "EXTERNAL_DISABLED",
                    "外部模型调用默认关闭（配置模型：" + safeModelName(model) + "），使用固定模板");
        }
        String modelName = safeModelName(model);
        try {
            String systemPrompt = SYSTEM_PROMPT.replace("{promptVersion}", model.getPromptVersion());
            ModelCallResult res = modelClient.generateWithMeta(systemPrompt, buildPayload(ctx));
            String usedModel = res.modelName() == null || res.modelName().isBlank() ? modelName : res.modelName();
            ValidatedReport.Result result = validator.validate(res.content(), ctx);
            if (!result.valid()) {
                return templateOutcome(ctx, result.reason(),
                        "模型 " + usedModel + " 输出未通过校验：" + nullToEmpty(result.detail()));
            }
            String content = buildContent(ctx, result.report(), "MODEL");
            return new ReportGenerationOutcome("COMPLETED", usedModel, null, null, content);
        } catch (ModelCallException ex) {
            return templateOutcome(ctx, ex.getReason(), failureDetail(modelName, ex));
        } catch (Exception ex) {
            return templateOutcome(ctx, "MODEL_ERROR", "模型 " + modelName + " 调用异常：" + ex.getClass().getSimpleName());
        }
    }

    private String failureDetail(String modelName, ModelCallException ex) {
        String msg = ex.getMessage();
        if (msg == null || msg.isBlank()) {
            return "模型 " + modelName + " 调用失败（原因：" + ex.getReason() + "）";
        }
        return msg.startsWith("模型 ") ? msg : "模型 " + modelName + " 调用失败：" + msg;
    }

    public ReportGenerationOutcome templateOutcome(ReportPromptContext ctx, String reason, String detail) {
        if (ctx.facts() == null || ctx.facts().isEmpty()) {
            throw new IllegalStateException("缺少评分事实，无法生成模板报告");
        }
        int strengthIndex = 0;
        int focusIndex = 0;
        for (int i = 1; i < ctx.facts().size(); i++) {
            if (ctx.facts().get(i).points().compareTo(ctx.facts().get(strengthIndex).points()) >= 0) {
                strengthIndex = i;
            }
            if (ctx.facts().get(i).points().compareTo(ctx.facts().get(focusIndex).points()) < 0) {
                focusIndex = i;
            }
        }
        ReportPromptContext.Fact strengthFact = ctx.facts().get(strengthIndex);
        ReportPromptContext.Fact focusFact = ctx.facts().get(focusIndex);
        ReportPromptContext.Tip tip = selectTemplateTip(ctx.tips(), focusFact.itemCode());
        SortedSet<String> cited = new TreeSet<>();
        cited.add(strengthFact.factCode());
        cited.add(focusFact.factCode());
        String summary;
        if (strengthFact.itemCode().equals(focusFact.itemCode())) {
            summary = "本次仅有一个评分项目，可关注" + focusFact.itemName() + "的日常练习与稳定发挥。";
        } else {
            summary = strengthFact.itemName() + "表现相对较好，可优先关注" + focusFact.itemName() + "。";
        }
        ValidatedReport report = new ValidatedReport(focusFact.itemCode(), strengthFact.itemCode(),
                List.copyOf(cited), tip == null ? "" : tip.code(), summary);
        String content = buildContent(ctx, report, "TEMPLATE");
        return new ReportGenerationOutcome("FALLBACK", "template-v1", reason, truncate(detail, 500), content);
    }

    public String buildPayload(ReportPromptContext ctx) {
        ObjectNode payload = objectMapper.createObjectNode();
        ArrayNode facts = payload.putArray("facts");
        for (ReportPromptContext.Fact fact : ctx.facts()) {
            ObjectNode node = facts.addObject();
            node.put("fact", fact.factCode());
            node.put("item", fact.itemCode());
            node.put("points", formatOneDecimal(fact.points()));
        }
        ArrayNode changes = payload.putArray("changes");
        for (ReportPromptContext.Change change : ctx.changes()) {
            ObjectNode node = changes.addObject();
            node.put("fact", change.factCode());
            node.put("item", change.itemCode());
            node.put("delta", signed(formatOneDecimal(change.delta())));
        }
        ArrayNode allowedTips = payload.putArray("allowedTips");
        for (ReportPromptContext.Tip tip : ctx.tips()) {
            ObjectNode node = allowedTips.addObject();
            node.put("id", tip.code());
            if (tip.itemCode() == null) {
                node.putNull("for");
            } else {
                node.put("for", tip.itemCode());
            }
        }
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("无法序列化模型输入", ex);
        }
    }

    private ReportPromptContext.Tip selectTemplateTip(List<ReportPromptContext.Tip> tips, String focusItem) {
        if (tips == null || tips.isEmpty()) {
            return null;
        }
        return tips.stream().filter(t -> focusItem.equals(t.itemCode())).findFirst()
                .orElseGet(() -> tips.stream().filter(t -> t.itemCode() == null).findFirst()
                        .orElse(tips.get(0)));
    }

    private String buildContent(ReportPromptContext ctx, ValidatedReport report, String source) {
        try {
            ObjectNode content = objectMapper.createObjectNode();
            content.put("focus", report.focus());
            content.put("strength", report.strength());
            ArrayNode factsArr = content.putArray("facts");
            report.facts().forEach(factsArr::add);
            content.put("tip", report.tip());
            content.put("summary", report.summary());
            content.put("source", source);
            content.put("promptVersion", appProperties.getModel().getPromptVersion());
            content.put("generatedAt", LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS).toString());

            ObjectNode resolved = content.putObject("resolved");
            Map<String, ReportPromptContext.Fact> baseFacts = new LinkedHashMap<>();
            ctx.facts().forEach(f -> baseFacts.put(f.factCode(), f));
            Map<String, ReportPromptContext.Change> changeFacts = new LinkedHashMap<>();
            ctx.changes().forEach(c -> changeFacts.put(c.factCode(), c));
            ArrayNode resolvedFacts = resolved.putArray("facts");
            for (String code : report.facts()) {
                ReportPromptContext.Fact base = baseFacts.get(code);
                if (base != null) {
                    ObjectNode f = resolvedFacts.addObject();
                    f.put("code", code);
                    f.put("kind", "CURRENT");
                    f.put("itemCode", base.itemCode());
                    f.put("itemName", base.itemName());
                    f.put("points", formatOneDecimal(base.points()));
                    f.put("text", base.itemName() + "：" + formatOneDecimal(base.points()) + " 分");
                } else {
                    ReportPromptContext.Change change = changeFacts.get(code);
                    if (change != null) {
                        ObjectNode f = resolvedFacts.addObject();
                        f.put("code", code);
                        f.put("kind", "CHANGE");
                        f.put("itemCode", change.itemCode());
                        f.put("itemName", change.itemName());
                        f.put("delta", signed(formatOneDecimal(change.delta())));
                        f.put("text", change.itemName() + "：与上一可比版本相比得分变化 "
                                + signed(formatOneDecimal(change.delta())) + " 分");
                    }
                }
            }
            ReportPromptContext.Fact focusFact = ctx.facts().stream()
                    .filter(f -> f.itemCode().equals(report.focus())).findFirst().orElse(null);
            ReportPromptContext.Fact strengthFact = ctx.facts().stream()
                    .filter(f -> f.itemCode().equals(report.strength())).findFirst().orElse(null);
            resolved.put("focusName", focusFact == null ? report.focus() : focusFact.itemName());
            resolved.put("strengthName", strengthFact == null ? report.strength() : strengthFact.itemName());
            ReportPromptContext.Tip tip = ctx.tips().stream()
                    .filter(t -> t.code().equals(report.tip())).findFirst().orElse(null);
            resolved.put("tipTitle", tip == null ? "" : tip.title());
            resolved.put("tipText", tip == null ? "" : tip.content());
            return objectMapper.writeValueAsString(content);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("无法序列化报告内容", ex);
        }
    }

    private String formatOneDecimal(BigDecimal value) {
        return value.setScale(1, RoundingMode.HALF_UP).toPlainString();
    }

    private String signed(String value) {
        return value.startsWith("-") ? value : "+" + value;
    }

    private String safeModelName(AppProperties.Model model) {
        return model.getName() == null || model.getName().isBlank() ? "unconfigured-model" : model.getName();
    }

    private String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() > max ? value.substring(0, max) : value;
    }

    private String nullToEmpty(String value) {
        return value == null ? "" : value;
    }
}
