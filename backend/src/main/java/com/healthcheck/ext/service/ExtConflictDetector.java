package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.dto.ResultView;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * 冲突比对器：所有涉及分数/数值的 AI 表述必须与规则评分结果逐项一致；
 * 不一致项写入冲突明细并拒绝直接生效，展示层始终以规则结果为准。
 */
@Service
public class ExtConflictDetector {

    private static final Set<String> ALLOWED_FIELDS = Set.of("summary", "strengths", "suggestions", "numericClaims");
    private static final List<String> BANNED_PHRASES = List.of("诊断为", "确诊", "患有", "处方药", "吃药", "停药", "节食", "减肥药", "保证提高", "包治");

    private final ExtDesensitizationGateway gateway;
    private final ExtJsonUtils jsonUtils;
    private final ObjectMapper objectMapper;

    public ExtConflictDetector(ExtDesensitizationGateway gateway, ExtJsonUtils jsonUtils, ObjectMapper objectMapper) {
        this.gateway = gateway;
        this.jsonUtils = jsonUtils;
        this.objectMapper = objectMapper;
    }

    public record ConflictItem(String type, String itemCode, String claimed, String actual, String message) {
    }

    public record ValidationResult(boolean valid, String invalidReason, JsonNode output, List<ConflictItem> conflicts) {
    }

    public ValidationResult validateReport(ExtDesensitizationGateway.Snapshot snapshot, String rawContent) {
        JsonNode root;
        try {
            root = jsonUtils.extractObject(rawContent);
        } catch (Exception ex) {
            return new ValidationResult(false, ex.getMessage(), null, List.of());
        }
        if (gateway.containsDirectIdentifier(root.toString())) {
            return new ValidationResult(false, "模型输出包含手机号/身份证号/邮箱等直接标识符，已拦截", null, List.of());
        }
        Iterator<String> fieldNames = root.fieldNames();
        while (fieldNames.hasNext()) {
            String field = fieldNames.next();
            if (!ALLOWED_FIELDS.contains(field)) {
                return new ValidationResult(false, "模型输出包含未允许字段：" + field, null, List.of());
            }
        }
        String summary = text(root, "summary");
        if (summary == null || summary.length() < 8 || summary.length() > 400) {
            return new ValidationResult(false, "summary 缺失或长度不在 8~400 字", null, List.of());
        }
        List<String> strengths = stringArray(root.get("strengths"), 0, 3);
        List<String> suggestions = stringArray(root.get("suggestions"), 1, 3);
        if (strengths == null || suggestions == null) {
            return new ValidationResult(false, "strengths/suggestions 结构或数量不符合要求", null, List.of());
        }
        String combined = summary + " " + String.join(" ", strengths) + " " + String.join(" ", suggestions);
        for (String banned : BANNED_PHRASES) {
            if (combined.contains(banned)) {
                return new ValidationResult(false, "模型输出包含非医疗边界禁用表述：" + banned, null, List.of());
            }
        }
        JsonNode claims = root.get("numericClaims");
        if (claims == null || !claims.isArray()) {
            return new ValidationResult(false, "numericClaims 必须为数组", null, List.of());
        }

        List<ConflictItem> conflicts = checkClaims(snapshot, claims);

        ObjectNode normalized = objectMapper.createObjectNode();
        normalized.put("summary", summary);
        ArrayNode sArr = normalized.putArray("strengths");
        strengths.forEach(sArr::add);
        ArrayNode gArr = normalized.putArray("suggestions");
        suggestions.forEach(gArr::add);
        normalized.set("numericClaims", claims.deepCopy());
        return new ValidationResult(true, null, normalized, conflicts);
    }

    public List<ConflictItem> checkClaims(ExtDesensitizationGateway.Snapshot snapshot, JsonNode claims) {
        Map<String, ResultView> byCode = snapshot.results().stream()
                .collect(Collectors.toMap(ResultView::getItemCode, Function.identity(), (a, b) -> a));
        List<ConflictItem> conflicts = new ArrayList<>();
        if (claims == null || !claims.isArray()) {
            return conflicts;
        }
        for (JsonNode claim : claims) {
            if (!claim.isObject()) {
                conflicts.add(new ConflictItem("INVALID_CLAIM", "", claim.toString(), "", "数值声明格式不合法"));
                continue;
            }
            String code = claim.path("itemCode").asText("");
            JsonNode pointsNode = claim.get("points");
            String claimed = pointsNode == null || pointsNode.isNull() ? "" : pointsNode.asText();
            if ("TOTAL".equalsIgnoreCase(code)) {
                BigDecimal total = snapshot.test().getTotal();
                if (!numericEquals(pointsNode, total)) {
                    conflicts.add(new ConflictItem("TOTAL_MISMATCH", "TOTAL", claimed,
                            total == null ? "" : plain(total), "AI 声称的总分与规则总分不一致，以规则层为准"));
                }
                continue;
            }
            ResultView result = byCode.get(code);
            if (result == null) {
                conflicts.add(new ConflictItem("UNKNOWN_ITEM", code, claimed, "", "AI 引用了本次体测中不存在的项目编号，以规则层为准"));
                continue;
            }
            if (!numericEquals(pointsNode, result.getPoints())) {
                conflicts.add(new ConflictItem("ITEM_MISMATCH", code, claimed,
                        result.getPoints() == null ? "" : plain(result.getPoints()),
                        "AI 声称的「" + result.getItemName() + "」得分与规则结果不一致，以规则层为准"));
            }
        }
        return conflicts;
    }

