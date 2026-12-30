package com.healthcheck.dto;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;

import java.util.ArrayList;
import java.util.List;

/**
 * 桌宠状态保存请求（POST /api/pet/state）。
 * <p>字段类型严格校验：x/y/scale 必须是 JSON 数值，sleeping/blanket.unlocked/blanket.visible 必须是 JSON 布尔值
 * （字符串 "true"/数字 1 等一律拒绝）；未知字段忽略。所有校验错误汇总为 422 VALIDATION_ERROR，
 * fieldErrors 使用精确字段名（x、y、state、facing、sleeping、scale、blanket.x、viewpointWidth 等）。</p>
 */
public record PetStateRequest(
        double x,
        double y,
        String state,
        String facing,
        boolean sleeping,
        double scale,
        PetBlanketRequest blanket,
        Integer viewportWidth,
        Integer viewportHeight) {

    public static final double DEFAULT_X = 1120.0;
    public static final double DEFAULT_Y = 620.0;
    public static final String DEFAULT_STATE = "idle";
    public static final String DEFAULT_FACING = "right";
    public static final boolean DEFAULT_SLEEPING = false;
    public static final double DEFAULT_SCALE = 1.0;
    public static final double DEFAULT_BLANKET_X = 1040.0;
    public static final double DEFAULT_BLANKET_Y = 620.0;
    public static final boolean DEFAULT_BLANKET_UNLOCKED = true;
    public static final boolean DEFAULT_BLANKET_VISIBLE = true;

    public static final double MIN_COORDINATE = 0.0;
    public static final double MAX_COORDINATE = 4096.0;
    public static final int MIN_VIEWPORT = 1;
    public static final int MAX_VIEWPORT = 8192;
    public static final double MIN_SCALE = 0.5;
    public static final double MAX_SCALE = 2.0;

    public static final List<String> ALLOWED_STATES = List.of(
            "idle", "walk", "run", "thinking", "happy", "grabbed", "falling", "impact_fall",
            "recover", "seek_blanket", "grab_blanket", "cover_blanket", "sleeping_loop", "wake_up",
            "greet_chat", "think_analyze", "emotions_happy", "emotions_negative", "exhausted_hydrate");
    public static final List<String> ALLOWED_FACINGS = List.of("left", "right");

    /**
     * 从原始 JSON 解析并校验；任何字段非法都会在收集完全部错误后抛出 422。
     */
    public static PetStateRequest from(JsonNode body) {
        JsonNode node = body != null && body.isObject() ? body : JsonNodeFactory.instance.objectNode();
        List<FieldErrorItem> errors = new ArrayList<>();

        Integer viewportWidth = parseViewport(node, "viewportWidth", errors);
        Integer viewportHeight = parseViewport(node, "viewportHeight", errors);
        Double x = parseCoordinate(node, "x", "x", viewportWidth, "viewportWidth", errors);
        Double y = parseCoordinate(node, "y", "y", viewportHeight, "viewportHeight", errors);
        String state = parseState(node, errors);
        String facing = parseFacing(node, errors);
        Boolean sleeping = parseSleeping(node, errors);
        Double scale = parseScale(node, errors);
        PetBlanketRequest blanket = parseBlanket(node, viewportWidth, viewportHeight, errors);

        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败", errors);
        }
        return new PetStateRequest(x, y, state, facing, sleeping, scale, blanket, viewportWidth, viewportHeight);
    }

    private static Integer parseViewport(JsonNode node, String field, List<FieldErrorItem> errors) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) {
            return null;
        }
        if (!value.isNumber()) {
            errors.add(new FieldErrorItem(field, field + " 必须是 1 到 8192 的整数"));
            return null;
        }
        double raw = value.doubleValue();
        if (!Double.isFinite(raw) || raw != Math.rint(raw) || raw < MIN_VIEWPORT || raw > MAX_VIEWPORT) {
            errors.add(new FieldErrorItem(field, field + " 必须是 1 到 8192 的整数"));
            return null;
        }
        return (int) raw;
    }

    private static Double parseCoordinate(JsonNode node, String field, String errorField, Integer viewport,
                                          String viewportField, List<FieldErrorItem> errors) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) {
            errors.add(new FieldErrorItem(errorField, errorField + " 不能为空"));
            return null;
        }
        if (!value.isNumber()) {
            errors.add(new FieldErrorItem(errorField, errorField + " 必须是数值"));
            return null;
        }
        double coordinate = value.doubleValue();
        if (!Double.isFinite(coordinate) || coordinate < MIN_COORDINATE || coordinate > MAX_COORDINATE) {
            errors.add(new FieldErrorItem(errorField, errorField + " 必须在 0 到 4096 之间"));
            return null;
        }
        if (viewport != null && coordinate > viewport) {
            errors.add(new FieldErrorItem(errorField, errorField + " 不能超过 " + viewportField + "（" + viewport + "）"));
            return null;
        }
        return coordinate;
    }

    private static String parseState(JsonNode node, List<FieldErrorItem> errors) {
        JsonNode value = node.get("state");
        if (value == null || value.isNull()) {
            errors.add(new FieldErrorItem("state", "state 不能为空"));
            return null;
        }
        if (!value.isTextual()) {
            errors.add(new FieldErrorItem("state", "state 必须是字符串"));
            return null;
        }
        String state = value.asText();
        if (!ALLOWED_STATES.contains(state)) {
            errors.add(new FieldErrorItem("state", "state 取值非法，允许值：" + String.join(", ", ALLOWED_STATES)));
            return null;
        }
        return state;
    }

    private static String parseFacing(JsonNode node, List<FieldErrorItem> errors) {
        JsonNode value = node.get("facing");
        if (value == null || value.isNull()) {
            errors.add(new FieldErrorItem("facing", "facing 不能为空"));
            return null;
        }
        if (!value.isTextual()) {
            errors.add(new FieldErrorItem("facing", "facing 必须是字符串"));
            return null;
        }
        String facing = value.asText();
        if (!ALLOWED_FACINGS.contains(facing)) {
            errors.add(new FieldErrorItem("facing", "facing 只能是 left 或 right"));
            return null;
        }
        return facing;
    }

    private static Boolean parseSleeping(JsonNode node, List<FieldErrorItem> errors) {
        JsonNode value = node.get("sleeping");
        if (value == null || value.isNull()) {
            errors.add(new FieldErrorItem("sleeping", "sleeping 不能为空"));
            return null;
        }
        if (!value.isBoolean()) {
            errors.add(new FieldErrorItem("sleeping", "sleeping 必须是布尔值"));
            return null;
        }
        return value.booleanValue();
    }

    private static Double parseScale(JsonNode node, List<FieldErrorItem> errors) {
        JsonNode value = node.get("scale");
        if (value == null || value.isNull()) {
            return DEFAULT_SCALE;
        }
        if (!value.isNumber()) {
            errors.add(new FieldErrorItem("scale", "scale 必须是数值"));
            return null;
        }
        double scale = value.doubleValue();
        if (!Double.isFinite(scale) || scale < MIN_SCALE || scale > MAX_SCALE) {
            errors.add(new FieldErrorItem("scale", "scale 必须在 0.5 到 2.0 之间"));
            return null;
        }
        return scale;
    }

    private static PetBlanketRequest parseBlanket(JsonNode node, Integer viewportWidth, Integer viewportHeight,
                                                  List<FieldErrorItem> errors) {
        JsonNode value = node.get("blanket");
        if (value == null || value.isNull()) {
            return null;
        }
        if (!value.isObject()) {
            errors.add(new FieldErrorItem("blanket", "blanket 必须是对象"));
            return null;
        }
        Double blanketX = parseCoordinate(value, "x", "blanket.x", viewportWidth, "viewportWidth", errors);
        Double blanketY = parseCoordinate(value, "y", "blanket.y", viewportHeight, "viewportHeight", errors);
        Boolean unlocked = parseBoolean(value, "unlocked", "blanket.unlocked", errors);
        Boolean visible = parseBoolean(value, "visible", "blanket.visible", errors);
        if (blanketX == null || blanketY == null || unlocked == null || visible == null) {
            return null;
        }
        return new PetBlanketRequest(blanketX, blanketY, unlocked, visible);
    }

    private static Boolean parseBoolean(JsonNode node, String field, String errorField, List<FieldErrorItem> errors) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) {
            errors.add(new FieldErrorItem(errorField, errorField + " 不能为空"));
            return null;
        }
        if (!value.isBoolean()) {
            errors.add(new FieldErrorItem(errorField, errorField + " 必须是布尔值"));
            return null;
        }
        return value.booleanValue();
    }
}
