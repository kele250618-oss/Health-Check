package com.healthcheck.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.domain.*;
import com.healthcheck.dto.*;
import com.healthcheck.mapper.*;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

@Service
@RequiredArgsConstructor
public class TestQueryService {

    private final TestMapper testMapper;
    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final UserMapper userMapper;
    private final RuleSetMapper ruleSetMapper;
    private final RuleMapper ruleMapper;
    private final ItemMapper itemMapper;
    private final ResultMapper resultMapper;
    private final ExemptionMapper exemptionMapper;
    private final ReportService reportService;
    private final AccessService accessService;
    private final RuleLevelService ruleLevelService;
    private final ObjectMapper objectMapper;

    public TestDetailResponse getStaffDetail(Long testId) {
        TestRecord test = accessService.requireStaffTestAccess(testId);
        return buildStaffDetail(test);
    }

    public TestDetailResponse buildStaffDetail(TestRecord test) {
        Batch batch = batchMapper.findById(test.getBatchId());
        ClassEntity classEntity = classMapper.findById(batch.getClassId());
        RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
        User student = userMapper.findById(test.getStudentId());
        User creator = test.getCreatedBy() == null ? null : userMapper.findById(test.getCreatedBy());
        User reviewer = test.getReviewedBy() == null ? null : userMapper.findById(test.getReviewedBy());
        User publisher = test.getPublishedBy() == null ? null : userMapper.findById(test.getPublishedBy());
        List<ResultView> views = resultMapper.findViewsByTestId(test.getId());
        ParsedFormalConfig parsed = parseFormal(ruleSet);
        List<ScoreItemView> scoreItems = buildScoreItems(views, parsed);
        List<String> missing = missingItems(test, ruleSet, parsed, views);
        BreakdownView breakdown = buildBreakdown(test, ruleSet, parsed, views);
        List<TestRevisionSummary> revisions = testMapper.findByBatchAndStudent(test.getBatchId(), test.getStudentId())
                .stream().map(t -> new TestRevisionSummary(t.getId(), t.getRevision(), t.getStatus(), t.getAttemptType(),
                        t.getTotal(), t.getGrade(), t.getIsCurrent(), t.getBaseTestId(), t.getLockVersion(),
                        t.getCreatedAt(), t.getScoredAt(), t.getReviewedAt(), t.getPublishedAt(), t.getArchivedAt()))
                .toList();
        Exemption exemption = exemptionMapper.findByBatchAndStudent(test.getBatchId(), test.getStudentId());
        boolean editableStatus = "DRAFT".equals(test.getStatus()) || "SCORED".equals(test.getStatus());
        boolean canEdit = editableStatus && (!"CLOSED".equals(batch.getStatus())
                || "MAKEUP".equals(test.getAttemptType()) || test.getBaseTestId() != null);
        ReportResponse report = reportService.latestForStaff(test.getId());
        return new TestDetailResponse(test.getId(), batch.getId(), batch.getName(), batch.getStatus(), batch.getMode(),
                classEntity.getId(), classEntity.getName(), test.getStudentId(),
                student == null ? null : student.getLogin(), student == null ? null : student.getDisplayName(),
                test.getRevision(), test.getGroupCode(), ruleSet.getId(), ruleSet.getCode(), ruleSet.getName(),
                ruleSet.getVersion(), Boolean.TRUE.equals(ruleSet.getIsDemo()), ruleSet.getRoundingMode(),
                test.getStatus(), test.getAttemptType(), test.getTotal(), test.getBonusPoints(), test.getGrade(),
                test.getIsCurrent(), test.getBaseTestId(), test.getLockVersion(),
                creator == null ? null : creator.getDisplayName(), test.getCreatedAt(), test.getUpdatedAt(),
                test.getScoredAt(), test.getReviewedBy(), reviewer == null ? null : reviewer.getDisplayName(),
                test.getReviewedAt(), test.getReviewComment(), publisher == null ? null : publisher.getDisplayName(),
                test.getPublishedAt(), test.getArchivedAt(), scoreItems, missing, breakdown, revisions, report,
                exemption == null ? null : exemption.getStatus(), canEdit);
    }

