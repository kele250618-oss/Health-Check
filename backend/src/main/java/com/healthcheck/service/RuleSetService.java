package com.healthcheck.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.Item;
import com.healthcheck.domain.Rule;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.domain.User;
import com.healthcheck.dto.*;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.mapper.RuleMapper;
import com.healthcheck.mapper.RuleSetMapper;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

@Service
@RequiredArgsConstructor
public class RuleSetService {

    private static final String ROUNDING_MODE = "SUM_HALF_UP_1";

    private final RuleSetMapper ruleSetMapper;
    private final RuleMapper ruleMapper;
    private final ItemMapper itemMapper;
    private final UserMapper userMapper;
    private final RuleValidationService ruleValidationService;
    private final AccessService accessService;
    private final AuditService auditService;
    private final ObjectMapper objectMapper;

    public List<RuleSetSummary> list(boolean enabledOnly) {
        SecurityUser user = accessService.requireUser();
        boolean onlyEnabled = enabledOnly || !"ADMIN".equals(user.getRole());
        List<RuleSet> ruleSets = onlyEnabled ? ruleSetMapper.findEnabled() : ruleSetMapper.findAll();
        return ruleSets.stream().map(this::toSummary).toList();
    }

    public RuleSetDetail detail(Long id) {
        SecurityUser user = accessService.requireUser();
        RuleSet ruleSet = ruleSetMapper.findById(id);
        if (ruleSet == null) {
            throw ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在");
        }
        if (!"ADMIN".equals(user.getRole()) && !"ENABLED".equals(ruleSet.getStatus())) {
            throw ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在");
        }
        return toDetail(ruleSet);
    }

    public RuleSetDetail adminDetail(Long id) {
        accessService.requireAdmin();
        RuleSet ruleSet = ruleSetMapper.findById(id);
        if (ruleSet == null) {
            throw ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在");
        }
        return toDetail(ruleSet);
    }

    @Transactional
    public RuleSetDetail create(RuleSetRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        String code = request.code().trim().toUpperCase();
        RuleSet ruleSet = new RuleSet();
        ruleSet.setCode(code);
        ruleSet.setVersion(ruleSetMapper.findMaxVersion(code) + 1);
        ruleSet.setStatus("DRAFT");
        ruleSet.setCreatedBy(actor.getId());
        applyRuleSetFields(ruleSet, request);
        List<Rule> rules = buildRules(request.rules());
        ruleSetMapper.insert(ruleSet);
        for (Rule rule : rules) {
            rule.setRuleSetId(ruleSet.getId());
            ruleMapper.insert(rule);
        }
        auditService.log(actor.getId(), "RULE_SET_CREATE", "RULE_SET", ruleSet.getId(),
                "创建草稿规则 " + code + " v" + ruleSet.getVersion());
        return toDetail(ruleSetMapper.findById(ruleSet.getId()));
    }

    @Transactional
    public RuleSetDetail update(Long id, RuleSetRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        RuleSet existing = ruleSetMapper.findById(id);
        if (existing == null) {
            throw ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在");
        }
        if (!"DRAFT".equals(existing.getStatus())) {
            throw ApiException.conflict("RULE_SET_READONLY", "已启用的规则版本只读，请先复制为新版本再修订");
        }
        applyRuleSetFields(existing, request);
        List<Rule> rules = buildRules(request.rules());
        // 先校验字段，再替换规则
        int updated = ruleSetMapper.updateDraft(existing);
        if (updated == 0) {
            throw ApiException.conflict("RULE_SET_READONLY", "规则版本状态已变化，请刷新后重试");
        }
        ruleMapper.deleteByRuleSetId(id);
        for (Rule rule : rules) {
            rule.setRuleSetId(id);
            ruleMapper.insert(rule);
        }
        auditService.log(actor.getId(), "RULE_SET_UPDATE", "RULE_SET", id,
                "更新草稿规则 " + existing.getCode() + " v" + existing.getVersion());
        return toDetail(ruleSetMapper.findById(id));
    }

