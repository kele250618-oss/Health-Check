package com.healthcheck.ext.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.healthcheck.ext.service.ExtAnalysisService;
import com.healthcheck.ext.service.ExtAnalysisService.AiLayerView;
import com.healthcheck.ext.service.ExtAnalysisService.LayeredReportView;
import com.healthcheck.ext.service.ExtAnalysisService.QualityRequest;
import com.healthcheck.ext.service.ExtAnalysisService.QualityView;
import com.healthcheck.ext.service.ExtAnalysisService.ReportExplainRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * 学生端 F1/F6/F7/F8：分层报告、AI 解读、纯规则回退、综合素质评价与 CSV 导出。
 */
@RestController
@RequestMapping("/api/v1/ext/students/me")
public class ExtAnalysisController {

    private final ExtAnalysisService analysisService;

    public ExtAnalysisController(ExtAnalysisService analysisService) {
        this.analysisService = analysisService;
    }

    @GetMapping("/reports/layered")
    public LayeredReportView layered(@RequestParam(required = false) Long testId) {
        return analysisService.getLayeredReport(testId);
    }

    @PostMapping("/reports/explain")
    public LayeredReportView explain(@RequestBody(required = false) ReportExplainRequest request) {
        return analysisService.explainReport(request == null ? new ReportExplainRequest(null, false) : request);
    }

    @GetMapping("/quality-evaluation")
    public QualityView getQuality(@RequestParam(required = false) Long testId) {
        return analysisService.getQualityEvaluation(testId);
    }

    @PostMapping("/quality-evaluation")
    public QualityView evaluateQuality(@RequestBody QualityRequest request) {
        return analysisService.evaluateQuality(request);
    }