    public StudentTestDetailResponse getStudentDetail(Long testId) {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        TestRecord test = testMapper.findById(testId);
        if (test == null) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        if (!test.getStudentId().equals(user.getId())) {
            throw ApiException.forbidden("FORBIDDEN", "无权查看他人成绩");
        }
        if (!(Boolean.TRUE.equals(test.getIsCurrent()) && "PUBLISHED".equals(test.getStatus()))) {
            throw ApiException.forbidden("NOT_PUBLISHED", "该成绩尚未发布或已被新版本替代");
        }
        Batch batch = batchMapper.findById(test.getBatchId());
        ClassEntity classEntity = classMapper.findById(batch.getClassId());
        RuleSet ruleSet = ruleSetMapper.findById(test.getRuleSetId());
        List<ResultView> views = resultMapper.findViewsByTestId(test.getId());
        ParsedFormalConfig parsed = parseFormal(ruleSet);
        return new StudentTestDetailResponse(test.getId(), batch.getId(), batch.getName(), batch.getTerm(),
                batch.getMode(), classEntity.getId(), classEntity.getName(), test.getRevision(), test.getAttemptType(),
                ruleSet.getId(), ruleSet.getCode(), ruleSet.getName(), ruleSet.getVersion(),
                Boolean.TRUE.equals(ruleSet.getIsDemo()), ruleSet.getRoundingMode(), test.getTotal(),
                test.getBonusPoints(), test.getGrade(), test.getPublishedAt(), buildScoreItems(views, parsed),
                buildBreakdown(test, ruleSet, parsed, views), reportService.latestFinishedForStudent(test.getId()),
                ruleLevelService.describe(ruleSet));
    }

    public ComparisonResponse compare(Long baseTestId, Long otherTestId) {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        TestRecord base = requireOwnPublished(user, baseTestId);
        TestRecord other = requireOwnPublished(user, otherTestId);
        RuleSet baseRule = ruleSetMapper.findById(base.getRuleSetId());
        RuleSet otherRule = ruleSetMapper.findById(other.getRuleSetId());
        List<ResultView> baseViews = resultMapper.findViewsByTestId(base.getId());
        List<ResultView> otherViews = resultMapper.findViewsByTestId(other.getId());

        List<String> reasons = comparabilityReasons(base, other, baseRule, otherRule, baseViews, otherViews);
        Map<String, ResultView> baseMap = new LinkedHashMap<>();
        baseViews.forEach(v -> baseMap.put(v.getItemCode(), v));
        Map<String, ResultView> otherMap = new LinkedHashMap<>();
        otherViews.forEach(v -> otherMap.put(v.getItemCode(), v));
        boolean comparable = reasons.isEmpty();
        Set<String> allCodes = new LinkedHashSet<>();
        allCodes.addAll(baseMap.keySet());
        allCodes.addAll(otherMap.keySet());
        List<ComparisonResponse.ComparisonItem> items = new ArrayList<>();
        for (String code : allCodes) {
            ResultView a = baseMap.get(code);
            ResultView b = otherMap.get(code);
            ResultView any = a != null ? a : b;
            BigDecimal aPoints = a == null ? null : a.getPoints();
            BigDecimal bPoints = b == null ? null : b.getPoints();
            BigDecimal delta = aPoints != null && bPoints != null ? bPoints.subtract(aPoints) : null;
            items.add(new ComparisonResponse.ComparisonItem(code, any.getItemName(), any.getUnit(),
                    a == null ? null : a.getValue(), b == null ? null : b.getValue(),
                    aPoints, bPoints, a == null ? null : a.getContribution(),
                    b == null ? null : b.getContribution(), delta));
        }
        BigDecimal totalDelta = other.getTotal() != null && base.getTotal() != null
                ? other.getTotal().subtract(base.getTotal()) : null;
        List<String> notes = new ArrayList<>();
        if (comparable) {
            notes.add("两次测试的项目定义、分组与评分规则版本一致，可进行趋势对比。");
        } else {
            notes.addAll(reasons);
            notes.add("不可比的历史记录只并列展示原始值与得分，不绘制跨版本趋势。");
        }
        return new ComparisonResponse(comparable, comparable ? null : String.join("；", reasons),
                base.getId(), other.getId(), base.getTotal(), other.getTotal(), totalDelta, items, notes);
    }

