package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.domain.Batch;
import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.dto.AdminAnalyticsResponse;
import com.healthcheck.dto.AnalyticsBatchRef;
import com.healthcheck.dto.AnalyticsCount;
import com.healthcheck.dto.AnalyticsGradeCount;
import com.healthcheck.dto.AnalyticsGroupStat;
import com.healthcheck.dto.AnalyticsItemStat;
import com.healthcheck.dto.AnalyticsResponse;
import com.healthcheck.dto.AnalyticsRuleSetCoverage;
import com.healthcheck.dto.AnalyticsScoreBucket;
import com.healthcheck.dto.RuleLevelInfo;
import com.healthcheck.mapper.AnalyticsMapper;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.RuleSetMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 统计分析与可视化服务。所有比例由服务端确定性聚合，不调用模型，不返回学生个人明细。
 * 教师接口在入口执行授权；有效已发布样本 &lt; 5 时整块抑制（0 人时同样标记 suppressed，
 * 以便前端统一显示空态/样本不足，不用 0% 代替无数据）。
 */
@Service
@RequiredArgsConstructor
public class AnalyticsService {

    public static final int MIN_SAMPLE = 5;
    private static final String DIMENSION_CLASS = "CLASS";
    private static final String DIMENSION_MAJOR = "MAJOR";
    private static final String DIMENSION_YEAR = "YEAR";
    private static final String DIMENSION_GRADE = "GRADE";

    private final AnalyticsMapper analyticsMapper;
    private final AccessService accessService;
    private final BatchMapper batchMapper;
    private final ClassMapper classMapper;
    private final RuleSetMapper ruleSetMapper;
    private final RuleLevelService ruleLevelService;
    private final AuditService auditService;

    public AnalyticsResponse teacherBatch(Long batchId) {
        SecurityUser user = accessService.requireUser();
        Batch batch = accessService.requireStaffBatchAccess(batchId);
        ClassEntity classEntity = classMapper.findById(batch.getClassId());
        RuleSet ruleSet = ruleSetMapper.findById(batch.getRuleSetId());
        RuleLevelInfo levelInfo = ruleLevelService.describeForAnalytics(ruleSet);
        Thresholds thresholds = thresholds(levelInfo);
        List<AnalyticsGroupStat> rows = analyticsMapper.findGroupStats(List.of(batchId), DIMENSION_CLASS,
                thresholds.pass(), thresholds.good(), thresholds.excellent());
        AnalyticsGroupStat row = rows.isEmpty() ? null : rows.get(0);

        AnalyticsResponse.Sample sample = sampleOf(row == null ? List.of() : List.of(row));
        boolean suppressed = suppress(sample);
        String reason = suppressionReason(sample);

        AnalyticsResponse.Metrics metrics = null;
        List<AnalyticsResponse.Count> grades = List.of();
        List<AnalyticsResponse.Count> scoreBands = List.of();
        List<AnalyticsResponse.ItemStat> items = List.of();
        if (!suppressed) {
            metrics = metrics(sample, row, levelInfo);
            grades = levelInfo.levelsEnabled() ? gradeDistribution(batchId, sample.validPublished(), levelInfo) : List.of();
            scoreBands = scoreBands(batchId, sample.validPublished(), levelInfo);
            items = itemStats(batchId);
        }

        List<String> notes = notes(ruleSet, levelInfo, sample, suppressed);
        String auditBase = "角色=" + user.getRole()
                + "；batchId=" + batchId
                + "；classId=" + (classEntity == null ? null : classEntity.getId())
                + "；totalStudents=" + sample.totalStudents()
                + "；expected=" + sample.expected()
                + "；tested=" + sample.tested()
                + "；validPublished=" + sample.validPublished()
                + "；suppressed=" + suppressed;
        auditService.log(user.getId(), "ANALYTICS_BATCH_VIEW", "BATCH", batchId, auditBase);
        if (suppressed) {
            // 小样本查看单独留痕：记录事件、角色、样本量、抑制标记与原因，不写学生个人明细。
            auditService.log(user.getId(), "ANALYTICS_SMALL_SAMPLE_VIEW", "BATCH", batchId,
                    auditBase + "；reason=" + reason);
        }

        return new AnalyticsResponse(
                new AnalyticsResponse.Scope(user.getRole(), classEntity == null ? null : classEntity.getId(),
                        classEntity == null ? null : classEntity.getName(), batch.getId(), batch.getName(),
                        batch.getTerm()),
                ruleSetInfo(ruleSet, levelInfo),
                LocalDateTime.now(),
                sample, metrics,
                new AnalyticsResponse.Distributions(grades, scoreBands),
                items, suppressed, reason, dataQuality(sample, row), notes);
    }

