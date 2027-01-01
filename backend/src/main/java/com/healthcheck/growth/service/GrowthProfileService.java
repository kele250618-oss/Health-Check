package com.healthcheck.growth.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.*;
import com.healthcheck.dto.ComparisonResponse;
import com.healthcheck.dto.MyTestSummary;
import com.healthcheck.dto.ResultView;
import com.healthcheck.growth.domain.DimensionMapping;
import com.healthcheck.growth.dto.ProfileDtos;
import com.healthcheck.growth.mapper.DimensionMappingMapper;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.mapper.ResultMapper;
import com.healthcheck.mapper.RuleMapper;
import com.healthcheck.mapper.RuleSetMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.ScoringEngine;
import com.healthcheck.service.TestQueryService;
import com.healthcheck.service.scoring.Measurement;
import com.healthcheck.service.scoring.ScoringException;
import com.healthcheck.service.scoring.ScoringOutcome;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * P1 多维体质画像与目标模拟。
 * 画像即时计算，不落库；模拟通过只读适配器调用同一评分引擎，仅替换白名单内一个原始值，不写回任何成绩。
 */
@Service
@RequiredArgsConstructor
public class GrowthProfileService {

    private static final List<String> DIMENSION_ORDER = List.of("SPEED", "EXPLOSIVE", "ENDURANCE", "FLEXIBILITY", "STRENGTH");

    private final GrowthAccessService accessService;
    private final GrowthProfileSupport support;

