package com.healthcheck.dto;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 桌宠交互记录请求（POST /api/pet/interactions）。
 * <p>type 必须为允许的枚举；idempotencyKey 必填、8..80 字符且仅含 [A-Za-z0-9:_-]；
 * payload 可省略（省略时按空对象 {} 处理），提供时必须是 JSON 对象且序列化后不超过 2000 字符。</p>
 */
public record PetInteractionRequest(String type, String idempotencyKey, JsonNode payload) {

    public static final List<String> ALLOWED_TYPES = List.of(
            "sleep_with_blanket", "wake_up", "drag_drop", "fall_recover", "comfort", "reset_position");
    public static final int MIN_KEY_LENGTH = 8;
    public static final int MAX_KEY_LENGTH = 80;
    public static final int MAX_PAYLOAD_LENGTH = 2000;
    public static final Pattern KEY_PATTERN = Pattern.compile("^[A-Za-z0-9:_-]+$");

    /**
     * 从原始 JSON 解析并校验；payload 缺省/为 null 时返回 null（服务层按空对象处理）。
     */
    public static PetInteractionRequest from(JsonNode body) {
        JsonNode node = body != null && body.isObject() ? body : JsonNodeFactory.instance.objectNode();
        List<FieldErrorItem> errors = new ArrayList<>();

        String type = parseType(node, errors);
        String idempotencyKey = parseIdempotencyKey(node, errors);
        JsonNode payload = parsePayload(node, errors);

        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败", errors);
        }
        return new PetInteractionRequest(type, idempotencyKey, payload);
    }

    private static String parseType(JsonNode node, List<FieldErrorItem> errors) {
        JsonNode value = node.get("type");
        if (value == null || value.isNull()) {
            errors.add(new FieldErrorItem("type", "type 不能为空"));
            return null;
        }
        if (!value.isTextual()) {
            errors.add(new FieldErrorItem("type", "type 必须是字符串"));
            return null;
        }
        String type = value.asText();
        if (!ALLOWED_TYPES.contains(type)) {
            errors.add(new FieldErrorItem("type", "type 取值非法，允许值：" + String.join(", ", ALLOWED_TYPES)));
            return null;
        }
        return type;
    }

    private static String parseIdempotencyKey(JsonNode node, List<FieldErrorItem> errors) {
        JsonNode value = node.get("idempotencyKey");
        if (value == null || value.isNull()) {
            errors.add(new FieldErrorItem("idempotencyKey", "idempotencyKey 不能为空"));
            return null;
        }
        if (!value.isTextual()) {
            errors.add(new FieldErrorItem("idempotencyKey", "idempotencyKey 必须是字符串"));
            return null;
        }
        String key = value.asText();
        if (key.length() < MIN_KEY_LENGTH || key.length() > MAX_KEY_LENGTH) {
            errors.add(new FieldErrorItem("idempotencyKey", "idempotencyKey 长度必须在 8 到 80 个字符之间"));
            return null;
        }
        if (!KEY_PATTERN.matcher(key).matches()) {
            errors.add(new FieldErrorItem("idempotencyKey", "idempotencyKey 只能包含字母、数字、冒号、下划线和连字符"));
            return null;
        }
        return key;
    }

    private static JsonNode parsePayload(JsonNode node, List<FieldErrorItem> errors) {
        JsonNode value = node.get("payload");
        if (value == null || value.isNull()) {
            return null;
        }
        if (!value.isObject()) {
            errors.add(new FieldErrorItem("payload", "payload 必须是 JSON 对象"));
            return null;
        }
        if (value.toString().length() > MAX_PAYLOAD_LENGTH) {
            errors.add(new FieldErrorItem("payload", "payload 序列化后不能超过 2000 个字符"));
            return null;
        }
        return value;
    }
}