    public AdminAnalyticsResponse adminOverview(Long ruleSetId, String term, Long classId, String dimension) {
        SecurityUser user = accessService.requireUser();
        accessService.requireAdmin();
        String safeTerm = term == null || term.isBlank() ? null : term.trim();
        String safeDimension = normalizeDimension(dimension);
        if (classId != null) {
            accessService.requireClassExists(classId);
        }

        List<RuleSet> allRuleSets = ruleSetMapper.findAll();
        Map<Long, RuleSet> ruleSetById = new LinkedHashMap<>();
        for (RuleSet rs : allRuleSets) {
            ruleSetById.put(rs.getId(), rs);
        }
        List<AnalyticsRuleSetCoverage> coverageRows = analyticsMapper.findRuleSetCoverage();
        Map<Long, AnalyticsRuleSetCoverage> coverageById = new HashMap<>();
        for (AnalyticsRuleSetCoverage row : coverageRows) {
            coverageById.put(row.id(), row);
        }

        RuleSet selected = selectRuleSet(ruleSetId, allRuleSets, coverageById);
        RuleLevelInfo levelInfo = ruleLevelService.describeForAnalytics(selected);
        Thresholds thresholds = thresholds(levelInfo);
        List<AnalyticsBatchRef> selectedBatches = selected == null ? List.of()
                : analyticsMapper.findLatestBatches(selected.getId(), safeTerm, classId);
        List<Long> batchIds = selectedBatches.stream().map(AnalyticsBatchRef::batchId).toList();

        List<AnalyticsGroupStat> groupRows = batchIds.isEmpty() ? List.of()
                : analyticsMapper.findGroupStats(batchIds, safeDimension,
                thresholds.pass(), thresholds.good(), thresholds.excellent());
        AnalyticsResponse.Sample sample = sampleOf(groupRows);
        boolean suppressed = suppress(sample);
        String reason = suppressionReason(sample);

        AnalyticsResponse.Metrics metrics = null;
        List<AnalyticsResponse.Count> grades = List.of();
        List<AnalyticsResponse.Count> scoreBands = List.of();
        List<AnalyticsResponse.ItemStat> items = List.of();
        if (!suppressed) {
            metrics = metricsOfGroups(sample, groupRows, levelInfo);
            grades = levelInfo.levelsEnabled()
                    ? gradeDistributionByBatches(batchIds, sample.validPublished(), levelInfo)
                    : List.of();
            scoreBands = scoreBandsByBatches(batchIds, sample.validPublished(), levelInfo);
            items = itemStatsForBatches(batchIds);
        }

        List<AdminAnalyticsResponse.GroupStat> groups = new ArrayList<>();
        int suppressedGroupCount = 0;
        for (AnalyticsGroupStat row : groupRows) {
            AnalyticsResponse.Sample groupSample = sampleOf(List.of(row));
            boolean groupSuppressed = suppress(groupSample);
            if (groupSuppressed) {
                suppressedGroupCount++;
            }
            groups.add(new AdminAnalyticsResponse.GroupStat(
                    row.groupId(), row.groupKey(), row.groupLabel(), row.subLabel(), groupSample,
                    groupSuppressed ? null : rate(row.passCount(), groupSample.validPublished()),
                    groupSuppressed ? null : rate(row.goodCount(), groupSample.validPublished()),
                    groupSuppressed ? null : rate(row.excellentCount(), groupSample.validPublished()),
                    // 小样本分组同样不能泄露平均分（否则可由平均分与 n 反推个人成绩）
                    groupSuppressed ? null : average(row.totalSum(), groupSample.validPublished()),
                    groupSuppressed));
        }

        List<String> notes = notes(selected, levelInfo, sample, suppressed);
        if (!suppressed && sample.validPublished() > 0) {
            notes = new ArrayList<>(notes);
            notes.add("聚合维度：" + dimensionLabel(safeDimension) + "；每个班级取所选规则版本下最新批次。");
        }

        // 审计只记录聚合计数、筛选条件与抑制标记，不写学生姓名/学号/个人明细/提示词或模型文本。
        String auditBase = "角色=" + user.getRole()
                + "；ruleSetId=" + (selected == null ? null : selected.getId())
                + "；term=" + safeTerm
                + "；classId=" + classId
                + "；dimension=" + safeDimension
                + "；groupCount=" + groups.size()
                + "；suppressedGroupCount=" + suppressedGroupCount
                + "；totalStudents=" + sample.totalStudents()
                + "；expected=" + sample.expected()
                + "；tested=" + sample.tested()
                + "；validPublished=" + sample.validPublished()
                + "；suppressed=" + suppressed;
        auditService.log(user.getId(), "ANALYTICS_OVERVIEW_VIEW", "ANALYTICS", null, auditBase);
        if (suppressed || suppressedGroupCount > 0) {
            // 管理员查看小样本（整体 suppressed=true，或存在 suppressed=true 的分组）时单独留痕。
            String smallReason = suppressed
                    ? reason
                    : "部分分组有效已发布样本不足 " + MIN_SAMPLE + " 人，分组指标已隐藏。";
            auditService.log(user.getId(), "ANALYTICS_SMALL_SAMPLE_VIEW", "ANALYTICS",
                    selected == null ? null : selected.getId(), auditBase + "；reason=" + smallReason);
        }

        return new AdminAnalyticsResponse(
                LocalDateTime.now(),
                selected == null ? null : selected.getId(),
                safeTerm,
                classId,
                safeDimension,
                ruleSetInfo(selected, levelInfo),
                sample, metrics,
                new AnalyticsResponse.Distributions(grades, scoreBands),
                items,
                groups,
                ruleSetCoverage(allRuleSets, coverageById),
                dataQuality(sample, groupRows),
                modelQuality(),
                classOptions(),
                ruleSetOptions(allRuleSets),
                termOptions(),
                suppressed, reason, notes);
    }