    /** 纯规则回退解释：不调用模型，内容完全来自实测与规则结果。 */
    public String buildRuleFallbackReport(ExtDesensitizationGateway.Snapshot snapshot) {
        ObjectNode root = objectMapper.createObjectNode();
        BigDecimal total = snapshot.test().getTotal();
        root.put("summary", "本次体测规则总分为 " + (total == null ? "—" : plain(total)) + " 分"
                + (snapshot.test().getGrade() == null ? "" : "，等级 " + snapshot.test().getGrade())
                + "。当前为纯规则回退解释，仅复述实测与评分结果，不替代体育教师判断。");
        ArrayNode strengths = root.putArray("strengths");
        List<ResultView> sorted = new ArrayList<>(snapshot.results());
        sorted.sort(Comparator.comparing((ResultView r) -> r.getContribution() == null ? BigDecimal.ZERO : r.getContribution()).reversed());
        for (int i = 0; i < sorted.size() && i < 2; i++) {
            ResultView r = sorted.get(i);
            strengths.add("优势项目：" + r.getItemName() + "（" + plain(r.getValue()) + (r.getUnit() == null ? "" : r.getUnit())
                    + "，得分 " + plain(r.getPoints()) + " 分，贡献 " + plain(r.getContribution()) + "）");
        }
        if (sorted.isEmpty()) {
            strengths.add("暂无已计分的单项结果");
        }
        ArrayNode suggestions = root.putArray("suggestions");
        if (snapshot.weaknessNames().isEmpty()) {
            suggestions.add("请结合体育教师课堂观察安排后续练习，避免自行加大运动量。");
        } else {
            suggestions.add("在体育教师指导下，优先巩固薄弱项目：" + String.join("、", snapshot.weaknessNames())
                    + "；训练计划需经健康筛查与教师复核后执行。");
        }
        ArrayNode claims = root.putArray("numericClaims");
        for (ResultView r : snapshot.results()) {
            ObjectNode c = claims.addObject();
            c.put("itemCode", r.getItemCode());
            c.put("points", r.getPoints() == null ? java.math.BigDecimal.ZERO : r.getPoints());
        }
        ObjectNode totalClaim = claims.addObject();
        totalClaim.put("itemCode", "TOTAL");
        totalClaim.put("points", total == null ? java.math.BigDecimal.ZERO : total);
        try {
            return objectMapper.writeValueAsString(root);
        } catch (Exception ex) {
            throw new IllegalStateException("生成规则回退内容失败", ex);
        }
    }

    private static boolean numericEquals(JsonNode node, BigDecimal actual) {
        if (node == null || node.isNull() || actual == null) {
            return false;
        }
        try {
            BigDecimal claimed;
            if (node.isNumber()) {
                claimed = node.decimalValue();
            } else if (node.isTextual()) {
                claimed = new BigDecimal(node.asText().trim());
            } else {
                return false;
            }
            return claimed.compareTo(actual) == 0;
        } catch (Exception ex) {
            return false;
        }
    }

    private static List<String> stringArray(JsonNode node, int min, int max) {
        if (node == null || !node.isArray()) {
            return null;
        }
        int size = node.size();
        if (size < min || size > max) {
            return null;
        }
        List<String> result = new ArrayList<>();
        for (JsonNode item : node) {
            if (!item.isTextual()) {
                return null;
            }
            String v = item.asText().trim();
            if (v.isEmpty() || v.length() > 300) {
                return null;
            }
            result.add(v);
        }
        return result;
    }

    private static String text(JsonNode root, String field) {
        JsonNode node = root.get(field);
        return node != null && node.isTextual() ? node.asText().trim() : null;
    }

    public static String plain(BigDecimal value) {
        return value == null ? "—" : value.stripTrailingZeros().toPlainString();
    }
}