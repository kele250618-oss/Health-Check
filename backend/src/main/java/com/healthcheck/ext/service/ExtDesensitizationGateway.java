package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.domain.Item;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.dto.ResultView;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.mapper.ResultMapper;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 脱敏网关：把实测成绩与规则结果转换为不含姓名、学号、身份证号、手机号、精确班级/院系的外部快照；
 * 同时检查模型输出是否意外包含直接标识符。
 */
@Service
public class ExtDesensitizationGateway {

    private static final Pattern PHONE = Pattern.compile("(?<!\\d)1[3-9]\\d{9}(?!\\d)");
    private static final Pattern ID_CARD = Pattern.compile("(?<!\\d)\\d{17}[\\dXx](?!\\d)");
    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");

    private final ResultMapper resultMapper;
    private final ItemMapper itemMapper;
    private final ObjectMapper objectMapper;

    public ExtDesensitizationGateway(ResultMapper resultMapper, ItemMapper itemMapper, ObjectMapper objectMapper) {
        this.resultMapper = resultMapper;
        this.itemMapper = itemMapper;
        this.objectMapper = objectMapper;
    }

    public record Snapshot(TestRecord test, List<ResultView> results, String desensitizedJson,
                           List<Map<String, Object>> measuredLayer, List<Map<String, Object>> ruleLayer,
                           List<Map<String, Object>> items, List<String> weaknessCodes,
                           List<String> weaknessNames) {
    }

    public Snapshot build(TestRecord test) {
        List<ResultView> results = resultMapper.findViewsByTestId(test.getId());
        if (results == null) {
            results = List.of();
        }
        ObjectNode root = objectMapper.createObjectNode();
        root.put("snapshotVersion", "ext-v2.0");
        root.put("pseudoId", pseudoId(test.getStudentId()));
        root.put("total", num(test.getTotal()));
        root.put("grade", test.getGrade() == null ? "" : test.getGrade());
        root.put("groupCode", test.getGroupCode() == null ? "" : test.getGroupCode());
        ArrayNode itemsNode = root.putArray("items");
        List<Map<String, Object>> measured = new ArrayList<>();
        List<Map<String, Object>> rule = new ArrayList<>();
        List<Map<String, Object>> items = new ArrayList<>();
        Map<String, Item> dictionary = new LinkedHashMap<>();
        List<Item> allItems = itemMapper == null ? null : itemMapper.findAll();
        if (allItems != null) {
            for (Item item : allItems) {
                dictionary.put(item.getCode(), item);
            }
        }
        for (ResultView r : results) {
            Item dict = dictionary.get(r.getItemCode());
            ObjectNode item = itemsNode.addObject();
            item.put("itemCode", r.getItemCode());
            item.put("itemName", r.getItemName());
            item.put("value", num(r.getValue()));
            item.put("unit", r.getUnit() == null ? "" : r.getUnit());
            item.put("points", num(r.getPoints()));
            item.put("weight", num(r.getWeight()));
            item.put("contribution", num(r.getContribution()));

            Map<String, Object> m = new LinkedHashMap<>();
            m.put("itemCode", r.getItemCode());
            m.put("itemName", r.getItemName());
            m.put("value", r.getValue());
            m.put("unit", r.getUnit());
            if (dict != null) {
                m.put("category", dict.getCategory());
                m.put("valueType", dict.getValueType());
                m.put("decimalPlaces", dict.getDecimalPlaces());
                m.put("direction", dict.getDirection());
                m.put("allowNonPositive", dict.getAllowNonPositive());
                m.put("sexScope", dict.getSexScope());
                m.put("stageScope", dict.getStageScope());
                m.put("standardSource", dict.getStandardSource());
                m.put("description", dict.getDescription());
            }
            measured.add(m);

            Map<String, Object> rr = new LinkedHashMap<>();
            rr.put("itemCode", r.getItemCode());
            rr.put("itemName", r.getItemName());
            rr.put("points", r.getPoints());
            rr.put("weight", r.getWeight());
            rr.put("contribution", r.getContribution());
            rr.put("rangeLower", r.getRangeLower());
            rr.put("rangeUpper", r.getRangeUpper());
            rule.add(rr);

            Map<String, Object> itemMap = new LinkedHashMap<>(m);
            itemMap.put("points", r.getPoints());
            itemMap.put("weight", r.getWeight());
            itemMap.put("contribution", r.getContribution());
            items.add(itemMap);
        }
        List<ResultView> byContribution = new ArrayList<>(results);
        byContribution.sort(Comparator.comparing((ResultView r) -> r.getContribution() == null ? new BigDecimal("9999") : r.getContribution()));
        List<String> weaknessCodes = new ArrayList<>();
        List<String> weaknessNames = new ArrayList<>();
        for (int i = 0; i < byContribution.size() && i < 2; i++) {
            ResultView r = byContribution.get(i);
            weaknessCodes.add(r.getItemCode());
            weaknessNames.add(r.getItemName());
        }
        ArrayNode weaknessNode = root.putArray("weaknessItems");
        for (String code : weaknessCodes) {
            weaknessNode.add(code);
        }
        try {
            return new Snapshot(test, results, objectMapper.writeValueAsString(root), measured, rule, items,
                    weaknessCodes, weaknessNames);
        } catch (Exception ex) {
            throw new IllegalStateException("构建脱敏快照失败", ex);
        }
    }

    public boolean containsDirectIdentifier(String text) {
        if (text == null || text.isBlank()) {
            return false;
        }
        return PHONE.matcher(text).find() || ID_CARD.matcher(text).find() || EMAIL.matcher(text).find();
    }

    public String pseudoId(Long studentId) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest((studentId + "|health-check-ext-v2").getBytes(StandardCharsets.UTF_8));
            return "stu-" + HexFormat.of().formatHex(digest).substring(0, 10);
        } catch (Exception ex) {
            return "stu-anonymous";
        }
    }

    private static String num(BigDecimal value) {
        return value == null ? "" : value.stripTrailingZeros().toPlainString();
    }
}