    // ------------------------------------------------------------------
    // 基础构造
    // ------------------------------------------------------------------

    private AnalyticsResponse.Sample sampleOf(List<AnalyticsGroupStat> rows) {
        int total = 0, exempt = 0, pendingExemption = 0, tested = 0, valid = 0;
        for (AnalyticsGroupStat row : rows) {
            total += row.totalStudents();
            exempt += row.exempt();
            pendingExemption += row.pendingExemption();
            tested += row.tested();
            valid += row.validPublished();
        }
        int expected = Math.max(0, total - exempt);
        int pendingMakeup = Math.max(0, expected - tested);
        return new AnalyticsResponse.Sample(total, exempt, pendingExemption, expected, tested, valid, pendingMakeup);
    }

    private boolean suppress(AnalyticsResponse.Sample sample) {
        return sample.validPublished() < MIN_SAMPLE;
    }

    /** 0 人与 1～4 人使用不同的说明：前者是空态，后者是小样本隐藏。 */
    private String suppressionReason(AnalyticsResponse.Sample sample) {
        if (sample.validPublished() <= 0) {
            return "当前暂无有效的已发布成绩，无法生成统计。";
        }
        return "有效已发布样本不足 " + MIN_SAMPLE + " 人，已隐藏汇总指标与图表。";
    }