    public RuleValidationResponse validate(Long id) {
        accessService.requireAdmin();
        RuleSet ruleSet = ruleSetMapper.findById(id);
        if (ruleSet == null) {
            throw ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在");
        }
        return ruleValidationService.validate(ruleSet, ruleMapper.findByRuleSetId(id), itemMapper.findAll());
    }

    @Transactional
    public RuleSetDetail publish(Long id) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        RuleSet ruleSet = ruleSetMapper.findById(id);
        if (ruleSet == null) {
            throw ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在");
        }
        if (!"DRAFT".equals(ruleSet.getStatus())) {
            throw ApiException.conflict("RULE_SET_NOT_DRAFT", "只有草稿状态的规则版本可以启用");
        }
        RuleValidationResponse validation = ruleValidationService.validate(ruleSet,
                ruleMapper.findByRuleSetId(id), itemMapper.findAll());
        if (!validation.valid()) {
            List<FieldErrorItem> fields = validation.issues().stream()
                    .map(i -> new FieldErrorItem(
                            i.itemCode() != null ? i.itemCode() : (i.groupCode() != null ? i.groupCode() : i.code()),
                            "[" + i.code() + "] " + i.message()))
                    .toList();
            throw ApiException.unprocessable("RULE_VALIDATION_FAILED",
                    "规则发布前校验未通过，共 " + validation.issues().size() + " 项问题，请修正后重试", fields);
        }
        ruleSetMapper.markEnabled(id, actor.getId());
        auditService.log(actor.getId(), "RULE_SET_PUBLISH", "RULE_SET", id,
                "启用评分规则 " + ruleSet.getCode() + " v" + ruleSet.getVersion()
                        + "，样例校验 " + validation.samples().size() + " 条全部通过");
        return toDetail(ruleSetMapper.findById(id));
    }

    @Transactional
    public RuleSetDetail cloneAsNewVersion(Long id) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        RuleSet source = ruleSetMapper.findById(id);
        if (source == null) {
            throw ApiException.notFound("RULE_SET_NOT_FOUND", "评分规则版本不存在");
        }
        RuleSet copy = new RuleSet();
        copy.setCode(source.getCode());
        copy.setName(source.getName());
        copy.setVersion(ruleSetMapper.findMaxVersion(source.getCode()) + 1);
        copy.setSource(source.getSource());
        copy.setScope(source.getScope());
        copy.setRoundingMode(source.getRoundingMode());
        copy.setStatus("DRAFT");
        copy.setIsDemo(source.getIsDemo());
        copy.setFormalConfig(source.getFormalConfig());
        copy.setNotes(source.getNotes());
        copy.setCreatedBy(actor.getId());
        ruleSetMapper.insert(copy);
        for (Rule rule : ruleMapper.findByRuleSetId(id)) {
            Rule newRule = new Rule();
            newRule.setRuleSetId(copy.getId());
            newRule.setGroupCode(rule.getGroupCode());
            newRule.setItemCode(rule.getItemCode());
            newRule.setUnit(rule.getUnit());
            newRule.setRangeLower(rule.getRangeLower());
            newRule.setRangeUpper(rule.getRangeUpper());
            newRule.setPoints(rule.getPoints());
            newRule.setWeight(rule.getWeight());
            ruleMapper.insert(newRule);
        }
        auditService.log(actor.getId(), "RULE_SET_CLONE", "RULE_SET", copy.getId(),
                "从 " + source.getCode() + " v" + source.getVersion() + " 复制为草稿 v" + copy.getVersion());
        return toDetail(ruleSetMapper.findById(copy.getId()));
    }

    private void applyRuleSetFields(RuleSet target, RuleSetRequest request) {
        String roundingMode = request.roundingMode() == null || request.roundingMode().isBlank()
                ? ROUNDING_MODE : request.roundingMode().trim();
        if (!ROUNDING_MODE.equals(roundingMode)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "舍入方式不受支持",
                    List.of(new FieldErrorItem("roundingMode", "当前仅支持 " + ROUNDING_MODE + "（汇总后四舍五入到一位小数）")));
        }
        if (request.formalConfig() == null || request.formalConfig().isBlank()) {
            // DEMO 编辑时保留其已有 formal_config（如演示等级带），正式规则留空则清空；
            // 新建 DEMO 时 target 尚无配置，仍保持为空。
            if (!Boolean.TRUE.equals(request.isDemo())) {
                target.setFormalConfig(null);
            }
        } else {
            try {
                objectMapper.readTree(request.formalConfig());
                target.setFormalConfig(request.formalConfig());
            } catch (JsonProcessingException ex) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "正式配置不是合法 JSON",
                        List.of(new FieldErrorItem("formalConfig", "请输入合法的 JSON 配置")));
            }
        }
        target.setName(request.name().trim());
        target.setSource(request.source().trim());
        target.setScope(request.scope().trim());
        target.setRoundingMode(roundingMode);
        target.setIsDemo(Boolean.TRUE.equals(request.isDemo()));
        target.setNotes(request.notes() == null || request.notes().isBlank() ? null : request.notes().trim());
    }

    private List<Rule> buildRules(List<RuleInput> inputs) {
        if (inputs == null) {
            return List.of();
        }
        Map<String, Item> itemMap = new HashMap<>();
        for (Item item : itemMapper.findAll()) {
            itemMap.put(item.getCode(), item);
        }
        List<FieldErrorItem> errors = new ArrayList<>();
        List<Rule> rules = new ArrayList<>();
        for (int i = 0; i < inputs.size(); i++) {
            RuleInput input = inputs.get(i);
            String group = input.groupCode() == null ? "" : input.groupCode().trim().toUpperCase();
            String itemCode = input.itemCode() == null ? "" : input.itemCode().trim();
            String unit = input.unit() == null ? "" : input.unit().trim();
            if (!group.matches("^[A-Z0-9_]{2,30}$")) {
                errors.add(new FieldErrorItem("rules[" + i + "].groupCode", "分组编码须为 2~30 位大写字母、数字或下划线"));
            }
            Item item = itemMap.get(itemCode);
            if (item == null) {
                errors.add(new FieldErrorItem("rules[" + i + "].itemCode", "项目编码 " + itemCode + " 不存在于项目字典"));
            } else if (!unit.equals(item.getUnit())) {
                errors.add(new FieldErrorItem("rules[" + i + "].unit",
                        "单位须与项目字典一致：" + item.getUnit() + "，当前为 " + unit));
            }
            if (input.lower() == null || input.lower().compareTo(new BigDecimal("-1000")) < 0) {
                errors.add(new FieldErrorItem("rules[" + i + "].lower", "区间下限不能小于 -1000"));
            } else if (input.lower().stripTrailingZeros().scale() > 2) {
                errors.add(new FieldErrorItem("rules[" + i + "].lower", "区间边界最多保留两位小数"));
            }
            if (input.upper() != null) {
                if (input.upper().stripTrailingZeros().scale() > 2) {
                    errors.add(new FieldErrorItem("rules[" + i + "].upper", "区间边界最多保留两位小数"));
                }
                if (input.lower() != null && input.upper().compareTo(input.lower()) <= 0) {
                    errors.add(new FieldErrorItem("rules[" + i + "].upper", "区间上限必须大于下限"));
                }
            }
            if (input.points() == null || input.points().compareTo(BigDecimal.ZERO) < 0
                    || input.points().compareTo(new BigDecimal("100")) > 0) {
                errors.add(new FieldErrorItem("rules[" + i + "].points", "分值必须在 0 到 100 之间"));
            } else if (input.points().stripTrailingZeros().scale() > 2) {
                errors.add(new FieldErrorItem("rules[" + i + "].points", "分值最多保留两位小数"));
            }
            if (input.weight() == null || input.weight().compareTo(BigDecimal.ZERO) <= 0
                    || input.weight().compareTo(BigDecimal.ONE) > 0) {
                errors.add(new FieldErrorItem("rules[" + i + "].weight", "权重必须大于 0 且不超过 1"));
            } else if (input.weight().stripTrailingZeros().scale() > 4) {
                errors.add(new FieldErrorItem("rules[" + i + "].weight", "权重最多保留四位小数"));
            }
            if (input.lower() == null || input.lower().compareTo(new BigDecimal("-1000")) < 0
                    || input.lower().stripTrailingZeros().scale() > 2) {
                continue;
            }
            if (input.points() == null || input.weight() == null || item == null || unit.isEmpty()) {
                continue;
            }
            Rule rule = new Rule();
            rule.setGroupCode(group);
            rule.setItemCode(itemCode);
            rule.setUnit(unit);
            rule.setRangeLower(input.lower().setScale(2, java.math.RoundingMode.UNNECESSARY));
            rule.setRangeUpper(input.upper() == null ? null : input.upper().setScale(2, java.math.RoundingMode.HALF_UP));
            rule.setPoints(input.points().setScale(2, java.math.RoundingMode.HALF_UP));
            rule.setWeight(input.weight().setScale(4, java.math.RoundingMode.HALF_UP));
            rules.add(rule);
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "规则行字段校验失败", errors);
        }
        return rules;
    }

    private RuleSetSummary toSummary(RuleSet ruleSet) {
        List<Rule> rules = ruleMapper.findByRuleSetId(ruleSet.getId());
        Set<String> items = new LinkedHashSet<>();
        Set<String> groups = new LinkedHashSet<>();
        for (Rule rule : rules) {
            items.add(rule.getItemCode());
            groups.add(rule.getGroupCode());
        }
        User creator = ruleSet.getCreatedBy() == null ? null : userMapper.findById(ruleSet.getCreatedBy());
        User publisher = ruleSet.getPublishedBy() == null ? null : userMapper.findById(ruleSet.getPublishedBy());
        return new RuleSetSummary(ruleSet.getId(), ruleSet.getCode(), ruleSet.getName(), ruleSet.getVersion(),
                ruleSet.getSource(), ruleSet.getScope(), ruleSet.getRoundingMode(), ruleSet.getStatus(),
                Boolean.TRUE.equals(ruleSet.getIsDemo()), ruleSet.getNotes(), rules.size(), items.size(),
                List.copyOf(groups), creator == null ? null : creator.getDisplayName(),
                publisher == null ? null : publisher.getDisplayName(),
                ruleSet.getCreatedAt(), ruleSet.getPublishedAt());
    }

    private RuleSetDetail toDetail(RuleSet ruleSet) {
        List<Rule> rules = ruleMapper.findByRuleSetId(ruleSet.getId());
        Map<String, String> itemNames = new HashMap<>();
        for (Item item : itemMapper.findAll()) {
            itemNames.put(item.getCode(), item.getName());
        }
        List<RuleDto> ruleDtos = rules.stream().map(r -> new RuleDto(r.getId(), r.getGroupCode(), r.getItemCode(),
                itemNames.getOrDefault(r.getItemCode(), r.getItemCode()), r.getUnit(), r.getRangeLower(),
                r.getRangeUpper(), r.getPoints(), r.getWeight())).toList();
        List<String> groups = rules.stream().map(Rule::getGroupCode).distinct().toList();
        User creator = ruleSet.getCreatedBy() == null ? null : userMapper.findById(ruleSet.getCreatedBy());
        User publisher = ruleSet.getPublishedBy() == null ? null : userMapper.findById(ruleSet.getPublishedBy());
        Object formal = null;
        if (ruleSet.getFormalConfig() != null && !ruleSet.getFormalConfig().isBlank()) {
            try {
                formal = objectMapper.readTree(ruleSet.getFormalConfig());
            } catch (JsonProcessingException ex) {
                formal = ruleSet.getFormalConfig();
            }
        }
        return new RuleSetDetail(ruleSet.getId(), ruleSet.getCode(), ruleSet.getName(), ruleSet.getVersion(),
                ruleSet.getSource(), ruleSet.getScope(), ruleSet.getRoundingMode(), ruleSet.getStatus(),
                Boolean.TRUE.equals(ruleSet.getIsDemo()), formal, ruleSet.getNotes(), ruleSet.getCreatedBy(),
                creator == null ? null : creator.getDisplayName(), publisher == null ? null : publisher.getDisplayName(),
                ruleSet.getCreatedAt(), ruleSet.getPublishedAt(), ruleDtos, groups);
    }
}
