package com.healthcheck.growth.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.growth.domain.FoodLibraryItem;
import com.healthcheck.growth.dto.FoodDtos;
import com.healthcheck.growth.mapper.FoodLibraryMapper;
import com.healthcheck.report.ModelCallException;
import com.healthcheck.report.ModelCallResult;
import com.healthcheck.report.ReportModelClient;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 通用食物营养库：管理员维护（手动录入 / 修改 / 停用），并可调用大模型检索食物营养成分草稿，
 * 管理员确认后入库。数据不绑定食堂菜品与班级，未来接入普通市民用户时可直接复用。
 */
@Service
@RequiredArgsConstructor
public class FoodLibraryService {

    public static final String LOOKUP_PROMPT_VERSION = "food-lookup-v1";

    static final String LOOKUP_PROMPT_TEMPLATE = """
            你是食物营养成分检索助手（提示词版本 {promptVersion}）。
            根据输入 items 中每个食物名称（中文常见食物或常见餐饮单品，含校内外食堂、餐馆、外卖与零食饮料），
            检索并给出每 100 克可食部分的营养成分参考值、常见份量、别名与过敏原。
            只输出 JSON 对象，字段必须且只能包含 items：
            {"items":[{"name":"原样复制输入名称","aliases":["别名1","别名2"],"category":"STAPLE","energyKcal100g":116.0,"proteinG100g":2.6,"fatG100g":0.3,"carbG100g":25.9,"sodiumMg100g":1.0,"defaultServingG":200,"servingLabel":"一碗","servings":[{"label":"碗","grams":200},{"label":"小碗","grams":150}],"allergens":["GLUTEN"],"allergenInfoComplete":true,"note":"数据口径说明，不超过80字"}]}
            约束：
            1. items 的数量与顺序必须与输入完全一致，name 必须原样复制输入 name。
            2. 所有数值必须为数字（不得为字符串）：energyKcal100g 为 0~900；proteinG100g、fatG100g、carbG100g 为 0~100；sodiumMg100g 为 0~20000（确实未知时可为 null）；defaultServingG 与 servings[].grams 为 1~2000 的整数。
            3. category 只能取 STAPLE、PROTEIN、VEGETABLE、FRUIT、DAIRY、DRINK、SNACK、MIXED、OTHER；allergens 只能从 NONE、EGG、SOY、PEANUT、GLUTEN、MILK、FISH、SHELLFISH、NUTS 中选取；不确定时 allergenInfoComplete 设为 false。
            4. aliases 最多 5 个、每个不超过 20 字；servings 最多 4 个、label 不超过 10 字；servingLabel 不超过 10 字；note 不超过 80 字。
            5. 仅检索营养数据：不得输出健康评价、治疗、减重、增肌、排毒或补剂建议，不得输出任何个人身份信息。
            6. 只输出纯 JSON，不要输出 Markdown 代码块或额外解释。
            """;

    private static final Set<String> ROOT_FIELDS = Set.of("items");
    private static final Set<String> ITEM_FIELDS = Set.of("name", "aliases", "category", "energyKcal100g",
            "proteinG100g", "fatG100g", "carbG100g", "sodiumMg100g", "defaultServingG", "servingLabel",
            "servings", "allergens", "allergenInfoComplete", "note");
    private static final Set<String> ITEM_REQUIRED_FIELDS = Set.of("name", "aliases", "category", "energyKcal100g",
            "proteinG100g", "fatG100g", "carbG100g", "defaultServingG", "servings", "allergens");
    private static final Set<String> ALLOWED_ALLERGENS = new LinkedHashSet<>();
    private static final Set<String> BANNED_NOTE_WORDS = Set.of("治疗", "治愈", "排毒", "减肥药", "节食", "代替药物", "停药", "诊断");
    private static final int MAX_SERVINGS = 4;
    private static final int MAX_ALIASES = 5;