    private AnalyticsResponse.Metrics metricsOfGroups(AnalyticsResponse.Sample sample,
                                                      List<AnalyticsGroupStat> rows, RuleLevelInfo levelInfo) {
        int pass = 0, good = 0, excellent = 0;
        boolean hasPass = false, hasGood = false, hasExcellent = false;
        for (AnalyticsGroupStat row : rows) {
            hasPass |= row.passCount() != null;
            hasGood |= row.goodCount() != null;
            hasExcellent |= row.excellentCount() != null;
            pass += row.passCount() == null ? 0 : row.passCount();
            good += row.goodCount() == null ? 0 : row.goodCount();
            excellent += row.excellentCount() == null ? 0 : row.excellentCount();
        }
        int valid = sample.validPublished();
        boolean levels = levelInfo.levelsEnabled();
        AnalyticsResponse.Rate passRate = levels && hasPass ? rate(pass, valid) : null;
        AnalyticsResponse.Rate goodRate = levels && hasGood ? rate(good, valid) : null;
        AnalyticsResponse.Rate excellentRate = levels && hasExcellent ? rate(excellent, valid) : null;
        AnalyticsResponse.Rate failRate = levels && hasPass ? rate(valid - pass, valid) : null;
        BigDecimal totalSum = rows.stream()
                .map(AnalyticsGroupStat::totalSum)
                .filter(v -> v != null)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        String note = metricNote(levelInfo, passRate, goodRate, excellentRate);
        return new AnalyticsResponse.Metrics(
                rate(sample.tested(), sample.expected()),
                passRate, goodRate, excellentRate, failRate,
                average(totalSum, valid), note);
    }

    private AnalyticsResponse.Metrics metrics(AnalyticsResponse.Sample sample, AnalyticsGroupStat row,
                                              RuleLevelInfo levelInfo) {
        if (row == null) {
            return new AnalyticsResponse.Metrics(rate(sample.tested(), sample.expected()), null, null, null, null,
                    null, metricNote(levelInfo, null, null, null));
        }
        return metricsOfGroups(sample, List.of(row), levelInfo);
    }

    private String metricNote(RuleLevelInfo levelInfo, AnalyticsResponse.Rate passRate,
                              AnalyticsResponse.Rate goodRate, AnalyticsResponse.Rate excellentRate) {
        if (!levelInfo.levelsEnabled()) {
            return "该规则版本未配置等级，不显示及格率、良好率、优秀率与等级构成。";
        }
        if (passRate == null || goodRate == null || excellentRate == null) {
            return "该规则版本未完整配置“及格/良好/优秀”等级阈值，未配置的等级类指标不显示。";
        }
        return null;
    }

    private AnalyticsResponse.Rate rate(Integer numerator, int denominator) {
        if (numerator == null || denominator <= 0) {
            return null;
        }
        BigDecimal value = BigDecimal.valueOf(numerator)
                .divide(BigDecimal.valueOf(denominator), 4, RoundingMode.HALF_UP);
        return new AnalyticsResponse.Rate(value, numerator, denominator);
    }

    private BigDecimal average(BigDecimal sum, int valid) {
        if (sum == null || valid <= 0) {
            return null;
        }
        return sum.divide(BigDecimal.valueOf(valid), 1, RoundingMode.HALF_UP);
    }

    // ------------------------------------------------------------------
    // 分布与单项
    // ------------------------------------------------------------------

    private List<AnalyticsResponse.Count> gradeDistribution(Long batchId, int valid, RuleLevelInfo levelInfo) {
        return gradeCounts(analyticsMapper.findGradeCounts(List.of(batchId)), valid, levelInfo);
    }

    private List<AnalyticsResponse.Count> gradeDistributionByBatches(List<Long> batchIds, int valid,
                                                                      RuleLevelInfo levelInfo) {
        return gradeCounts(analyticsMapper.findGradeCounts(batchIds), valid, levelInfo);
    }

