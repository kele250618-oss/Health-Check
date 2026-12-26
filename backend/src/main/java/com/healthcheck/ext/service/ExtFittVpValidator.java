package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Set;

/**
 * FITT-VP 处方安全阈值校验器：
 * - LOW：每周 3~5 次，RPE 2~6，单次 15~60 分钟，周总量 45~300 分钟；
 * - MEDIUM：每周 2~4 次，RPE 2~4，单次 10~45 分钟，周总量 20~180 分钟；
 * - 必须包含停止信号与“不自动加量”的进阶约束；禁止冲刺/极限/憋气等高风险表述。
 */
@Component
public class ExtFittVpValidator {

    private static final Set<String> FIELDS = Set.of("focusItems", "frequency", "intensity", "time", "type",
            "volume", "progression", "safety");
    private static final Set<String> FREQ_FIELDS = Set.of("sessionsPerWeek", "note");
    private static final Set<String> INTENSITY_FIELDS = Set.of("rpeLow", "rpeHigh", "note");
    private static final Set<String> TIME_FIELDS = Set.of("minutesLow", "minutesHigh", "note");
    private static final Set<String> TYPE_FIELDS = Set.of("aerobic", "strength", "flexibility");
    private static final Set<String> VOLUME_FIELDS = Set.of("weeklyMinutesLow", "weeklyMinutesHigh", "note");
    private static final List<String> BANNED = List.of("冲刺", "极限", "憋气", "翻倍", "节食", "空腹", "加量");

    private final ObjectMapper objectMapper;

