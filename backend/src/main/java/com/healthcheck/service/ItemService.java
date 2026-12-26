package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.Item;
import com.healthcheck.dto.ItemRequest;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class ItemService {

    private static final List<String> STAGE_ORDER = List.of("PRIMARY", "JUNIOR", "SENIOR", "UNIVERSITY");
    private static final Set<String> STAGE_CODES = Set.copyOf(STAGE_ORDER);

    private final ItemMapper itemMapper;
    private final AccessService accessService;
    private final AuditService auditService;

    public List<Item> list() {
        SecurityUser user = accessService.requireUser();
        if ("ADMIN".equals(user.getRole())) {
            return itemMapper.findAll();
        }
        return itemMapper.findEnabled();
    }

    @Transactional
    public Item create(ItemRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        String code = request.code().trim();
        if (itemMapper.findByCode(code) != null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "项目编码已存在",
                    List.of(new FieldErrorItem("code", "项目编码 " + code + " 已存在")));
        }
        Item item = new Item();
        item.setCode(code);
        apply(item, request);
        item.setEnabled(request.enabled() == null || request.enabled());
        itemMapper.insert(item);
        auditService.log(actor.getId(), "ITEM_CREATE", "ITEM", item.getId(), "创建项目 " + code + "（" + item.getName() + "）");
        return itemMapper.findByCode(code);
    }

    @Transactional
    public Item update(Long id, ItemRequest request) {
        accessService.requireAdmin();
        SecurityUser actor = accessService.requireUser();
        Item item = itemMapper.findById(id);
        if (item == null) {
            throw ApiException.notFound("ITEM_NOT_FOUND", "项目不存在");
        }
        String newUnit = request.unit().trim();
        boolean used = itemMapper.countRulesByItemCode(item.getCode()) > 0;
        if (used && !item.getUnit().equals(newUnit)) {
            throw ApiException.unprocessable("ITEM_UNIT_LOCKED", "项目已用于评分规则，不能修改计量单位",
                    List.of(new FieldErrorItem("unit", "已有规则引用该项目，单位固定为 " + item.getUnit())));
        }
        if (used && Boolean.FALSE.equals(request.enabled())) {
            throw ApiException.unprocessable("ITEM_IN_USE", "项目已被评分规则引用，不能停用",
                    List.of(new FieldErrorItem("enabled", "请先修订相关规则版本后再停用项目")));
        }
        apply(item, request);
        item.setUnit(newUnit);
        item.setEnabled(request.enabled() != null ? request.enabled() : item.getEnabled());
        itemMapper.update(item);
        auditService.log(actor.getId(), "ITEM_UPDATE", "ITEM", id, "更新项目 " + item.getCode());
        return itemMapper.findById(id);
    }

    private void apply(Item item, ItemRequest request) {
        String valueType = upperOrDefault(request.valueType(), "DECIMAL");
        int defaultPlaces = "INTEGER".equals(valueType) ? 0 : 2;
        int decimalPlaces = request.decimalPlaces() == null ? defaultPlaces : request.decimalPlaces();
        if ("INTEGER".equals(valueType) && decimalPlaces != 0) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "项目字段校验失败",
                    List.of(new FieldErrorItem("decimalPlaces", "整数录入项目的 decimalPlaces 必须为 0")));
        }
        String direction = upperOrDefault(request.direction(), "HIGHER_BETTER");
        String sexScope = upperOrDefault(request.sexScope(), "ALL");
        String stageScope = normalizeStageScope(request.stageScope());
        item.setName(request.name().trim());
        item.setUnit(request.unit().trim());
        item.setCategory(request.category() == null || request.category().isBlank() ? "体质" : request.category().trim());
        item.setDescription(trimToNull(request.description()));
        item.setValueType(valueType);
        item.setDecimalPlaces(decimalPlaces);
        item.setDirection(direction);
        item.setSexScope(sexScope);
        item.setStageScope(stageScope);
        item.setStandardSource(trimToNull(request.standardSource()));
        item.setDisplayOrder(request.displayOrder() == null ? 0 : request.displayOrder());
    }

    private String normalizeStageScope(String raw) {
        if (raw == null || raw.isBlank()) {
            return "ALL";
        }
        Set<String> tokens = new LinkedHashSet<>();
        for (String part : Arrays.stream(raw.toUpperCase().split(",")).map(String::trim).toList()) {
            if (part.isEmpty()) {
                continue;
            }
            if ("ALL".equals(part)) {
                tokens.add("ALL");
            } else if (STAGE_CODES.contains(part)) {
                tokens.add(part);
            } else {
                throw ApiException.unprocessable("VALIDATION_ERROR", "项目字段校验失败",
                        List.of(new FieldErrorItem("stageScope", "适用学段含未知编码：" + part)));
            }
        }
        if (tokens.isEmpty()) {
            return "ALL";
        }
        if (tokens.contains("ALL")) {
            if (tokens.size() > 1) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "项目字段校验失败",
                        List.of(new FieldErrorItem("stageScope", "ALL 不能与其他学段编码同时填写")));
            }
            return "ALL";
        }
        List<String> ordered = new ArrayList<>();
        for (String code : STAGE_ORDER) {
            if (tokens.contains(code)) {
                ordered.add(code);
            }
        }
        return String.join(",", ordered);
    }

    private String upperOrDefault(String raw, String fallback) {
        return raw == null || raw.isBlank() ? fallback : raw.trim().toUpperCase();
    }

    private String trimToNull(String raw) {
        return raw == null || raw.isBlank() ? null : raw.trim();
    }
}