    private List<AnalyticsResponse.Count> gradeCounts(List<AnalyticsGradeCount> rows, int valid,
                                                      RuleLevelInfo levelInfo) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (AnalyticsGradeCount row : rows) {
            counts.put(row.name(), row.count());
        }
        LinkedHashMap<String, Integer> ordered = new LinkedHashMap<>();
        for (RuleLevelInfo.GradeBand band : levelInfo.gradeBands()) {
            ordered.put(band.name(), counts.getOrDefault(band.name(), 0));
            counts.remove(band.name());
        }
        counts.forEach(ordered::put);
        List<AnalyticsResponse.Count> result = new ArrayList<>();
        ordered.forEach((name, count) -> result.add(new AnalyticsResponse.Count(name, count, ratio(count, valid))));
        return result;
    }

    private List<AnalyticsResponse.Count> scoreBands(Long batchId, int valid, RuleLevelInfo levelInfo) {
        return scoreBands(analyticsMapper.findScoreBuckets(List.of(batchId)), valid, levelInfo);
    }

    private List<AnalyticsResponse.Count> scoreBandsByBatches(List<Long> batchIds, int valid,
                                                             RuleLevelInfo levelInfo) {
        return scoreBands(analyticsMapper.findScoreBuckets(batchIds), valid, levelInfo);
    }

    private List<AnalyticsResponse.Count> scoreBands(List<AnalyticsScoreBucket> rows, int valid,
                                                     RuleLevelInfo levelInfo) {
        BigDecimal max = levelInfo.maxTotal() == null ? new BigDecimal("100") : levelInfo.maxTotal();
        int topBucket = max.divideToIntegralValue(BigDecimal.TEN).intValue();
        if (max.remainder(BigDecimal.TEN).compareTo(BigDecimal.ZERO) == 0) {
            topBucket--;
        }
        topBucket = Math.max(0, topBucket);
        Map<Integer, Integer> bucketCounts = new HashMap<>();
        for (AnalyticsScoreBucket row : rows) {
            int bucket = Math.min(row.bucket(), topBucket);
            bucketCounts.merge(Math.max(0, bucket), row.count(), Integer::sum);
        }
        List<AnalyticsResponse.Count> result = new ArrayList<>();
        if (topBucket <= 5) {
            int count = bucketCounts.values().stream().mapToInt(Integer::intValue).sum();
            result.add(new AnalyticsResponse.Count("0–" + plain(max), count, ratio(count, valid)));
            return result;
        }
        int low = 0;
        for (int b = 0; b <= 5; b++) {
            low += bucketCounts.getOrDefault(b, 0);
        }
        result.add(new AnalyticsResponse.Count("0–59.9", low, ratio(low, valid)));
        for (int b = 6; b <= topBucket; b++) {
            int lower = b * 10;
            String label;
            if (b == topBucket) {
                label = lower + "–" + plain(max);
            } else {
                label = lower + "–" + (lower + 9) + ".9";
            }
            int count = bucketCounts.getOrDefault(b, 0);
            result.add(new AnalyticsResponse.Count(label, count, ratio(count, valid)));
        }
        return result;
    }

    private String plain(BigDecimal value) {
        return value.stripTrailingZeros().toPlainString();
    }

    private List<AnalyticsResponse.ItemStat> itemStats(Long batchId) {
        return itemStats(analyticsMapper.findItemStats(List.of(batchId)));
    }

    private List<AnalyticsResponse.ItemStat> itemStatsForBatches(List<Long> batchIds) {
        if (batchIds.isEmpty()) {
            return List.of();
        }
        return itemStats(analyticsMapper.findItemStats(batchIds));
    }

    private List<AnalyticsResponse.ItemStat> itemStats(List<AnalyticsItemStat> rows) {
        List<AnalyticsResponse.ItemStat> result = new ArrayList<>();
        for (AnalyticsItemStat row : rows) {
            result.add(new AnalyticsResponse.ItemStat(
                    row.itemCode(), row.itemName(), row.unit(), row.applicable(), row.n(),
                    Math.max(0, row.applicable() - row.n()),
                    row.averagePoints() == null ? null : row.averagePoints().setScale(1, RoundingMode.HALF_UP),
                    rate(row.passCount(), row.n())));
        }
        return result;
    }

    // ------------------------------------------------------------------
    // 元数据与治理
    // ------------------------------------------------------------------

    private AnalyticsResponse.RuleSetInfo ruleSetInfo(RuleSet ruleSet, RuleLevelInfo levelInfo) {
        if (ruleSet == null) {
            return null;
        }
        return new AnalyticsResponse.RuleSetInfo(ruleSet.getId(), ruleSet.getCode(), ruleSet.getName(),
                ruleSet.getVersion(), Boolean.TRUE.equals(ruleSet.getIsDemo()), levelInfo);
    }

    private AnalyticsResponse.DataQuality dataQuality(AnalyticsResponse.Sample sample,
                                                      List<AnalyticsGroupStat> rows) {
        int missingSex = 0, missingGrade = 0;
        for (AnalyticsGroupStat row : rows) {
            missingSex += row.missingSex();
            missingGrade += row.missingGrade();
        }
        return new AnalyticsResponse.DataQuality(sample.totalStudents(), missingSex, missingGrade);
    }

    private AnalyticsResponse.DataQuality dataQuality(AnalyticsResponse.Sample sample, AnalyticsGroupStat row) {
        if (row == null) {
            return new AnalyticsResponse.DataQuality(sample.totalStudents(), 0, 0);
        }
        return new AnalyticsResponse.DataQuality(sample.totalStudents(), row.missingSex(), row.missingGrade());
    }

    private List<String> notes(RuleSet ruleSet, RuleLevelInfo levelInfo, AnalyticsResponse.Sample sample,
                               boolean suppressed) {
        List<String> notes = new ArrayList<>();
        notes.add("统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。");
        notes.add("有效样本：当前发布版总分非空且未批准免测的学生；比例分母均为有效样本数。");
        if (ruleSet != null && Boolean.TRUE.equals(ruleSet.getIsDemo())) {
            notes.add("该规则版本为 DEMO 模拟数据，仅用于演示，不能作为正式评分标准。");
        }
        if (!levelInfo.levelsEnabled()) {
            notes.add("该规则版本未配置等级，等级构成与等级类比率不显示。");
        }
        if (suppressed) {
            notes.add(sample.validPublished() <= 0
                    ? "当前暂无有效的已发布成绩，汇总指标与图表不展示。"
                    : "有效已发布样本不足 " + MIN_SAMPLE + " 人，汇总指标与图表已隐藏。");
        }
        return notes;
    }

    private List<AdminAnalyticsResponse.RuleSetCoverage> ruleSetCoverage(List<RuleSet> allRuleSets,
                                                                         Map<Long, AnalyticsRuleSetCoverage> coverageById) {
        List<AdminAnalyticsResponse.RuleSetCoverage> result = new ArrayList<>();
        for (RuleSet rs : allRuleSets) {
            AnalyticsRuleSetCoverage c = coverageById.get(rs.getId());
            RuleLevelInfo info = ruleLevelService.describeForAnalytics(rs);
            result.add(new AdminAnalyticsResponse.RuleSetCoverage(
                    rs.getId(), rs.getCode(), rs.getName(), rs.getVersion(),
                    "ENABLED".equals(rs.getStatus()), Boolean.TRUE.equals(rs.getIsDemo()),
                    info.levelsEnabled(),
                    c == null ? 0 : c.batchCount(),
                    c == null ? 0 : c.classCount(),
                    c == null ? 0 : c.validPublished()));
        }
        return result;
    }

    private AdminAnalyticsResponse.ModelQuality modelQuality() {
        Map<String, Integer> reports = new HashMap<>();
        for (AnalyticsCount row : analyticsMapper.findReportStatusCounts()) {
            reports.put(row.name(), row.count());
        }
        Map<String, Integer> ai = new HashMap<>();
        for (AnalyticsCount row : analyticsMapper.findAiEventCounts()) {
            ai.put(row.name(), row.count());
        }
        return new AdminAnalyticsResponse.ModelQuality(
                reports.getOrDefault("COMPLETED", 0),
                reports.getOrDefault("FALLBACK", 0),
                reports.getOrDefault("PENDING", 0),
                reports.getOrDefault("SUPERSEDED", 0),
                ai.getOrDefault("LLM_CALL", 0),
                ai.getOrDefault("FALLBACK_RULE", 0),
                ai.getOrDefault("CONFLICT_DETECTED", 0));
    }

    private List<AdminAnalyticsResponse.FilterOption> classOptions() {
        return classMapper.findAll().stream()
                .map(c -> new AdminAnalyticsResponse.FilterOption(c.getId(),
                        c.getName() + " · " + c.getAcademicYear()))
                .toList();
    }

    private List<AdminAnalyticsResponse.FilterOption> ruleSetOptions(List<RuleSet> ruleSets) {
        return ruleSets.stream()
                .map(rs -> new AdminAnalyticsResponse.FilterOption(rs.getId(),
                        rs.getName() + " · " + rs.getCode() + " v" + rs.getVersion()
                                + (Boolean.TRUE.equals(rs.getIsDemo()) ? "（模拟数据）" : "")))
                .toList();
    }

    private List<String> termOptions() {
        return batchMapper.findAll().stream()
                .map(Batch::getTerm)
                .filter(t -> t != null && !t.isBlank())
                .distinct()
                .sorted(Comparator.reverseOrder())
                .toList();
    }

    private RuleSet selectRuleSet(Long requestedId, List<RuleSet> allRuleSets,
                                  Map<Long, AnalyticsRuleSetCoverage> coverageById) {
        if (requestedId != null) {
            RuleSet requested = allRuleSets.stream().filter(rs -> rs.getId().equals(requestedId)).findFirst()
                    .orElseThrow(() -> ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在"));
            return requested;
        }
        RuleSet best = null;
        int bestValid = 0, bestBatches = 0;
        for (RuleSet rs : allRuleSets) {
            AnalyticsRuleSetCoverage c = coverageById.get(rs.getId());
            int valid = c == null ? 0 : c.validPublished();
            int batches = c == null ? 0 : c.batchCount();
            if (valid > bestValid || valid == bestValid && batches > bestBatches) {
                best = rs;
                bestValid = valid;
                bestBatches = batches;
            }
        }
        if (best != null && (bestValid > 0 || bestBatches > 0)) {
            return best;
        }
        return allRuleSets.stream()
                .filter(rs -> "ENABLED".equals(rs.getStatus()))
                .max(Comparator.comparing(RuleSet::getId))
                .orElse(allRuleSets.isEmpty() ? null : allRuleSets.get(0));
    }

    private String normalizeDimension(String dimension) {
        if (dimension == null || dimension.isBlank()) {
            return DIMENSION_CLASS;
        }
        String value = dimension.trim().toUpperCase();
        return switch (value) {
            case DIMENSION_CLASS, DIMENSION_MAJOR, DIMENSION_YEAR, DIMENSION_GRADE -> value;
            default -> DIMENSION_CLASS;
        };
    }

    private String dimensionLabel(String dimension) {
        return switch (dimension) {
            case DIMENSION_MAJOR -> "专业";
            case DIMENSION_YEAR -> "学年";
            case DIMENSION_GRADE -> "年级";
            default -> "班级";
        };
    }

    private BigDecimal ratio(int count, int total) {
        if (total <= 0) {
            return null;
        }
        return BigDecimal.valueOf(count).divide(BigDecimal.valueOf(total), 4, RoundingMode.HALF_UP);
    }

    private Thresholds thresholds(RuleLevelInfo levelInfo) {
        if (levelInfo == null || !levelInfo.levelsEnabled()) {
            return new Thresholds(null, null, null);
        }
        return new Thresholds(
                ruleLevelService.threshold(levelInfo, "及格", "合格"),
                ruleLevelService.threshold(levelInfo, "良好"),
                ruleLevelService.threshold(levelInfo, "优秀"));
    }

    private record Thresholds(BigDecimal pass, BigDecimal good, BigDecimal excellent) {
    }
}