    public ProfileDtos.ProfileResponse buildProfile(SecurityUser student, Long testId) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_PROFILE);
        return support.buildProfile(student.getId(), testId);
    }

    public ProfileDtos.SimulationResponse simulate(SecurityUser student, ProfileDtos.SimulationRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_PROFILE);
        return support.simulate(student.getId(), request);
    }

    public List<String> dimensionCodes() {
        return DIMENSION_ORDER;
    }

    /**
     * 内部支撑组件：把画像/模拟拆成可被周报复用的逻辑，避免循环依赖。
     */
    @Service
    @RequiredArgsConstructor
    public static class GrowthProfileSupport {

        private final GrowthAccessService accessService;
        private final AppProperties appProperties;
        private final DimensionMappingMapper dimensionMappingMapper;
        private final TestMapper testMapper;
        private final BatchMapper batchMapper;
        private final RuleSetMapper ruleSetMapper;
        private final RuleMapper ruleMapper;
        private final ResultMapper resultMapper;
        private final ScoringEngine scoringEngine;
        private final TestQueryService testQueryService;
        private final ItemMapper itemMapper;

        // ------------------------------------------------------------------ 画像

        public ProfileDtos.ProfileResponse buildProfile(Long studentId, Long testId) {
            Long resolvedId = testId;
            if (resolvedId == null) {
                MyTestSummary latest = accessService.latestPublishedSummary(studentId);
                if (latest == null) {
                    throw ApiException.notFound("NO_PUBLISHED_TEST", "尚无已发布体测成绩，无法生成体质画像");
                }
                resolvedId = latest.getId();
            }
            TestRecord test = accessService.requireOwnPublished(studentId, resolvedId);
            Batch batch = batchMapper.findById(test.getBatchId());
            RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
            List<ResultView> views = resultMapper.findViewsByTestId(test.getId());

            String groupCode = test.getGroupCode();
            List<DimensionMapping> mappings = effectiveMappings(groupCode);
            Map<String, ResultView> viewByItem = new LinkedHashMap<>();
            views.forEach(v -> viewByItem.put(v.getItemCode(), v));

            List<ProfileDtos.DimensionView> dimensions = new ArrayList<>();
            List<ProfileDtos.DimensionView> bodyDimensions = new ArrayList<>();
            List<ProfileDtos.EvidenceView> allEvidence = new ArrayList<>();
            Set<String> builtDimensionCodes = new HashSet<>();
            for (DimensionMapping mapping : mappings) {
                String dimensionCode = mapping.getDimensionCode();
                // 同一维度可能配置多个映射项目（如国标男子耐力 = 1000 米跑 + 肺活量），
                // 维度只构建一次，避免优势/关注项里出现重复证据。
                if ("BODY".equals(dimensionCode) || !builtDimensionCodes.add(dimensionCode)) {
                    continue;
                }
                ProfileDtos.DimensionView dim = buildDimension(dimensionCode, mappings, viewByItem);
                dimensions.add(dim);
                allEvidence.addAll(dim.evidences());
            }
            ProfileDtos.DimensionView body = buildDimension("BODY", mappings, viewByItem);
            if (body.configuredItems() != null && body.configuredItems() > 0) {
                bodyDimensions.add(body);
            }

            // 排序：维度按固定顺序，缺失的维度补一条“未配置”
            List<ProfileDtos.DimensionView> ordered = new ArrayList<>();
            for (String code : DIMENSION_ORDER) {
                ProfileDtos.DimensionView found = dimensions.stream()
                        .filter(d -> d.code().equals(code)).findFirst().orElse(null);
                if (found == null) {
                    ordered.add(new ProfileDtos.DimensionView(code, GrowthLabels.label(GrowthLabels.DIMENSION_LABELS, code),
                            GrowthLabels.label(GrowthLabels.DIMENSION_NOTES, code), null, null, 0, "UNCONFIGURED", "未配置",
                            "该维度尚未配置映射项目，分母未知。", List.of()));
                } else {
                    ordered.add(found);
                }
            }

            List<ProfileDtos.EvidenceView> strength = new ArrayList<>();
            List<ProfileDtos.EvidenceView> focus = new ArrayList<>();
            boolean focusTie = false;
            String focusNote = "";
            List<ProfileDtos.EvidenceView> scored = allEvidence.stream()
                    .filter(e -> e.points() != null).toList();
            if (!scored.isEmpty()) {
                BigDecimal max = scored.stream().map(ProfileDtos.EvidenceView::points).max(BigDecimal::compareTo).orElseThrow();
                BigDecimal min = scored.stream().map(ProfileDtos.EvidenceView::points).min(BigDecimal::compareTo).orElseThrow();
                strength.addAll(scored.stream().filter(e -> e.points().compareTo(max) == 0).toList());
                focus.addAll(scored.stream().filter(e -> e.points().compareTo(min) == 0).toList());
                if (scored.size() == 1) {
                    focusNote = "本次仅有 1 个已测评分项目，暂不做相对强弱比较。";
                } else if (focus.size() > 1) {
                    focusTie = true;
                    focusNote = "存在并列最低分项目，请自行选择其中一个关注项目；模拟与训练计划将以你的选择为准。";
                }
            } else {
                focusNote = "本次成绩没有已评分项目，无法给出优势与关注项。";
            }

            // 与上一份可比已发布成绩比较
            List<ProfileDtos.ChangeView> changes = new ArrayList<>();
            boolean comparable = false;
            String baselineNote = "暂无可比的历史已发布成绩（需分组、项目定义与评分规则版本一致），不显示变化。";
            for (MyTestSummary summary : accessService.publishedSummaries(studentId)) {
                if (summary.getId().equals(test.getId())) {
                    continue;
                }
                ComparisonResponse cmp = testQueryService.compare(summary.getId(), test.getId());
                if (!cmp.comparable()) {
                    continue;
                }
                comparable = true;
                baselineNote = "与上一份可比成绩（" + summary.getBatchName() + "）对比；原始值与得分变化如下。";
                for (ComparisonResponse.ComparisonItem item : cmp.items()) {
                    DimensionMapping mapping = mappings.stream()
                            .filter(m -> m.getItemCode().equals(item.itemCode())).findFirst().orElse(null);
                    String direction = mapping == null ? "RANGE" : mapping.getDirection();
                    changes.add(toChange(item, direction, summary.getBatchName(),
                            batch == null ? "本次成绩" : batch.getName()));
                }
                break;
            }

            String definitionVersion = appProperties.getGrowth().getDimensionVersion();
            List<String> notices = new ArrayList<>();
            notices.add("画像仅依据本人当前已发布成绩中的原始值、命中区间、得分与权重即时计算，不写入成绩或报告。");
            notices.add("缺少测量依据的维度显示「未测」，未配置映射的维度显示「未配置」，不会编造数据。");
            return new ProfileDtos.ProfileResponse(test.getId(), batch == null ? null : batch.getName(),
                    batch == null ? null : batch.getTerm(), test.getRevision(), groupCode,
                    ruleSet == null ? null : ruleSet.getCode(), ruleSet == null ? null : ruleSet.getVersion(),
                    ruleSet != null && Boolean.TRUE.equals(ruleSet.getIsDemo()), test.getTotal(),
                    definitionVersion, "维度映射定义版本 " + definitionVersion + "；方向 LOWER 表示数值越小越好，HIGHER 表示越大越好。",
                    ordered, bodyDimensions, strength, focus, focusTie, focusNote, comparable, baselineNote, changes, notices);
        }

        private List<DimensionMapping> effectiveMappings(String groupCode) {
            List<DimensionMapping> all = dimensionMappingMapper.findEnabledForGroup(groupCode);
            // 国标分组（如 UG1_M / UG1_F）在某个维度配置了专属映射时，以专属映射为准，
            // 不再叠加该维度的 '*' 演示兜底映射，避免把异性项目计入 configuredItems。
            Set<String> groupSpecificDimensions = new HashSet<>();
            for (DimensionMapping mapping : all) {
                if (groupCode != null && groupCode.equals(mapping.getApplicableGroup())) {
                    groupSpecificDimensions.add(mapping.getDimensionCode());
                }
            }
            Map<String, DimensionMapping> dedupe = new LinkedHashMap<>();
            for (DimensionMapping mapping : all) {
                boolean wildcard = "*".equals(mapping.getApplicableGroup());
                if (wildcard && groupSpecificDimensions.contains(mapping.getDimensionCode())) {
                    continue;
                }
                String key = mapping.getDimensionCode() + "|" + mapping.getItemCode();
                DimensionMapping existing = dedupe.get(key);
                if (existing == null || (wildcard && !"*".equals(existing.getApplicableGroup()))) {
                    dedupe.put(key, mapping);
                }
            }
            return new ArrayList<>(dedupe.values());
        }

        private ProfileDtos.DimensionView buildDimension(String dimensionCode, List<DimensionMapping> mappings,
                                                         Map<String, ResultView> viewByItem) {
            List<DimensionMapping> dimMappings = mappings.stream()
                    .filter(m -> m.getDimensionCode().equals(dimensionCode))
                    .sorted(Comparator.comparing(DimensionMapping::getItemCode)).toList();
            Integer configured = dimMappings.isEmpty() ? null : dimMappings.size();
            List<ProfileDtos.EvidenceView> evidences = new ArrayList<>();
            for (DimensionMapping mapping : dimMappings) {
                ResultView view = viewByItem.get(mapping.getItemCode());
                if (view == null) {
                    continue;
                }
                evidences.add(new ProfileDtos.EvidenceView(mapping.getItemCode(), view.getItemName(), view.getUnit(),
                        mapping.getDirection(), view.getValue(), view.getPoints(), view.getWeight(), view.getContribution(),
                        view.getRuleId(), view.getRangeLower(), view.getRangeUpper(), false));
            }
            int measured = evidences.size();
            String status;
            String statusLabel;
            String note;
            if (configured == null) {
                status = "UNCONFIGURED";
                statusLabel = "未配置";
                note = "该维度尚未配置映射项目，分母未知。";
            } else if (measured == 0) {
                status = "UNTESTED";
                statusLabel = "未测";
                note = "本维度配置了 " + configured + " 个项目，本次均未测量，不参与优势/短板判断。";
            } else if (measured < configured) {
                status = "PARTIAL";
                statusLabel = "已测部分";
                note = "已测 " + measured + "/" + configured + " 项，仅对已测项目给出证据。";
            } else {
                status = "MEASURED";
                statusLabel = "已测";
                note = "配置的 " + configured + " 个项目均有测量依据。";
            }
            if ("BODY".equals(dimensionCode) && !"MEASURED".equals(status)) {
                note = note + " 身体形态单列展示，不参与优势/短板排名。";
            }
            List<String> directions = dimMappings.stream().map(DimensionMapping::getDirection).distinct().toList();
            String directionNote = dimMappings.isEmpty() ? null
                    : GrowthLabels.label(GrowthLabels.DIRECTION_LABELS, directions.size() == 1 ? directions.get(0) : "MIXED");
            return new ProfileDtos.DimensionView(dimensionCode, GrowthLabels.label(GrowthLabels.DIMENSION_LABELS, dimensionCode),
                    GrowthLabels.label(GrowthLabels.DIMENSION_NOTES, dimensionCode), directionNote, configured, measured,
                    status, statusLabel, note, evidences);
        }

        private ProfileDtos.ChangeView toChange(ComparisonResponse.ComparisonItem item, String direction,
                                                String baseBatchName, String otherBatchName) {
            BigDecimal rawDelta = item.baseValue() != null && item.otherValue() != null
                    ? item.otherValue().subtract(item.baseValue()) : null;
            String rawChangeText = "未测量完整，无法比较";
            if (rawDelta != null) {
                int cmp = rawDelta.compareTo(BigDecimal.ZERO);
                if ("LOWER".equals(direction)) {
                    BigDecimal abs = rawDelta.abs();
                    String val = abs.setScale(2, RoundingMode.HALF_UP).toPlainString();
                    rawChangeText = cmp == 0 ? "持平" : (cmp < 0 ? "快 " + val + " 秒" : "慢 " + val + " 秒");
                } else if ("HIGHER".equals(direction)) {
                    String unit = "cm".equals(item.unit()) ? "cm" : (item.unit() == null ? "" : " " + item.unit());
                    String val = trim(rawDelta.abs());
                    rawChangeText = cmp == 0 ? "持平" : (cmp > 0 ? "增加 " + val + " " + unit : "减少 " + val + " " + unit);
                } else {
                    rawChangeText = "变化 " + signed(trim(rawDelta)) + (item.unit() == null ? "" : " " + item.unit());
                }
            }
            String pointsChangeText = "—";
            if (item.pointsDelta() != null) {
                int cmp = item.pointsDelta().compareTo(BigDecimal.ZERO);
                int rawCmp = rawDelta == null ? 0 : rawDelta.compareTo(BigDecimal.ZERO);
                if (cmp == 0) {
                    boolean rawImproved = ("LOWER".equals(direction) && rawCmp < 0) || ("HIGHER".equals(direction) && rawCmp > 0);
                    pointsChangeText = rawImproved ? "同档，得分不变（原始表现有进步）" : "得分不变";
                } else {
                    pointsChangeText = "得分 " + signed(item.pointsDelta().setScale(1, RoundingMode.HALF_UP).toPlainString());
                }
            }
            return new ProfileDtos.ChangeView(item.itemCode(), item.itemName(), item.unit(), direction,
                    item.baseValue(), item.otherValue(), rawDelta, rawChangeText, item.basePoints(), item.otherPoints(),
                    item.pointsDelta(), pointsChangeText, baseBatchName, otherBatchName);
        }

        // ------------------------------------------------------------------ 模拟

        public ProfileDtos.SimulationResponse simulate(Long studentId, ProfileDtos.SimulationRequest request) {
            if (request == null || request.itemCode() == null || request.itemCode().isBlank()) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "请选择要模拟的项目",
                        List.of(new FieldErrorItem("itemCode", "项目编码不能为空")));
            }
            if (request.value() == null) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "请填写模拟目标值",
                        List.of(new FieldErrorItem("value", "目标值不能为空")));
            }
            Long testId = request.testId();
            if (testId == null) {
                MyTestSummary latest = accessService.latestPublishedSummary(studentId);
                if (latest == null) {
                    throw ApiException.notFound("NO_PUBLISHED_TEST", "尚无已发布体测成绩，无法模拟");
                }
                testId = latest.getId();
            }
            TestRecord test = accessService.requireOwnPublished(studentId, testId);
            Batch batch = batchMapper.findById(test.getBatchId());
            RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
            if (ruleSet == null) {
                throw ApiException.unprocessable("RULE_SET_MISSING", "体测记录缺少评分规则，无法模拟");
            }
            String itemCode = request.itemCode().trim();
            List<DimensionMapping> mappings = effectiveMappings(test.getGroupCode());
            DimensionMapping mapping = mappings.stream().filter(m -> m.getItemCode().equals(itemCode)).findFirst().orElse(null);
            if (mapping == null) {
                throw ApiException.unprocessable("SIMULATION_NOT_ALLOWED",
                        "项目 " + itemCode + " 未配置维度映射或适用方向，不能进行目标模拟");
            }
            if ("RANGE".equals(mapping.getDirection())) {
                throw ApiException.unprocessable("SIMULATION_DIRECTION_UNSUPPORTED",
                        "项目 " + itemCode + " 为区间型指标（RANGE），系统不推断“越低越好”，已关闭目标模拟");
            }
            List<FieldErrorItem> errors = new ArrayList<>();
            BigDecimal target = request.value();
            Set<String> allowNonPositive = new HashSet<>();
            List<Item> scoreItems = itemMapper.findAll();
            for (Item item : scoreItems) {
                if (Boolean.TRUE.equals(item.getAllowNonPositive())) {
                    allowNonPositive.add(item.getCode());
                }
            }
            if (target.compareTo(BigDecimal.ZERO) <= 0 && !allowNonPositive.contains(itemCode)) {
                errors.add(new FieldErrorItem("value", "模拟值必须大于零"));
            }
            if (target.stripTrailingZeros().scale() > 2) {
                errors.add(new FieldErrorItem("value", "模拟值最多保留两位小数"));
            }
            if (!errors.isEmpty()) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "模拟值不符合录入精度要求", errors);
            }
            List<ResultRecord> rawResults = resultMapper.findRawByTestId(test.getId());
            TestQueryService.ParsedFormalConfig parsed = testQueryService.parseFormal(ruleSet);
            Map<String, ResultRecord> rawByItem = new LinkedHashMap<>();
            for (ResultRecord r : rawResults) {
                rawByItem.put(r.getItemCode(), r);
            }
            ResultRecord targetResult = rawByItem.get(itemCode);
            if (targetResult == null || parsed.derivedCodes().contains(itemCode)) {
                throw ApiException.unprocessable("SIMULATION_NOT_ALLOWED",
                        parsed.derivedCodes().contains(itemCode)
                                ? "派生指标由系统计算，不能直接替换原始值进行模拟"
                                : "本次成绩未包含项目 " + itemCode + "，无法还原输入进行模拟");
            }
            List<Measurement> measurements = new ArrayList<>();
            for (ResultRecord r : rawResults) {
                if (parsed.derivedCodes().contains(r.getItemCode())) {
                    continue;
                }
                BigDecimal value = r.getItemCode().equals(itemCode) ? target : r.getValue();
                measurements.add(new Measurement(r.getItemCode(), value, r.getUnit()));
            }
            ScoringOutcome outcome;
            try {
                outcome = scoringEngine.score(ruleSet, test.getGroupCode(), ruleMapper.findByRuleSetId(ruleSet.getId()), measurements, allowNonPositive, scoreItems);
            } catch (ScoringException ex) {
                throw new ApiException(org.springframework.http.HttpStatus.UNPROCESSABLE_ENTITY, "SIMULATION_RULE_ERROR",
                        "模拟计算失败：" + ex.getMessage(), ex.getFieldErrors());
            }
            ScoringOutcome.ScoredItem afterItem = outcome.items().stream()
                    .filter(i -> i.itemCode().equals(itemCode)).findFirst()
                    .orElseThrow(() -> ApiException.unprocessable("SIMULATION_RULE_ERROR", "模拟结果缺少目标项目"));
            BigDecimal beforeTotal = test.getTotal();
            BigDecimal afterTotal = outcome.total();
            BigDecimal delta = beforeTotal == null ? null : afterTotal.subtract(beforeTotal);
            List<ResultView> views = resultMapper.findViewsByTestId(test.getId());
            ResultView beforeView = views.stream().filter(v -> v.getItemCode().equals(itemCode)).findFirst().orElse(null);
            List<String> notes = new ArrayList<>();
            notes.add("情景计算：仅替换该项目的原始值，并使用与正式评分相同的引擎重算全部结果；不写回成绩、报告或历史记录。");
            notes.add("情景结果只表示“评分规则下会得多少分”，不预测训练效果。");
            if ("LOWER".equals(mapping.getDirection())) {
                notes.add("计时类项目数值越小越好：按录入精度可达的最近百分位秒示例，欲跨过 8.00 秒档需填 7.99 秒。");
            }
            if (delta != null && delta.compareTo(BigDecimal.ZERO) == 0 && afterItem.points().compareTo(beforeView.getPoints()) == 0) {
                notes.add("目标值仍落在同一评分区间，得分与总分均未变化。");
            }
            return new ProfileDtos.SimulationResponse(test.getId(), itemCode, mapping.getItemName(), afterItem.unit(),
                    mapping.getDirection(), targetResult.getValue(), target, true, "最多两位小数且大于零",
                    beforeView == null ? null : beforeView.getPoints(), afterItem.points(), beforeTotal, afterTotal, delta,
                    ruleText(beforeView.getRangeLower(), beforeView.getRangeUpper(), beforeView.getUnit(), beforeView.getPoints()),
                    ruleText(afterItem.ruleId() == null ? null : rangeLower(ruleSet, afterItem.ruleId()),
                            afterItem.ruleId() == null ? null : rangeUpper(ruleSet, afterItem.ruleId()),
                            afterItem.unit(), afterItem.points()),
                    rangeText(beforeView.getRangeLower(), beforeView.getRangeUpper(), beforeView.getUnit()),
                    rangeText(rangeLower(ruleSet, afterItem.ruleId()), rangeUpper(ruleSet, afterItem.ruleId()), afterItem.unit()),
                    afterItem.weight(), beforeView.getContribution(), afterItem.contribution(),
                    false, "情景计算不写回任何数据，也不代表真实训练后的结果。", notes);
        }

        private BigDecimal rangeLower(RuleSet ruleSet, Long ruleId) {
            if (ruleId == null) return null;
            Rule rule = ruleMapper.findById(ruleId);
            return rule == null ? null : rule.getRangeLower();
        }

        private BigDecimal rangeUpper(RuleSet ruleSet, Long ruleId) {
            if (ruleId == null) return null;
            Rule rule = ruleMapper.findById(ruleId);
            return rule == null ? null : rule.getRangeUpper();
        }

        private String ruleText(BigDecimal lower, BigDecimal upper, String unit, BigDecimal points) {
            if (points == null) return "—";
            return rangeText(lower, upper, unit) + " → " + points.setScale(1, RoundingMode.HALF_UP).toPlainString() + " 分";
        }

        private String rangeText(BigDecimal lower, BigDecimal upper, String unit) {
            if (lower == null) return "无区间信息";
            String left = trim(lower);
            String right = upper == null ? "+∞" : trim(upper);
            return "[" + left + ", " + right + ")" + (unit == null ? "" : " " + unit);
        }

        private String trim(BigDecimal value) {
            if (value == null) return "—";
            BigDecimal stripped = value.stripTrailingZeros();
            if (stripped.scale() < 0) {
                stripped = stripped.setScale(0);
            }
            return stripped.toPlainString();
        }

        private String signed(String value) {
            return value.startsWith("-") ? value : "+" + value;
        }
    }
}