    public ExtFittVpValidator(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public record Result(boolean valid, String reason, ObjectNode normalized) {
    }

    public Result validate(JsonNode root, String screeningLevel, List<String> allowedItemCodes) {
        if (root == null || !root.isObject()) {
            return fail("处方草案不是 JSON 对象");
        }
        if (!exactFields(root, FIELDS)) {
            return fail("处方草案字段集合不符合约定");
        }
        JsonNode focus = root.get("focusItems");
        if (focus == null || !focus.isArray() || focus.isEmpty() || focus.size() > 2) {
            return fail("focusItems 需为 1~2 个关注项目编码");
        }
        List<String> focusItems = new ArrayList<>();
        for (JsonNode item : focus) {
            if (!item.isTextual() || !allowedItemCodes.contains(item.asText())) {
                return fail("focusItems 引用了不存在的项目编码");
            }
            focusItems.add(item.asText());
        }
        boolean medium = "MEDIUM".equals(screeningLevel);
        int minSessions = medium ? 2 : 3;
        int maxSessions = medium ? 4 : 5;
        int rpeMin = 2;
        int rpeMax = medium ? 4 : 6;
        int minutesMin = medium ? 10 : 15;
        int minutesMax = medium ? 45 : 60;
        int weeklyMin = medium ? 20 : 45;
        int weeklyMax = medium ? 180 : 300;

        JsonNode frequency = root.get("frequency");
        if (!objectFieldsExact(frequency, FREQ_FIELDS)) {
            return fail("frequency 结构不符合约定");
        }
        int sessions = intValue(frequency.get("sessionsPerWeek"));
        if (sessions < minSessions || sessions > maxSessions) {
            return fail("每周频次超出安全阈值 " + minSessions + "~" + maxSessions + " 次");
        }
        if (!validText(frequency.get("note"), 0, 120)) {
            return fail("frequency.note 缺失或过长");
        }

        JsonNode intensity = root.get("intensity");
        if (!objectFieldsExact(intensity, INTENSITY_FIELDS)) {
            return fail("intensity 结构不符合约定");
        }
        int rpeLow = intValue(intensity.get("rpeLow"));
        int rpeHigh = intValue(intensity.get("rpeHigh"));
        if (rpeLow < rpeMin || rpeHigh > rpeMax || rpeLow > rpeHigh) {
            return fail("强度 RPE 超出安全阈值 " + rpeMin + "~" + rpeMax);
        }
        if (!validText(intensity.get("note"), 0, 120)) {
            return fail("intensity.note 缺失或过长");
        }

        JsonNode time = root.get("time");
        if (!objectFieldsExact(time, TIME_FIELDS)) {
            return fail("time 结构不符合约定");
        }
        int minutesLow = intValue(time.get("minutesLow"));
        int minutesHigh = intValue(time.get("minutesHigh"));
        if (minutesLow < minutesMin || minutesHigh > minutesMax || minutesLow > minutesHigh) {
            return fail("单次时长超出安全阈值 " + minutesMin + "~" + minutesMax + " 分钟");
        }
        if (!validText(time.get("note"), 0, 120)) {
            return fail("time.note 缺失或过长");
        }

        JsonNode type = root.get("type");
        if (!objectFieldsExact(type, TYPE_FIELDS)) {
            return fail("type 结构不符合约定");
        }
        if (!validStringList(type.get("aerobic"), 1, 5, 40) || !validStringList(type.get("strength"), 0, 5, 40)
                || !validStringList(type.get("flexibility"), 0, 5, 40)) {
            return fail("type 中运动类型列表不符合约定");
        }

        JsonNode volume = root.get("volume");
        if (!objectFieldsExact(volume, VOLUME_FIELDS)) {
            return fail("volume 结构不符合约定");
        }
        int weeklyLow = intValue(volume.get("weeklyMinutesLow"));
        int weeklyHigh = intValue(volume.get("weeklyMinutesHigh"));
        if (weeklyLow < weeklyMin || weeklyHigh > weeklyMax || weeklyLow > weeklyHigh) {
            return fail("每周总量超出安全阈值 " + weeklyMin + "~" + weeklyMax + " 分钟");
        }
        if (!validText(volume.get("note"), 0, 120)) {
            return fail("volume.note 缺失或过长");
        }

        JsonNode progression = root.get("progression");
        if (progression == null || !progression.isObject() || progression.size() != 1 || !progression.has("note")) {
            return fail("progression 需仅包含 note");
        }
        String progressionNote = text(progression.get("note"));
        if (progressionNote == null || progressionNote.length() > 200 || !progressionNote.contains("不自动加量")) {
            return fail("progression.note 必须明确“不自动加量”的进阶约束");
        }
        String allText = root.toString();
        for (String banned : BANNED) {
            // “不自动加量”本身包含“加量”，做白名单替换后再检查
            String cleaned = allText.replace("不自动加量", "");
            if (cleaned.contains(banned)) {
                return fail("处方草案包含高风险或越界表述：" + banned);
            }
        }
        if (!validStringList(root.get("safety"), 1, 5, 160)) {
            return fail("safety 至少需要 1 条安全提示");
        }
        boolean hasStopSignal = false;
        for (JsonNode s : root.get("safety")) {
            if (s.asText().contains("停止")) {
                hasStopSignal = true;
                break;
            }
        }
        if (!hasStopSignal) {
            return fail("safety 必须包含出现不适立即停止的提示");
        }
        ObjectNode normalized = objectMapper.createObjectNode();
        var focusArr = normalized.putArray("focusItems");
        focusItems.forEach(focusArr::add);
        normalized.set("frequency", copyWith(frequency, FREQ_FIELDS));
        normalized.set("intensity", copyWith(intensity, INTENSITY_FIELDS));
        normalized.set("time", copyWith(time, TIME_FIELDS));
        ObjectNode typeNode = normalized.putObject("type");
        typeNode.set("aerobic", type.get("aerobic").deepCopy());
        typeNode.set("strength", type.get("strength").deepCopy());
        typeNode.set("flexibility", type.get("flexibility").deepCopy());
        normalized.set("volume", copyWith(volume, VOLUME_FIELDS));
        ObjectNode prog = normalized.putObject("progression");
        prog.put("note", progressionNote);
        normalized.set("safety", root.get("safety").deepCopy());
        return new Result(true, null, normalized);
    }

    private JsonNode copyWith(JsonNode source, Set<String> fields) {
        ObjectNode node = objectMapper.createObjectNode();
        source.fields().forEachRemaining(entry -> {
            if (fields.contains(entry.getKey())) {
                node.set(entry.getKey(), entry.getValue().deepCopy());
            }
        });
        return node;
    }

    private static boolean exactFields(JsonNode node, Set<String> allowed) {
        if (node == null || !node.isObject() || node.size() != allowed.size()) {
            return false;
        }
        Iterator<String> names = node.fieldNames();
        while (names.hasNext()) {
            if (!allowed.contains(names.next())) {
                return false;
            }
        }
        return true;
    }

    private static boolean objectFieldsExact(JsonNode node, Set<String> allowed) {
        return exactFields(node, allowed);
    }

    private static int intValue(JsonNode node) {
        if (node == null || !node.isIntegralNumber()) {
            return Integer.MIN_VALUE;
        }
        return node.asInt();
    }

    private static String text(JsonNode node) {
        return node != null && node.isTextual() ? node.asText().trim() : null;
    }

    private static boolean validText(JsonNode node, int min, int max) {
        String value = text(node);
        return value != null && value.length() >= min && value.length() <= max;
    }

    private static boolean validStringList(JsonNode node, int min, int max, int itemMax) {
        if (node == null || !node.isArray() || node.size() < min || node.size() > max) {
            return false;
        }
        for (JsonNode item : node) {
            if (!item.isTextual()) {
                return false;
            }
            String value = item.asText().trim();
            if (value.isEmpty() || value.length() > itemMax) {
                return false;
            }
        }
        return true;
    }

    private static Result fail(String reason) {
        return new Result(false, reason, null);
    }
}