    @GetMapping("/reports/export")
    public ResponseEntity<byte[]> exportLayeredReport(@RequestParam(required = false) Long testId) {
        LayeredReportView report = analysisService.getLayeredReport(testId);
        List<String> lines = new ArrayList<>();
        lines.add("层次,项目/字段,实测值/得分,单位,规则结果/权重,说明");
        for (Map<String, Object> m : report.measured()) {
            lines.add(row("实测结果", str(m.get("itemName")), str(m.get("value")), str(m.get("unit")), "",
                    "原始实测成绩（只读）" + dictionaryNote(m)));
        }
        for (Map<String, Object> r : report.ruleResult()) {
            lines.add(row("规则计算结果", str(r.get("itemName")),
                    "得分 " + str(r.get("points")), "",
                    "权重 " + str(r.get("weight")) + " / 贡献 " + str(r.get("contribution")),
                    "评分规则计算结果（只读）"));
        }
        lines.add(row("规则计算结果", "总分", str(report.total()), "", "等级 " + (report.grade() == null ? "—" : report.grade()),
                "评分规则计算结果（只读）"));
        AiLayerView ai = report.ai();
        if (ai == null) {
            lines.add(row("AI参考建议", "状态", "尚未生成", "", "", "无 AI 数据时仅展示实测与规则结果"));
        } else {
            lines.add(row("AI参考建议", "生成状态", ai.status(), "",
                    ("AI 标识：" + (ai.aiGenerated() ? "AI生成" : "纯规则回退"))
                            + (ai.providerCode() == null ? "" : " / " + ai.providerCode() + "/" + ai.actualModelVersion()),
                    ai.disclaimerText() == null ? "" : ai.disclaimerText()));
            lines.add(row("AI标识", "显式/隐式标识", ai.aiGenerated() ? "AI生成" : "纯规则回退（非AI生成）", "",
                    "模型：" + (ai.actualModelVersion() == null ? "—" : ai.actualModelVersion())
                            + " / Prompt版本：" + ai.promptVersion(),
                    "生成时间：" + (ai.createdAt() == null ? "—" : ai.createdAt())));
            lines.add(row("AI标识", "SHA-256 摘要", ai.contentDigest() == null ? "" : ai.contentDigest(), "",
                    "SHA-256", "覆盖状态、渠道、实际模型、Prompt版本、生成时间与输出内容"));
            JsonNode out = ai.output();
            if (out != null) {
                if (out.has("summary")) {
                    lines.add(row("AI参考建议", "summary", out.path("summary").asText(""), "", "", "以实测与规则结果为准"));
                }
                appendArray(lines, "strengths", out.get("strengths"));
                appendArray(lines, "suggestions", out.get("suggestions"));
                appendArray(lines, "growthDirections", out.get("growthDirections"));
                if (out.has("boundaryNote")) {
                    lines.add(row("AI参考建议", "边界说明", out.path("boundaryNote").asText(""), "", "", ""));
                }
            }
            if (ai.conflicts() != null && ai.conflicts().isArray() && !ai.conflicts().isEmpty()) {
                lines.add(row("冲突提示", "冲突数量", String.valueOf(ai.conflicts().size()), "", "", "界面与导出均以实测和规则结果为准"));
                for (JsonNode c : ai.conflicts()) {
                    lines.add(row("冲突提示", c.path("itemCode").asText(""), c.path("claimed").asText(""),
                            "", c.path("actual").asText(""), c.path("message").asText("")));
                }
            }
        }
        String csv = "\uFEFF" + String.join("\r\n", lines);
        String filename = "layered-report-" + report.testId() + ".csv";
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("text/csv;charset=UTF-8"));
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"");
        return ResponseEntity.ok().headers(headers).body(csv.getBytes(StandardCharsets.UTF_8));
    }

    private static void appendArray(List<String> lines, String label, JsonNode array) {
        if (array == null || !array.isArray()) {
            return;
        }
        int index = 1;
        for (JsonNode item : array) {
            lines.add(row("AI参考建议", label + index, item.asText(""), "", "", ""));
            index++;
        }
    }

    private static String row(String layer, String name, String value, String unit, String rule, String note) {
        return escape(layer) + "," + escape(name) + "," + escape(value) + "," + escape(unit) + ","
                + escape(rule) + "," + escape(note);
    }

    private static String escape(String value) {
        String text = value == null ? "" : value;
        if (text.contains(",") || text.contains("\"") || text.contains("\n") || text.contains("\r")) {
            return "\"" + text.replace("\"", "\"\"") + "\"";
        }
        return text;
    }

    private static String str(Object value) {
        return value == null ? "" : String.valueOf(value);
    }

    private static String dictionaryNote(Map<String, Object> m) {
        List<String> parts = new ArrayList<>();
        if (m.get("category") != null) parts.add("分类：" + m.get("category"));
        parts.add("计分口径：" + precisionLabel(m) + " / " + directionLabel(str(m.get("direction"))));
        parts.add("适用人群：" + sexLabel(str(m.get("sexScope"))) + " / " + stageLabel(str(m.get("stageScope"))));
        if (m.get("standardSource") != null) parts.add("标准来源：" + m.get("standardSource"));
        if (m.get("description") != null) parts.add("说明：" + m.get("description"));
        return "；数据字典依据：" + String.join("；", parts);
    }

    private static String precisionLabel(Map<String, Object> m) {
        String type = str(m.get("valueType"));
        if ("INTEGER".equals(type)) return "整数" + (Boolean.TRUE.equals(m.get("allowNonPositive")) ? "（可录 0/负值）" : "");
        if ("DERIVED".equals(type)) return "派生指标（保留 " + str(m.get("decimalPlaces")) + " 位小数）";
        return "小数 " + (m.get("decimalPlaces") == null ? "1" : str(m.get("decimalPlaces"))) + " 位"
                + (Boolean.TRUE.equals(m.get("allowNonPositive")) ? "（可录 0/负值）" : "");
    }

    private static String directionLabel(String direction) {
        return switch (direction) {
            case "HIGHER_BETTER" -> "越高越好";
            case "LOWER_BETTER" -> "越低越好";
            case "TARGET_RANGE" -> "区间达标";
            case "NEUTRAL" -> "不比较高下";
            default -> "口径未配置";
        };
    }

    private static String sexLabel(String scope) {
        return switch (scope) {
            case "MALE" -> "仅男生";
            case "FEMALE" -> "仅女生";
            case "ALL" -> "不限性别";
            default -> "性别未配置";
        };
    }

    private static String stageLabel(String scope) {
        if (scope == null || scope.isBlank()) return "全学段";
        List<String> labels = new ArrayList<>();
        for (String code : scope.split(",")) {
            String trimmed = code.trim();
            if ("ALL".equals(trimmed)) return "全学段";
            if (trimmed.isEmpty()) continue;
            labels.add(switch (trimmed) {
                case "PRIMARY" -> "小学";
                case "JUNIOR" -> "初中";
                case "SENIOR" -> "高中";
                case "UNIVERSITY" -> "大学";
                default -> trimmed;
            });
        }
        return labels.isEmpty() ? "全学段" : String.join("、", labels);
    }
}