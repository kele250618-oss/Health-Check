package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.domain.Batch;
import com.healthcheck.domain.Item;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.dto.ExportResultRow;
import com.healthcheck.dto.ExportTestRow;
import com.healthcheck.dto.NationalExportResponse;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.mapper.NationalExportMapper;
import com.healthcheck.mapper.RuleSetMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 国标上报样例 CSV 导出（EXAM-05 样例部分）。
 * 边界（与文档口径一致）：官方上报模板/接口未确认前，本导出仅为「样例格式 + 数据校验」，
 * 不代表正式国家/省级上报口径，不做官方平台对接。
 */
@Service
@RequiredArgsConstructor
public class NationalExportService {

    private final NationalExportMapper nationalExportMapper;
    private final BatchMapper batchMapper;
    private final RuleSetMapper ruleSetMapper;
    private final ItemMapper itemMapper;
    private final AccessService accessService;
    private final AuditService auditService;

    public NationalExportResponse export(Long batchId) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        Batch batch = batchMapper.findById(batchId);
        if (batch == null) {
            throw ApiException.notFound("BATCH_NOT_FOUND", "批次不存在");
        }
        RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
        List<Item> items = itemMapper.findAll().stream()
                .sorted(Comparator.comparing(Item::getCode))
                .toList();

        List<ExportTestRow> tests = nationalExportMapper.findPublishedByBatch(batchId);
        Map<Long, Map<String, String>> resultsByTest = new LinkedHashMap<>();
        for (ExportResultRow row : nationalExportMapper.findResultsByBatch(batchId)) {
            resultsByTest.computeIfAbsent(row.testId(), k -> new LinkedHashMap<>())
                    .put(row.itemCode(), formatValue(row.value(), row.unit()));
        }

        List<String> warnings = buildWarnings(batch, ruleSet, tests);

        StringBuilder csv = new StringBuilder();
        csv.append('\uFEFF');
        List<String> header = new ArrayList<>(List.of("学号", "姓名", "性别", "年级", "学生分组", "类别", "修订", "总分", "等级"));
        for (Item item : items) {
            header.add(item.getName() + "(" + item.getCode() + ")");
        }
        header.add("规则版本");
        header.add("生成时间");
        appendRow(csv, header);
        DateTimeFormatter stamp = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
        String generated = LocalDateTime.now().format(stamp);
        String ruleLabel = ruleSet == null ? String.valueOf(batch.getRuleSetId())
                : ruleSet.getCode() + " v" + ruleSet.getVersion();
        for (ExportTestRow test : tests) {
            List<String> cells = new ArrayList<>(List.of(
                    test.login(),
                    test.studentName(),
                    sexLabel(test.sex()),
                    gradeLabel(test.studentGrade()),
                    test.groupCode(),
                    "MAKEUP".equals(test.attemptType()) ? "补测" : "常规",
                    String.valueOf(test.revision()),
                    test.total() == null ? "" : test.total().toPlainString(),
                    test.grade() == null || test.grade().isBlank() ? "" : test.grade()));
            Map<String, String> byItem = resultsByTest.getOrDefault(test.testId(), Map.of());
            for (Item item : items) {
                cells.add(byItem.containsKey(item.getCode()) ? byItem.get(item.getCode()) : "缺测");
            }
            cells.add(ruleLabel);
            cells.add(generated);
            appendRow(csv, cells);
        }

        String fileName = "national-export-batch-" + batchId + "-"
                + LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmm")) + ".csv";
        String scopeNote = "样例格式：官方上报表模板未确认前仅供校内核对，不作为正式上报文件；"
                + "数据范围为该批次「已发布且为当前版」的成绩记录。";
        auditService.log(actor.getId(), "NATIONAL_EXPORT", "BATCH", batchId,
                "导出国标上报样例 CSV：批次=" + batch.getName() + "，行数=" + tests.size() + "，规则=" + ruleLabel);
        return new NationalExportResponse(fileName, csv.toString(), warnings, tests.size(),
                ruleSet == null ? null : ruleSet.getCode(), ruleSet == null ? null : ruleSet.getVersion(),
                generated, scopeNote);
    }

    private List<String> buildWarnings(Batch batch, RuleSet ruleSet, List<ExportTestRow> tests) {
        List<String> warnings = new ArrayList<>();
        if (ruleSet != null && Boolean.TRUE.equals(ruleSet.getIsDemo())) {
            warnings.add("该批次绑定演示规则 " + ruleSet.getCode() + " v" + ruleSet.getVersion()
                    + "，导出内容仅作样例，不是正式国标评分口径。");
        }
        long missingProfile = tests.stream()
                .filter(t -> t.sex() == null || t.sex().isBlank() || t.studentGrade() == null || t.studentGrade().isBlank())
                .count();
        if (missingProfile > 0) {
            warnings.add(missingProfile + " 名学生性别或年级未设置，国标正式分组前需在「账号管理」补充。");
        }
        long notPublished = nationalExportMapper.countNotCurrentPublished(batch.getId());
        if (notPublished > 0) {
            warnings.add(notPublished + " 条非当前发布记录（草稿/已评分/历史修订）未纳入导出。");
        }
        long exemptions = nationalExportMapper.countApprovedExemptions(batch.getId());
        if (exemptions > 0) {
            warnings.add(exemptions + " 名学生为已批准免测，无成绩行。");
        }
        if (tests.isEmpty()) {
            warnings.add("该批次暂无已发布成绩，导出仅含表头。");
        }
        return warnings;
    }

    private String formatValue(BigDecimal value, String unit) {
        if (value == null) {
            return "缺测";
        }
        String plain = value.stripTrailingZeros().toPlainString();
        return unit == null || unit.isBlank() ? plain : plain + unit;
    }

    private String sexLabel(String sex) {
        if (sex == null || sex.isBlank()) {
            return "";
        }
        return switch (sex) {
            case "MALE" -> "男";
            case "FEMALE" -> "女";
            default -> sex;
        };
    }

    private String gradeLabel(String grade) {
        if (grade == null || grade.isBlank()) {
            return "";
        }
        return switch (grade) {
            case "UG1" -> "大一";
            case "UG2" -> "大二";
            case "UG3" -> "大三";
            case "UG4" -> "大四";
            default -> grade;
        };
    }

    private void appendRow(StringBuilder csv, List<String> cells) {
        List<String> escaped = cells.stream().map(this::escape).toList();
        csv.append(String.join(",", escaped)).append("\r\n");
    }

    private String escape(String cell) {
        if (cell == null) {
            return "";
        }
        if (cell.contains(",") || cell.contains("\"") || cell.contains("\n") || cell.contains("\r")) {
            return '"' + cell.replace("\"", "\"\"") + '"';
        }
        return cell;
    }
}