    static {
        ALLOWED_ALLERGENS.add("NONE");
        ALLOWED_ALLERGENS.addAll(GrowthLabels.ALLERGEN_LABELS.keySet());
    }

    private final FoodLibraryMapper mapper;
    private final ReportModelClient modelClient;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final Clock clock;

    // ---------------- 查询
    public List<FoodDtos.FoodView> list(String keyword, String category) {
        String kw = keyword == null ? null : keyword.trim();
        if (kw != null && kw.length() > 30) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "搜索关键词不超过 30 个字符");
        }
        String cat = category == null || category.isBlank() ? null : category.trim().toUpperCase();
        if (cat != null && !GrowthLabels.FOOD_CATEGORY_LABELS.containsKey(cat)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "未知的食物类别：" + category);
        }
        return mapper.search(kw, cat, null).stream().map(this::toView).toList();
    }

    /**
     * 学生端「外出就餐」可浏览的启用食物：仅返回 enabled=true 的记录，支持关键词（名称或别名）与类别筛选，
     * 最多返回 120 条，避免一次拉取过多数据。调用方负责校验功能开关、角色与营养用途授权。
     */
    public List<FoodDtos.FoodView> listEnabled(String keyword, String category) {
        String kw = keyword == null ? null : keyword.trim();
        if (kw != null && kw.length() > 30) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "搜索关键词不超过 30 个字符");
        }
        if (kw != null && kw.isEmpty()) {
            kw = null;
        }
        String cat = category == null || category.isBlank() ? null : category.trim().toUpperCase();
        if (cat != null && !GrowthLabels.FOOD_CATEGORY_LABELS.containsKey(cat)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "未知的食物类别：" + category);
        }
        return mapper.search(kw, cat, true).stream().limit(120).map(this::toView).toList();
    }

    // ---------------- 新增 / 修改
    @Transactional
    public FoodDtos.FoodView create(SecurityUser actor, FoodDtos.FoodRequest request) {
        FoodLibraryItem item = validateAndBuild(request, null);
        if (mapper.findByName(item.getName()) != null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "食物名称已存在",
                    List.of(new FieldErrorItem("name", "食物营养库中已存在同名食物，请直接编辑或使用其他名称")));
        }
        String source = request.source() == null ? "ADMIN" : request.source().trim().toUpperCase();
        if (!"ADMIN".equals(source) && !"LLM".equals(source)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "食物来源仅支持 ADMIN 或 LLM");
        }
        if ("LLM".equals(source)) {
            String modelName = request.modelName() == null ? "" : request.modelName().trim();
            if (modelName.isEmpty() || modelName.length() > 80) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "大模型检索入库需记录模型名称（不超过 80 个字符）");
            }
            item.setModelName(modelName);
        } else {
            item.setModelName(null);
        }
        LocalDateTime now = LocalDateTime.now(clock);
        item.setSource(source);
        item.setEnabled(request.enabled() == null ? Boolean.TRUE : request.enabled());
        item.setCreatedAt(now);
        item.setUpdatedAt(now);
        mapper.insert(item);
        return toView(mapper.findById(item.getId()));
    }

    @Transactional
    public FoodDtos.FoodView update(SecurityUser actor, Long id, FoodDtos.FoodRequest request) {
        FoodLibraryItem existing = mapper.findById(id);
        if (existing == null) {
            throw ApiException.notFound("FOOD_NOT_FOUND", "食物不存在");
        }
        if (request == null || request.expectedLockVersion() == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少版本号（expectedLockVersion）");
        }
        if (!request.expectedLockVersion().equals(existing.getLockVersion())) {
            throw ApiException.conflict("LOCK_CONFLICT", "该食物已被其他管理员修改，请刷新后重试");
        }
        FoodLibraryItem item = validateAndBuild(request, existing);
        FoodLibraryItem sameName = mapper.findByName(item.getName());
        if (sameName != null && !sameName.getId().equals(id)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "食物名称已存在",
                    List.of(new FieldErrorItem("name", "食物营养库中已存在同名食物")));
        }
        item.setId(id);
        item.setSource(existing.getSource());
        item.setModelName(existing.getModelName());
        item.setEnabled(request.enabled() == null ? existing.getEnabled() : request.enabled());
        item.setUpdatedAt(LocalDateTime.now(clock));
        int updated = mapper.update(item, request.expectedLockVersion());
        if (updated == 0) {
            throw ApiException.conflict("LOCK_CONFLICT", "该食物已被其他管理员修改，请刷新后重试");
        }
        return toView(mapper.findById(id));
    }

    // ---------------- 大模型检索（只返回草稿，由管理员确认后入库）
    public FoodDtos.LlmLookupResponse llmLookup(FoodDtos.LlmLookupRequest request) {
        List<String> names = normalizeLookupNames(request);
        AppProperties.Model model = appProperties.getModel();
        if (!model.isExternalEnabled()) {
            throw ApiException.unprocessable("MODEL_UNAVAILABLE",
                    "外部大模型未启用（MODEL_EXTERNAL_ENABLED=false），请手动录入食物，或启用模型后再检索");
        }
        String fallbackModelName = model.getName() == null || model.getName().isBlank() ? "unconfigured-model" : model.getName();
        long start = System.nanoTime();
        try {
            ModelCallResult res = modelClient.generateWithMeta(
                    LOOKUP_PROMPT_TEMPLATE.replace("{promptVersion}", LOOKUP_PROMPT_VERSION), buildLookupPayload(names));
            long ms = Math.max(0, (System.nanoTime() - start) / 1_000_000L);
            String usedModel = res.modelName() == null || res.modelName().isBlank() ? fallbackModelName : res.modelName();
            ValidationResult validation = validateLookup(res.content(), names);
            if (!validation.valid()) {
                throw ApiException.unprocessable("MODEL_OUTPUT_INVALID",
                        "大模型返回结果未通过校验（" + validation.reason() + "：" + validation.detail() + "），请重试或手动录入");
            }
            return new FoodDtos.LlmLookupResponse(usedModel, res.provider(), ms, validation.items());
        } catch (ApiException ex) {
            throw ex;
        } catch (ModelCallException ex) {
            if ("EXTERNAL_DISABLED".equals(ex.getReason()) || "EXTERNAL_CONFIG_MISSING".equals(ex.getReason())) {
                throw ApiException.unprocessable("MODEL_UNAVAILABLE",
                        "外部大模型不可用（" + ex.getReason() + "），请手动录入食物，或检查模型配置后再检索");
            }
            throw ApiException.unprocessable("MODEL_CALL_FAILED",
                    "大模型检索失败" + (ex.getMessage() == null || ex.getMessage().isBlank() ? "" : "：" + ex.getMessage()));
        } catch (Exception ex) {
            throw ApiException.unprocessable("MODEL_CALL_FAILED",
                    "大模型检索异常：" + ex.getClass().getSimpleName());
        }
    }

    private List<String> normalizeLookupNames(FoodDtos.LlmLookupRequest request) {
        List<FieldErrorItem> errors = new ArrayList<>();
        List<String> names = new ArrayList<>();
        if (request == null || request.names() == null || request.names().isEmpty()) {
            errors.add(new FieldErrorItem("names", "请填写要检索的食物名称（1~5 个）"));
        } else {
            Set<String> distinct = new LinkedHashSet<>();
            for (String raw : request.names()) {
                if (raw == null) {
                    continue;
                }
                String name = raw.trim();
                if (name.isEmpty()) {
                    continue;
                }
                if (name.length() > 30) {
                    errors.add(new FieldErrorItem("names", "单个食物名称不超过 30 个字符"));
                    break;
                }
                if (!distinct.add(name)) {
                    errors.add(new FieldErrorItem("names", "检索的食物名称不能重复：" + name));
                    break;
                }
                names.add(name);
            }
            if (names.isEmpty() && errors.isEmpty()) {
                errors.add(new FieldErrorItem("names", "请填写要检索的食物名称（1~5 个）"));
            }
            if (names.size() > 5) {
                errors.add(new FieldErrorItem("names", "一次最多检索 5 个食物"));
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "食物检索请求不符合要求", errors);
        }
        return names;
    }

    private String buildLookupPayload(List<String> names) {
        ObjectNode root = objectMapper.createObjectNode();
        root.put("promptVersion", LOOKUP_PROMPT_VERSION);
        ArrayNode items = root.putArray("items");
        for (String name : names) {
            ObjectNode node = items.addObject();
            node.put("name", name);
        }
        try {
            return objectMapper.writeValueAsString(root);
        } catch (Exception ex) {
            throw new IllegalStateException("无法序列化食物检索模型输入", ex);
        }
    }

    public record ValidationResult(boolean valid, String reason, String detail, List<FoodDtos.FoodDraft> items) {
    }

    /** 严格校验大模型返回的食物营养草稿：字段白名单、条目数量/顺序/名称一致、枚举与数值范围。 */
    public ValidationResult validateLookup(String raw, List<String> names) {
        if (raw == null || raw.isBlank()) {
            return invalid("EMPTY_RESPONSE", "模型返回为空");
        }
        String text = raw.trim();
        if (text.startsWith("```")) {
            return invalid("NON_JSON", "模型输出包含 Markdown 代码块，要求纯 JSON");
        }
        JsonNode root;
        try {
            root = objectMapper.readTree(text);
        } catch (Exception ex) {
            return invalid("INVALID_JSON", "模型输出不是合法 JSON");
        }
        if (root == null || !root.isObject()) {
            return invalid("INVALID_JSON", "模型输出顶层必须是 JSON 对象");
        }
        Set<String> rootFields = fieldSet(root);
        for (String field : rootFields) {
            if (!ROOT_FIELDS.contains(field)) {
                return invalid("EXTRA_FIELD", "模型输出包含约定之外的字段：" + field);
            }
        }
        JsonNode arr = root.get("items");
        if (arr == null || !arr.isArray()) {
            return invalid("SCHEMA_MISMATCH", "模型输出缺少 items 数组");
        }
        if (arr.size() != names.size()) {
            return invalid("ITEM_COUNT_MISMATCH", "模型返回条目数 " + arr.size() + " 与输入 " + names.size() + " 不一致");
        }
        List<FoodDtos.FoodDraft> drafts = new ArrayList<>();
        for (int i = 0; i < arr.size(); i++) {
            JsonNode node = arr.get(i);
            String expectedName = names.get(i);
            if (node == null || !node.isObject()) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项不是 JSON 对象");
            }
            Set<String> fields = fieldSet(node);
            for (String field : fields) {
                if (!ITEM_FIELDS.contains(field)) {
                    return invalid("EXTRA_FIELD", "第 " + (i + 1) + " 项包含约定之外的字段：" + field);
                }
            }
            if (!fields.containsAll(ITEM_REQUIRED_FIELDS)) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项缺少必需字段");
            }
            JsonNode nameNode = node.get("name");
            if (!nameNode.isTextual() || !nameNode.asText().trim().equals(expectedName)) {
                return invalid("ITEM_NAME_MISMATCH", "第 " + (i + 1) + " 项名称与输入不一致");
            }
            String category = node.get("category").isTextual() ? node.get("category").asText().trim().toUpperCase() : null;
            if (category == null || !GrowthLabels.FOOD_CATEGORY_LABELS.containsKey(category)) {
                return invalid("INVALID_CATEGORY", "第 " + (i + 1) + " 项 category 不在允许范围内");
            }
            Double energy = readNumber(node.get("energyKcal100g"), 0, 900);
            Double protein = readNumber(node.get("proteinG100g"), 0, 100);
            Double fat = readNumber(node.get("fatG100g"), 0, 100);
            Double carb = readNumber(node.get("carbG100g"), 0, 100);
            if (energy == null || protein == null || fat == null || carb == null) {
                return invalid("OUT_OF_RANGE", "第 " + (i + 1) + " 项营养数值缺失、非数字或超出允许范围");
            }
            Double sodium = null;
            JsonNode sodiumNode = node.get("sodiumMg100g");
            if (sodiumNode != null && !sodiumNode.isNull()) {
                sodium = readNumber(sodiumNode, 0, 20000);
                if (sodium == null) {
                    return invalid("OUT_OF_RANGE", "第 " + (i + 1) + " 项 sodiumMg100g 非数字或超出 0~20000 范围");
                }
            }
            JsonNode defaultServing = node.get("defaultServingG");
            if (defaultServing == null || !defaultServing.isNumber() || !defaultServing.canConvertToInt()) {
                return invalid("INVALID_NUMBER", "第 " + (i + 1) + " 项 defaultServingG 必须为整数");
            }
            int servingG = defaultServing.asInt();
            if (servingG < 1 || servingG > 2000) {
                return invalid("OUT_OF_RANGE", "第 " + (i + 1) + " 项 defaultServingG 需在 1~2000 克之间");
            }
            List<String> aliases = readStringList(node.get("aliases"), MAX_ALIASES, 20);
            if (aliases == null) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项 aliases 必须为不超过 " + MAX_ALIASES + " 个字符串的数组");
            }
            List<String> allergens = readStringList(node.get("allergens"), 10, 20);
            if (allergens == null) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项 allergens 必须为字符串数组");
            }
            List<String> cleanAllergens = new ArrayList<>();
            for (String a : allergens) {
                String code = a.trim().toUpperCase();
                if (!ALLOWED_ALLERGENS.contains(code)) {
                    return invalid("INVALID_ALLERGEN", "第 " + (i + 1) + " 项过敏原不在允许范围内：" + a);
                }
                if (!"NONE".equals(code) && !cleanAllergens.contains(code)) {
                    cleanAllergens.add(code);
                }
            }
            if (cleanAllergens.isEmpty()) {
                cleanAllergens.add("NONE");
            }
            List<FoodDtos.ServingOption> servings = readServings(node.get("servings"));
            if (servings == null) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项 servings 格式不合规（最多 " + MAX_SERVINGS + " 个，label 不超过 10 字、grams 为 1~2000 整数）");
            }
            String servingLabel = "一份";
            if (node.has("servingLabel") && node.get("servingLabel").isTextual()) {
                String s = node.get("servingLabel").asText().trim();
                if (!s.isEmpty()) {
                    if (s.length() > 10) {
                        return invalid("OUT_OF_RANGE", "第 " + (i + 1) + " 项 servingLabel 不超过 10 个字");
                    }
                    servingLabel = s;
                }
            }
            boolean complete = true;
            if (node.has("allergenInfoComplete")) {
                if (!node.get("allergenInfoComplete").isBoolean()) {
                    return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项 allergenInfoComplete 必须为布尔值");
                }
                complete = node.get("allergenInfoComplete").asBoolean();
            }
            String note = "";
            if (node.has("note") && node.get("note").isTextual()) {
                note = node.get("note").asText().trim();
                if (note.length() > 80) {
                    return invalid("OUT_OF_RANGE", "第 " + (i + 1) + " 项 note 不超过 80 个字");
                }
                for (String banned : BANNED_NOTE_WORDS) {
                    if (note.contains(banned)) {
                        return invalid("BANNED_CONTENT", "第 " + (i + 1) + " 项 note 含不允许的表述：" + banned);
                    }
                }
            }
            drafts.add(new FoodDtos.FoodDraft(expectedName, aliases, category, dec(energy), dec(protein), dec(fat),
                    dec(carb), sodium == null ? null : dec(sodium), servingG, servingLabel, servings, cleanAllergens,
                    complete, note));
        }
        return new ValidationResult(true, null, null, drafts);
    }

    private static Set<String> fieldSet(JsonNode node) {
        Set<String> fields = new HashSet<>();
        Iterator<String> it = node.fieldNames();
        while (it.hasNext()) {
            fields.add(it.next());
        }
        return fields;
    }

    private static Double readNumber(JsonNode node, double min, double max) {
        if (node == null || !node.isNumber()) {
            return null;
        }
        double v = node.asDouble();
        if (!Double.isFinite(v) || v < min || v > max) {
            return null;
        }
        return v;
    }

    private static List<String> readStringList(JsonNode node, int maxSize, int maxLength) {
        if (node == null || !node.isArray() || node.size() > maxSize) {
            return null;
        }
        List<String> list = new ArrayList<>();
        for (JsonNode item : node) {
            if (item == null || !item.isTextual()) {
                return null;
            }
            String text = item.asText().trim();
            if (text.isEmpty() || text.length() > maxLength) {
                return null;
            }
            if (!list.contains(text)) {
                list.add(text);
            }
        }
        return list;
    }

    private static List<FoodDtos.ServingOption> readServings(JsonNode node) {
        if (node == null || !node.isArray() || node.size() > MAX_SERVINGS) {
            return null;
        }
        List<FoodDtos.ServingOption> list = new ArrayList<>();
        Set<String> labels = new HashSet<>();
        for (JsonNode s : node) {
            if (s == null || !s.isObject()) {
                return null;
            }
            JsonNode labelNode = s.get("label");
            JsonNode gramsNode = s.get("grams");
            if (labelNode == null || !labelNode.isTextual() || gramsNode == null || !gramsNode.isNumber()
                    || !gramsNode.canConvertToInt()) {
                return null;
            }
            String label = labelNode.asText().trim();
            int grams = gramsNode.asInt();
            if (label.isEmpty() || label.length() > 10 || grams < 1 || grams > 2000 || !labels.add(label)) {
                return null;
            }
            list.add(new FoodDtos.ServingOption(label, grams));
        }
        return list;
    }

    private static BigDecimal dec(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP);
    }

    private ValidationResult invalid(String reason, String detail) {
        return new ValidationResult(false, reason, detail, List.of());
    }

    // ---------------- 校验与实体构建
    private FoodLibraryItem validateAndBuild(FoodDtos.FoodRequest r, FoodLibraryItem existing) {
        List<FieldErrorItem> errors = new ArrayList<>();
        if (r == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少食物信息");
        }
        String name = r.name() == null ? "" : r.name().trim();
        if (name.isEmpty() || name.length() > 30) {
            errors.add(new FieldErrorItem("name", "食物名称必填，且不超过 30 个字符"));
        }
        String category = r.category() == null ? "" : r.category().trim().toUpperCase();
        if (!GrowthLabels.FOOD_CATEGORY_LABELS.containsKey(category)) {
            errors.add(new FieldErrorItem("category", "请选择有效的食物类别"));
        }
        BigDecimal energy = checkNutri(errors, "energyKcal100g", "每 100 克能量", r.energyKcal100g(), 900, true);
        BigDecimal protein = checkNutri(errors, "proteinG100g", "每 100 克蛋白质", r.proteinG100g(), 100, true);
        BigDecimal fat = checkNutri(errors, "fatG100g", "每 100 克脂肪", r.fatG100g(), 100, true);
        BigDecimal carb = checkNutri(errors, "carbG100g", "每 100 克碳水化合物", r.carbG100g(), 100, true);
        BigDecimal sodium = checkNutri(errors, "sodiumMg100g", "每 100 克钠", r.sodiumMg100g(), 20000, false);
        Integer defaultServingG = r.defaultServingG();
        if (defaultServingG == null || defaultServingG < 1 || defaultServingG > 2000) {
            errors.add(new FieldErrorItem("defaultServingG", "默认份量需为 1~2000 克之间的整数"));
        }
        String servingLabel = r.servingLabel() == null ? "" : r.servingLabel().trim();
        if (servingLabel.isEmpty()) {
            servingLabel = "一份";
        }
        if (servingLabel.length() > 10) {
            errors.add(new FieldErrorItem("servingLabel", "份量说明不超过 10 个字符"));
        }
        String aliases = normalizeAliases(r.aliases(), errors);
        String servingsJson = normalizeServings(r.servings(), errors);
        String allergens = normalizeAllergens(r.allergens(), errors);
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "食物营养信息不符合要求", errors);
        }
        FoodLibraryItem item = new FoodLibraryItem();
        if (existing != null) {
            item.setId(existing.getId());
        }
        item.setName(name);
        item.setAliases(aliases);
        item.setCategory(category);
        item.setEnergyKcal100g(energy);
        item.setProteinG100g(protein);
        item.setFatG100g(fat);
        item.setCarbG100g(carb);
        item.setSodiumMg100g(sodium);
        item.setDefaultServingG(defaultServingG);
        item.setServingLabel(servingLabel);
        item.setServingsJson(servingsJson);
        item.setAllergens(allergens);
        item.setAllergenInfoComplete(r.allergenInfoComplete() == null ? Boolean.TRUE : r.allergenInfoComplete());
        return item;
    }

    private BigDecimal checkNutri(List<FieldErrorItem> errors, String field, String label, BigDecimal value,
                                  int max, boolean required) {
        if (value == null) {
            if (required) {
                errors.add(new FieldErrorItem(field, label + "为必填项"));
            }
            return null;
        }
        if (value.signum() < 0 || value.compareTo(BigDecimal.valueOf(max)) > 0) {
            errors.add(new FieldErrorItem(field, label + "需为 0~" + max + " 之间的数值"));
            return null;
        }
        if (value.stripTrailingZeros().scale() > 2) {
            errors.add(new FieldErrorItem(field, label + "最多保留 2 位小数"));
            return null;
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }

    private String normalizeAliases(List<String> raw, List<FieldErrorItem> errors) {
        if (raw == null || raw.isEmpty()) {
            return null;
        }
        List<String> list = new ArrayList<>();
        for (String value : raw) {
            if (value == null) {
                continue;
            }
            for (String part : value.split("[,，、]")) {
                String alias = part.trim();
                if (alias.isEmpty()) {
                    continue;
                }
                if (alias.length() > 20) {
                    errors.add(new FieldErrorItem("aliases", "单个别名不超过 20 个字符"));
                    return null;
                }
                if (!list.contains(alias)) {
                    list.add(alias);
                }
            }
        }
        if (list.size() > MAX_ALIASES) {
            errors.add(new FieldErrorItem("aliases", "别名最多填写 " + MAX_ALIASES + " 个"));
            return null;
        }
        String joined = String.join(",", list);
        if (joined.length() > 300) {
            errors.add(new FieldErrorItem("aliases", "别名总长度不超过 300 个字符"));
            return null;
        }
        return list.isEmpty() ? null : joined;
    }

    private String normalizeServings(List<FoodDtos.ServingOption> raw, List<FieldErrorItem> errors) {
        if (raw == null || raw.isEmpty()) {
            return null;
        }
        if (raw.size() > MAX_SERVINGS) {
            errors.add(new FieldErrorItem("servings", "常见份量最多填写 " + MAX_SERVINGS + " 个"));
            return null;
        }
        List<FoodDtos.ServingOption> list = new ArrayList<>();
        Set<String> labels = new HashSet<>();
        for (FoodDtos.ServingOption s : raw) {
            if (s == null) {
                continue;
            }
            String label = s.label() == null ? "" : s.label().trim();
            if (label.isEmpty() || label.length() > 10) {
                errors.add(new FieldErrorItem("servings", "份量单位必填，且不超过 10 个字符"));
                return null;
            }
            if (s.grams() == null || s.grams() < 1 || s.grams() > 2000) {
                errors.add(new FieldErrorItem("servings", "份量克数需为 1~2000 之间的整数"));
                return null;
            }
            if (!labels.add(label)) {
                errors.add(new FieldErrorItem("servings", "份量单位不能重复：" + label));
                return null;
            }
            list.add(new FoodDtos.ServingOption(label, s.grams()));
        }
        try {
            String json = objectMapper.writeValueAsString(list);
            if (json.length() > 600) {
                errors.add(new FieldErrorItem("servings", "常见份量配置过长"));
                return null;
            }
            return json;
        } catch (Exception ex) {
            errors.add(new FieldErrorItem("servings", "常见份量格式不合规"));
            return null;
        }
    }

    private String normalizeAllergens(List<String> raw, List<FieldErrorItem> errors) {
        List<String> codes = new ArrayList<>();
        if (raw != null) {
            for (String value : raw) {
                if (value == null) {
                    continue;
                }
                for (String part : value.split("[,，、]")) {
                    String code = part.trim().toUpperCase();
                    if (code.isEmpty() || "NONE".equals(code)) {
                        continue;
                    }
                    if (!ALLOWED_ALLERGENS.contains(code)) {
                        errors.add(new FieldErrorItem("allergens", "未知的过敏原：" + part.trim()));
                        return "NONE";
                    }
                    if (!codes.contains(code)) {
                        codes.add(code);
                    }
                }
            }
        }
        return codes.isEmpty() ? "NONE" : String.join(",", codes);
    }

    // ---------------- 视图转换
    private FoodDtos.FoodView toView(FoodLibraryItem item) {
        List<String> aliases = splitCsv(item.getAliases());
        List<String> allergens = splitCsv(item.getAllergens());
        List<String> allergenLabels = allergens.stream()
                .filter(a -> !"NONE".equals(a))
                .map(a -> GrowthLabels.label(GrowthLabels.ALLERGEN_LABELS, a)).toList();
        return new FoodDtos.FoodView(item.getId(), item.getName(), aliases, item.getCategory(),
                GrowthLabels.label(GrowthLabels.FOOD_CATEGORY_LABELS, item.getCategory()),
                item.getEnergyKcal100g(), item.getProteinG100g(), item.getFatG100g(), item.getCarbG100g(),
                item.getSodiumMg100g(), item.getDefaultServingG(), item.getServingLabel(),
                parseServings(item.getServingsJson()), allergens, allergenLabels,
                Boolean.TRUE.equals(item.getAllergenInfoComplete()), item.getSource(),
                GrowthLabels.label(GrowthLabels.FOOD_SOURCE_LABELS, item.getSource()), item.getModelName(),
                Boolean.TRUE.equals(item.getEnabled()), item.getLockVersion(), item.getCreatedAt(), item.getUpdatedAt());
    }

    private List<FoodDtos.ServingOption> parseServings(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            JsonNode arr = objectMapper.readTree(json);
            List<FoodDtos.ServingOption> list = new ArrayList<>();
            if (arr != null && arr.isArray()) {
                for (JsonNode node : arr) {
                    if (node != null && node.isObject() && node.hasNonNull("label") && node.hasNonNull("grams")) {
                        list.add(new FoodDtos.ServingOption(node.get("label").asText(), node.get("grams").asInt()));
                    }
                }
            }
            return list;
        } catch (Exception ex) {
            return List.of();
        }
    }

    static List<String> splitCsv(String raw) {
        List<String> list = new ArrayList<>();
        if (raw == null) {
            return list;
        }
        for (String part : raw.split("[,，]")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty() && !list.contains(trimmed)) {
                list.add(trimmed);
            }
        }
        return list;
    }
}