    /**
     * 历史趋势：仅纳入与基准成绩“分组、评分规则版本、项目集合与单位定义”一致的已发布记录。
     */
    public TrendResponse myTrend(Long baseTestId) {
        SecurityUser user = accessService.requireUser();
        if (!"STUDENT".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "该接口仅面向学生本人");
        }
        TestRecord base = requireOwnPublished(user, baseTestId);
        RuleSet baseRule = ruleSetMapper.findById(base.getRuleSetId());
        List<ResultView> baseViews = resultMapper.findViewsByTestId(base.getId());
        List<MyTestSummary> summaries = testMapper.findCurrentPublishedByStudent(user.getId());
        List<TrendResponse.TrendPoint> points = new ArrayList<>();
        List<TrendResponse.ExcludedTest> excluded = new ArrayList<>();
        for (MyTestSummary summary : summaries) {
            TestRecord test = testMapper.findById(summary.getId());
            if (test == null) {
                continue;
            }
            List<String> reasons;
            if (test.getId().equals(base.getId())) {
                reasons = List.of();
            } else {
                RuleSet rule = ruleSetMapper.findById(test.getRuleSetId());
                List<ResultView> views = resultMapper.findViewsByTestId(test.getId());
                reasons = comparabilityReasons(base, test, baseRule, rule, baseViews, views);
            }
            if (reasons.isEmpty()) {
                points.add(new TrendResponse.TrendPoint(test.getId(), summary.getBatchId(), summary.getBatchName(),
                        summary.getPublishedAt(), summary.getTotal(), summary.getGrade(), summary.getAttemptType()));
            } else {
                excluded.add(new TrendResponse.ExcludedTest(test.getId(), summary.getBatchName(),
                        String.join("；", reasons)));
            }
        }
        points.sort(Comparator.comparing(TrendResponse.TrendPoint::publishedAt,
                Comparator.nullsLast(Comparator.naturalOrder())));
        return new TrendResponse(base.getId(), baseRule.getCode(), baseRule.getVersion(),
                points.size(), excluded.size(), points, excluded, ruleLevelService.describe(baseRule));
    }

    private List<String> comparabilityReasons(TestRecord base, TestRecord other, RuleSet baseRule, RuleSet otherRule,
                                              List<ResultView> baseViews, List<ResultView> otherViews) {
        List<String> reasons = new ArrayList<>();
        if (!Objects.equals(base.getGroupCode(), other.getGroupCode())) {
            reasons.add("两次测试的分组不同（" + base.getGroupCode() + " 与 " + other.getGroupCode() + "），评分标准不同");
        }
        if (!Objects.equals(base.getRuleSetId(), other.getRuleSetId())) {
            reasons.add("评分规则版本不同（" + baseRule.getCode() + " v" + baseRule.getVersion() + " 与 "
                    + otherRule.getCode() + " v" + otherRule.getVersion() + "），仅并列展示");
        }
        Map<String, ResultView> baseMap = new LinkedHashMap<>();
        baseViews.forEach(v -> baseMap.put(v.getItemCode(), v));
        Map<String, ResultView> otherMap = new LinkedHashMap<>();
        otherViews.forEach(v -> otherMap.put(v.getItemCode(), v));
        if (!baseMap.keySet().equals(otherMap.keySet())) {
            reasons.add("两次测试的项目定义不一致（项目集合不同），仅并列展示");
        } else {
            for (String code : baseMap.keySet()) {
                ResultView a = baseMap.get(code);
                ResultView b = otherMap.get(code);
                if (!Objects.equals(a.getUnit(), b.getUnit())) {
                    reasons.add("项目 " + a.getItemName() + " 的计量单位定义不同（" + a.getUnit() + " 与 " + b.getUnit() + "）");
                    break;
                }
            }
        }
        return reasons;
    }

    private TestRecord requireOwnPublished(SecurityUser user, Long testId) {
        TestRecord test = testMapper.findById(testId);
        if (test == null) {
            throw ApiException.notFound("TEST_NOT_FOUND", "体测记录不存在");
        }
        if (!test.getStudentId().equals(user.getId())) {
            throw ApiException.forbidden("FORBIDDEN", "无权访问他人成绩");
        }
        if (!(Boolean.TRUE.equals(test.getIsCurrent()) && "PUBLISHED".equals(test.getStatus()))) {
            throw ApiException.forbidden("NOT_PUBLISHED", "仅可比较当前已发布成绩");
        }
        return test;
    }

    public List<String> missingItems(TestRecord test, RuleSet ruleSet, ParsedFormalConfig parsed, List<ResultView> views) {
        Set<String> present = new HashSet<>();
        views.forEach(v -> present.add(v.getItemCode()));
        Set<String> required = requiredBaseCodes(test.getGroupCode(), ruleSet, parsed);
        return required.stream().filter(code -> !present.contains(code)).toList();
    }

    public Set<String> requiredBaseCodes(String groupCode, RuleSet ruleSet, ParsedFormalConfig parsed) {
        Set<String> codes = new LinkedHashSet<>();
        Set<String> derivedInGroup = new LinkedHashSet<>();
        for (Rule rule : ruleMapper.findByRuleSetId(ruleSet.getId())) {
            if (groupCode.equals(rule.getGroupCode())) {
                if (parsed.derivedCodes().contains(rule.getItemCode())) {
                    derivedInGroup.add(rule.getItemCode());
                } else {
                    codes.add(rule.getItemCode());
                }
            }
        }
        // 派生指标的组成项若不在评分区间中（如 BMI 的 weight、height），属于必须录入的辅助基础项
        for (String derivedCode : derivedInGroup) {
            for (Component component : parsed.derivedComponents().getOrDefault(derivedCode, List.of())) {
                if (!parsed.derivedCodes().contains(component.itemCode())) {
                    codes.add(component.itemCode());
                }
            }
        }
        return codes;
    }

    private List<ScoreItemView> buildScoreItems(List<ResultView> views, ParsedFormalConfig parsed) {
        Map<String, Item> dictionary = new HashMap<>();
        for (Item item : itemMapper.findAll()) {
            dictionary.put(item.getCode(), item);
        }
        List<ScoreItemView> result = new ArrayList<>();
        for (ResultView view : views) {
            boolean derived = parsed.derivedCodes().contains(view.getItemCode());
            List<ScoreItemView.DerivedComponentView> components = List.of();
            if (derived && parsed.derivedComponents().containsKey(view.getItemCode())) {
                components = parsed.derivedComponents().get(view.getItemCode()).stream()
                        .map(c -> new ScoreItemView.DerivedComponentView(c.itemCode(), c.factor())).toList();
            }
            Item item = dictionary.get(view.getItemCode());
            result.add(new ScoreItemView(view.getItemCode(), view.getItemName(), view.getValue(), view.getUnit(),
                    view.getRuleId(), view.getRangeLower(), view.getRangeUpper(), view.getPoints(),
                    view.getWeight(), view.getContribution(), derived, components,
                    item == null ? null : item.getCategory(),
                    item == null ? null : item.getValueType(),
                    item == null ? null : item.getDecimalPlaces(),
                    item == null ? null : item.getDirection(),
                    item == null ? null : item.getAllowNonPositive(),
                    item == null ? null : item.getSexScope(),
                    item == null ? null : item.getStageScope(),
                    item == null ? null : item.getStandardSource(),
                    item == null ? null : item.getDescription()));
        }
        return result;
    }

    private BreakdownView buildBreakdown(TestRecord test, RuleSet ruleSet, ParsedFormalConfig parsed, List<ResultView> views) {
        boolean scored = test.getTotal() != null;
        BigDecimal rawTotal = null;
        if (scored) {
            rawTotal = BigDecimal.ZERO;
            for (ResultView view : views) {
                if (view.getContribution() != null) {
                    rawTotal = rawTotal.add(view.getContribution());
                }
            }
            rawTotal = rawTotal.setScale(4, RoundingMode.HALF_UP);
        }
        BigDecimal bonus = test.getBonusPoints() == null ? BigDecimal.ZERO : test.getBonusPoints();
        BigDecimal capApplied = BigDecimal.ZERO;
        if (scored) {
            BigDecimal beforeCap = rawTotal.add(bonus);
            if (beforeCap.compareTo(test.getTotal()) > 0) {
                capApplied = beforeCap.subtract(test.getTotal()).max(BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
            }
        }
        return new BreakdownView(rawTotal, bonus.setScale(2, RoundingMode.HALF_UP), capApplied, test.getTotal(),
                test.getGrade(), ruleSet.getRoundingMode(), parsed.cap(), parsed.maxBonus());
    }

    public ParsedFormalConfig parseFormal(RuleSet ruleSet) {
        if (ruleSet == null || Boolean.TRUE.equals(ruleSet.getIsDemo())
                || ruleSet.getFormalConfig() == null || ruleSet.getFormalConfig().isBlank()) {
            return new ParsedFormalConfig(null, null, Set.of(), Map.of());
        }
        try {
            JsonNode node = objectMapper.readTree(ruleSet.getFormalConfig());
            BigDecimal cap = node.hasNonNull("cap") ? node.get("cap").decimalValue() : null;
            BigDecimal maxBonus = node.hasNonNull("maxBonus") ? node.get("maxBonus").decimalValue() : null;
            Set<String> derivedCodes = new LinkedHashSet<>();
            Map<String, List<Component>> components = new LinkedHashMap<>();
            JsonNode derived = node.path("derived");
            if (derived.isArray()) {
                for (JsonNode d : derived) {
                    String code = d.path("itemCode").asText(null);
                    if (code != null) {
                        derivedCodes.add(code);
                        List<Component> list = new ArrayList<>();
                        JsonNode comps = d.path("components");
                        if (comps.isArray()) {
                            for (JsonNode c : comps) {
                                if (c.path("itemCode").isTextual() && c.path("factor").isNumber()) {
                                    list.add(new Component(c.path("itemCode").asText(), c.path("factor").decimalValue()));
                                }
                            }
                        }
                        components.put(code, list);
                    }
                }
            }
            return new ParsedFormalConfig(cap, maxBonus, derivedCodes, components);
        } catch (Exception ex) {
            return new ParsedFormalConfig(null, null, Set.of(), Map.of());
        }
    }

    public record Component(String itemCode, BigDecimal factor) {
    }

    public record ParsedFormalConfig(BigDecimal cap, BigDecimal maxBonus, Set<String> derivedCodes,
                                     Map<String, List<Component>> derivedComponents) {
    }
}
