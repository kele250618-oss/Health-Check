package com.healthcheck.growth.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.config.AppProperties;
import com.healthcheck.growth.domain.FoodLibraryItem;
import com.healthcheck.report.ModelCallException;
import com.healthcheck.report.ModelCallResult;
import com.healthcheck.report.ReportModelClient;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 食物营养查询器：按「菜品档案（每份） → 后台食物营养库（每 100 克折算份量） → 大模型估算」顺序取数，
 * 不在代码里写死任何食物数据。模型输出需通过字段白名单、条目数量/名称一致性与数值范围校验；
 * 三层都未命中的食物明确标记为未收录，不猜测数值、不计入合计。
 */
public final class NutritionEstimator {

    public static final String PROMPT_VERSION = "nutrition-estimate-v2";

    public static final String PROMPT_TEMPLATE = """
            你是食物营养估算助手（提示词版本 {promptVersion}）。
            根据输入的每项食物（name，可能附带份量 grams（克）或说明 hint），估算该项食物在该份量下（未注明份量时按常见一人份）的营养成分。
            只输出如下 JSON，字段必须且只能包含 items：
            {"items":[{"name":"原样复制输入 name","energyKcal":232.0,"proteinG":5.2,"fatG":0.6,"carbG":51.8,"sodiumMg":2.0}]}
            约束：
            1. items 的数量与顺序必须与输入完全一致，name 必须原样复制输入 name。
            2. 数值为非负数字（不得为字符串）：energyKcal 为 0~3000（千卡），proteinG、fatG、carbG 为 0~300（克），sodiumMg 为 0~20000（毫克，确实未知时可为 null），保留 1 位小数。
            3. 仅做估算：不得输出健康评价、节食、减重、增肌或补剂建议，不得添加说明文字。
            4. 只输出纯 JSON，不要输出 Markdown 代码块。
            """;

    private static final double MAX_ENERGY_KCAL = 3000.0;
    private static final double MAX_MACRO_G = 300.0;
    private static final double MAX_SODIUM_MG = 20000.0;
    private static final Set<String> ITEM_FIELDS = Set.of("name", "energyKcal", "proteinG", "fatG", "carbG", "sodiumMg");
    private static final Set<String> ITEM_REQUIRED_FIELDS = Set.of("name", "energyKcal", "proteinG", "fatG", "carbG");

    private static final Pattern GRAM_PATTERN = Pattern.compile("([0-9]+(?:\\.[0-9]+)?)\\s*(千克|公斤|kg|KG|克|g|G|毫升|ml|mL|ML)");
    private static final String[] UNITS = {"小碗", "大碗", "小份", "大份", "小杯", "大杯", "碗", "盘", "份", "个", "只", "根", "片",
            "块", "杯", "瓶", "罐", "盒", "袋", "包", "串", "条", "勺", "套", "桶", "笼", "张"};

    /** 由调用方提供的食物营养库数据源（生产环境为 FoodLibraryMapper.listEnabled，测试可传假数据）。 */
    @FunctionalInterface
    public interface EnabledFoodProvider {
        List<FoodLibraryItem> listEnabled();
    }

    /** 菜品档案中维护的每份营养成分（来自己点选的食堂供应）。 */
    public record ArchiveNutrition(Integer servingSizeG, Double energyKcal, Double proteinG, Double fatG,
                                   Double carbG, Double sodiumMg) {
        public boolean complete() {
            return energyKcal != null && proteinG != null && fatG != null && carbG != null;
        }
    }

    /**
     * 待查询的食物输入：name 为展示名 / 用户原文，hint 为可选说明，dishCode 仅食堂菜品有值，archive 为菜品档案营养；
     * allergens 为过敏原编码（来自菜品档案或后台食物营养库），allergenInfoComplete 表示过敏原信息是否完整。
     * 自由输入文本在匹配到食物营养库前过敏原未知。
     */
    public record FoodInput(String name, String hint, String dishCode, ArchiveNutrition archive,
                            List<String> allergens, boolean allergenInfoComplete) {
        public FoodInput {
            allergens = allergens == null ? List.of() : List.copyOf(allergens);
        }

        public FoodInput(String name, String hint, String dishCode, ArchiveNutrition archive) {
            this(name, hint, dishCode, archive, List.of(), false);
        }

        public FoodInput(String name, String hint, String dishCode) {
            this(name, hint, dishCode, null, List.of(), false);
        }
    }

    /**
     * 单条查询结果。过敏原只来自菜品档案与后台食物营养库；大模型估算与未收录项不判断过敏原，
     * allergenInfoComplete 恒为 false。
     */
    public record EstimateItem(String name, String matchedName, Double grams, Double energyKcal, Double proteinG,
                               Double fatG, Double carbG, Double sodiumMg, boolean known, String source,
                               List<String> allergens, boolean allergenInfoComplete) {
        public EstimateItem {
            allergens = allergens == null ? List.of() : List.copyOf(allergens);
        }
    }

    public record EstimateResult(List<EstimateItem> items, double totalEnergyKcal, double totalProteinG,
                                 double totalFatG, double totalCarbG, Double totalSodiumMg, String source,
                                 String modelName, String fallbackReason, String fallbackDetail, int durationMs,
                                 String promptVersion, String routeNote) {
    }

    /** 模型成功返回的单条估算（仅内部使用）。 */
    public record ModelItem(String name, double energyKcal, double proteinG, double fatG, double carbG, Double sodiumMg) {
    }

    public record ValidationResult(boolean valid, String reason, String detail, List<ModelItem> items) {
    }

    public record ParsedFood(String cleanName, Double explicitGrams, String unitLabel, double count) {
    }

    private final ReportModelClient modelClient;
    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final EnabledFoodProvider foodProvider;

    public NutritionEstimator(ReportModelClient modelClient, AppProperties appProperties, ObjectMapper objectMapper,
                              EnabledFoodProvider foodProvider) {
        this.modelClient = modelClient;
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.foodProvider = foodProvider;
    }

    public EstimateResult estimate(List<FoodInput> inputs) {
        List<FoodLibraryItem> library = loadLibrary();
        EstimateItem[] out = new EstimateItem[inputs.size()];
        List<Integer> needModel = new ArrayList<>();
        ParsedFood[] parsedArr = new ParsedFood[inputs.size()];
        for (int i = 0; i < inputs.size(); i++) {
            FoodInput input = inputs.get(i);
            ArchiveNutrition archive = input.archive();
            if (archive != null && archive.complete()) {
                out[i] = new EstimateItem(input.name(), input.name(), grams(archive.servingSizeG()),
                        round1(archive.energyKcal()), round1(archive.proteinG()), round1(archive.fatG()),
                        round1(archive.carbG()), archive.sodiumMg() == null ? null : round1(archive.sodiumMg()),
                        true, "DISH", input.allergens(), input.allergenInfoComplete());
                continue;
            }
            ParsedFood parsed = parse(input.name());
            parsedArr[i] = parsed;
            FoodLibraryItem matched = match(library, parsed.cleanName());
            if (matched != null) {
                double grams = resolveGrams(matched, parsed);
                out[i] = fromLibrary(input.name(), matched, grams);
            } else {
                needModel.add(i);
            }
        }
        if (needModel.isEmpty()) {
            return buildResult(out, null, null, null, null, 0, null);
        }
        AppProperties.Model model = appProperties.getModel();
        String configuredModelName = safeModelName(model);
        if (!model.isExternalEnabled()) {
            markUnknown(out, inputs, needModel);
            return buildResult(out, null, "EXTERNAL_DISABLED",
                    "外部模型未启用（配置模型：" + configuredModelName + "），食物营养库未收录的食物不给出估算值。",
                    null, 0, null);
        }
        long start = System.nanoTime();
        try {
            ModelCallResult res = modelClient.generateWithMeta(
                    PROMPT_TEMPLATE.replace("{promptVersion}", PROMPT_VERSION),
                    buildPayload(inputs, parsedArr, needModel));
            int ms = elapsedMs(start);
            String usedModel = res.modelName() == null || res.modelName().isBlank() ? configuredModelName : res.modelName();
            List<FoodInput> modelInputs = new ArrayList<>();
            for (Integer idx : needModel) {
                modelInputs.add(inputs.get(idx));
            }
            ValidationResult result = validate(res.content(), modelInputs);
            if (!result.valid()) {
                markUnknown(out, inputs, needModel);
                return buildResult(out, usedModel, result.reason(),
                        "模型 " + usedModel + " 输出未通过校验：" + result.detail(), null, ms, null);
            }
            for (int k = 0; k < needModel.size(); k++) {
                int idx = needModel.get(k);
                ModelItem mi = result.items().get(k);
                ParsedFood pf = parsedArr[idx];
                out[idx] = new EstimateItem(inputs.get(idx).name(), null,
                        pf == null ? null : grams(pf.explicitGrams()), round1(mi.energyKcal()), round1(mi.proteinG()),
                        round1(mi.fatG()), round1(mi.carbG()), mi.sodiumMg() == null ? null : round1(mi.sodiumMg()),
                        true, "MODEL", List.of(), false);
            }
            String routeNote = routeNote(res, usedModel, configuredModelName);
            return buildResult(out, usedModel, null, null, routeNote, ms, PROMPT_VERSION);
        } catch (ModelCallException ex) {
            markUnknown(out, inputs, needModel);
            return buildResult(out, null, ex.getReason(), failureDetail(configuredModelName, ex), null,
                    elapsedMs(start), null);
        } catch (Exception ex) {
            markUnknown(out, inputs, needModel);
            return buildResult(out, null, "MODEL_ERROR",
                    "模型 " + configuredModelName + " 调用异常：" + ex.getClass().getSimpleName(), null,
                    elapsedMs(start), null);
        }
    }

    private List<FoodLibraryItem> loadLibrary() {
        List<FoodLibraryItem> list = foodProvider.listEnabled();
        return list == null ? List.of() : list;
    }

    private void markUnknown(EstimateItem[] out, List<FoodInput> inputs, List<Integer> needModel) {
        for (Integer idx : needModel) {
            if (out[idx] == null) {
                out[idx] = new EstimateItem(inputs.get(idx).name(), null, null, null, null, null, null, null, false, "UNKNOWN",
                        List.of(), false);
            }
        }
    }

    private EstimateResult buildResult(EstimateItem[] out, String modelName, String fallbackReason,
                                       String fallbackDetail, String routeNote, int durationMs, String promptVersion) {
        List<EstimateItem> items = new ArrayList<>();
        double energy = 0;
        double protein = 0;
        double fat = 0;
        double carb = 0;
        double sodium = 0;
        boolean anySodium = false;
        boolean anyModel = false;
        boolean anyKnown = false;
        for (EstimateItem item : out) {
            EstimateItem value = item == null
                    ? new EstimateItem("", null, null, null, null, null, null, null, false, "UNKNOWN", List.of(), false) : item;
            items.add(value);
            if (value.known()) {
                anyKnown = true;
                if ("MODEL".equals(value.source())) {
                    anyModel = true;
                }
                energy += value.energyKcal() == null ? 0 : value.energyKcal();
                protein += value.proteinG() == null ? 0 : value.proteinG();
                fat += value.fatG() == null ? 0 : value.fatG();
                carb += value.carbG() == null ? 0 : value.carbG();
                if (value.sodiumMg() != null) {
                    sodium += value.sodiumMg();
                    anySodium = true;
                }
            }
        }
        String source = anyModel ? "MODEL" : anyKnown ? "LIBRARY" : "UNKNOWN";
        return new EstimateResult(items, round1(energy), round1(protein), round1(fat), round1(carb),
                anySodium ? round1(sodium) : null, source, modelName, fallbackReason, fallbackDetail, durationMs,
                promptVersion == null ? PROMPT_VERSION : promptVersion, routeNote);
    }

    private EstimateItem fromLibrary(String inputName, FoodLibraryItem food, double grams) {
        double factor = grams / 100.0;
        return new EstimateItem(inputName, food.getName(), grams(grams),
                round1(bd(food.getEnergyKcal100g()) * factor), round1(bd(food.getProteinG100g()) * factor),
                round1(bd(food.getFatG100g()) * factor), round1(bd(food.getCarbG100g()) * factor),
                food.getSodiumMg100g() == null ? null : round1(bd(food.getSodiumMg100g()) * factor),
                true, "LIBRARY", splitAllergens(food.getAllergens()),
                Boolean.TRUE.equals(food.getAllergenInfoComplete()));
    }

    /** 拆分逗号/顿号分隔的过敏原编码，去掉占位的 NONE 并去重保序。 */
    public static List<String> splitAllergens(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        Set<String> out = new java.util.LinkedHashSet<>();
        for (String part : raw.split("[,，;；、\\s]+")) {
            String code = part.trim().toUpperCase(Locale.ROOT);
            if (!code.isEmpty() && !"NONE".equals(code)) {
                out.add(code);
            }
        }
        return List.copyOf(out);
    }

    private static double bd(java.math.BigDecimal value) {
        return value == null ? 0 : value.doubleValue();
    }

    private String routeNote(ModelCallResult res, String usedModel, String configuredModelName) {
        String providerSuffix = res.provider() == null || res.provider().isBlank() ? "" : "（" + res.provider() + "）";
        if (res.manual()) {
            return "已手动切换至模型 " + usedModel + providerSuffix + "，本次仅使用该模型，不自动切换备用模型。";
        }
        if (!usedModel.equals(configuredModelName)) {
            return "主模型 " + configuredModelName + " 调用失败，已自动切换至备用模型 " + usedModel + providerSuffix + "。";
        }
        return null;
    }

    private String failureDetail(String modelName, ModelCallException ex) {
        String msg = ex.getMessage();
        if (msg == null || msg.isBlank()) {
            return "模型 " + modelName + " 调用失败（原因：" + ex.getReason() + "）";
        }
        return msg.startsWith("模型 ") ? msg : "模型 " + modelName + " 调用失败：" + msg;
    }

    // ---------------- 模型输入与输出校验
    public String buildPayload(List<FoodInput> inputs, ParsedFood[] parsedArr, List<Integer> indexes) {
        ObjectNode root = objectMapper.createObjectNode();
        root.put("promptVersion", PROMPT_VERSION);
        ArrayNode items = root.putArray("items");
        for (Integer idx : indexes) {
            FoodInput input = inputs.get(idx);
            ObjectNode node = items.addObject();
            node.put("name", input.name());
            if (input.hint() != null && !input.hint().isBlank()) {
                node.put("hint", input.hint());
            }
            if (parsedArr != null && parsedArr[idx] != null && parsedArr[idx].explicitGrams() != null) {
                node.put("grams", round1(parsedArr[idx].explicitGrams()));
            }
        }
        try {
            return objectMapper.writeValueAsString(root);
        } catch (Exception ex) {
            throw new IllegalStateException("无法序列化营养估算模型输入", ex);
        }
    }

    /** 严格校验模型输出：顶层只能有 items；条目数量、顺序、name 与输入一致；数值类型与范围合规。 */
    public ValidationResult validate(String raw, List<FoodInput> inputs) {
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
        Set<String> fields = fieldSet(root);
        for (String field : fields) {
            if (!"items".equals(field)) {
                return invalid("EXTRA_FIELD", "模型输出包含约定之外的字段：" + field);
            }
        }
        if (!fields.contains("items")) {
            return invalid("SCHEMA_MISMATCH", "模型输出缺少必需字段：items");
        }
        JsonNode arr = root.get("items");
        if (!arr.isArray()) {
            return invalid("SCHEMA_MISMATCH", "模型输出 items 必须为数组");
        }
        if (arr.size() != inputs.size()) {
            return invalid("ITEM_COUNT_MISMATCH", "模型返回条目数 " + arr.size() + " 与输入 " + inputs.size() + " 不一致");
        }
        List<ModelItem> items = new ArrayList<>();
        for (int i = 0; i < arr.size(); i++) {
            JsonNode node = arr.get(i);
            FoodInput input = inputs.get(i);
            if (node == null || !node.isObject()) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项不是 JSON 对象");
            }
            Set<String> itemFields = fieldSet(node);
            for (String field : itemFields) {
                if (!ITEM_FIELDS.contains(field)) {
                    return invalid("EXTRA_FIELD", "第 " + (i + 1) + " 项包含约定之外的字段：" + field);
                }
            }
            if (!itemFields.containsAll(ITEM_REQUIRED_FIELDS)) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项缺少 name / energyKcal / proteinG / fatG / carbG");
            }
            JsonNode nameNode = node.get("name");
            if (!nameNode.isTextual()) {
                return invalid("SCHEMA_MISMATCH", "第 " + (i + 1) + " 项 name 必须为字符串");
            }
            if (!nameNode.asText().trim().equals(input.name())) {
                return invalid("ITEM_NAME_MISMATCH", "第 " + (i + 1) + " 项名称与输入不一致：" + nameNode.asText());
            }
            Double energy = readNumber(node.get("energyKcal"), MAX_ENERGY_KCAL);
            Double protein = readNumber(node.get("proteinG"), MAX_MACRO_G);
            Double fat = readNumber(node.get("fatG"), MAX_MACRO_G);
            Double carb = readNumber(node.get("carbG"), MAX_MACRO_G);
            if (!isNumeric(node.get("energyKcal")) || !isNumeric(node.get("proteinG"))
                    || !isNumeric(node.get("fatG")) || !isNumeric(node.get("carbG"))) {
                return invalid("INVALID_NUMBER", "第 " + (i + 1) + " 项 energyKcal / proteinG / fatG / carbG 必须为数字");
            }
            if (energy == null || protein == null || fat == null || carb == null) {
                return invalid("OUT_OF_RANGE", "第 " + (i + 1) + " 项营养数值超出允许范围");
            }
            Double sodium = null;
            JsonNode sodiumNode = node.get("sodiumMg");
            if (sodiumNode != null && !sodiumNode.isNull()) {
                if (!sodiumNode.isNumber()) {
                    return invalid("INVALID_NUMBER", "第 " + (i + 1) + " 项 sodiumMg 必须为数字或 null");
                }
                sodium = readNumber(sodiumNode, MAX_SODIUM_MG);
                if (sodium == null) {
                    return invalid("OUT_OF_RANGE", "第 " + (i + 1) + " 项 sodiumMg 超出 0~" + (int) MAX_SODIUM_MG + " 毫克范围");
                }
            }
            items.add(new ModelItem(input.name(), round1(energy), round1(protein), round1(fat), round1(carb),
                    sodium == null ? null : round1(sodium)));
        }
        return new ValidationResult(true, null, null, items);
    }

    private static Set<String> fieldSet(JsonNode node) {
        Set<String> fields = new HashSet<>();
        Iterator<String> it = node.fieldNames();
        while (it.hasNext()) {
            fields.add(it.next());
        }
        return fields;
    }

    private static boolean isNumeric(JsonNode node) {
        return node != null && node.isNumber();
    }

    private static Double readNumber(JsonNode node, double max) {
        if (node == null || !node.isNumber()) {
            return null;
        }
        double v = node.asDouble();
        if (!Double.isFinite(v) || v < 0 || v > max) {
            return null;
        }
        return v;
    }

    // ---------------- 自由文本解析与食物营养库匹配
    public static ParsedFood parse(String raw) {
        String text = raw == null ? "" : raw.trim();
        Double explicitGrams = null;
        String unitLabel = null;
        double count = 1;
        Matcher gm = GRAM_PATTERN.matcher(text);
        if (gm.find()) {
            double value = Double.parseDouble(gm.group(1));
            String unit = gm.group(2).toLowerCase(Locale.ROOT);
            explicitGrams = ("kg".equals(unit) || "千克".equals(unit) || "公斤".equals(unit)) ? value * 1000 : value;
            text = (text.substring(0, gm.start()) + " " + text.substring(gm.end())).trim();
        } else {
            for (String unit : UNITS) {
                Pattern p = Pattern.compile("([0-9]+(?:\\.[0-9]+)?|[半一二两三四五六七八九十]+)?\\s*" + Pattern.quote(unit));
                Matcher um = p.matcher(text);
                if (um.find()) {
                    String rawCount = um.group(1);
                    count = rawCount == null || rawCount.isBlank() ? 1 : parseCount(rawCount);
                    unitLabel = unit;
                    text = (text.substring(0, um.start()) + " " + text.substring(um.end())).trim();
                    break;
                }
            }
        }
        String clean = text.replaceAll("[\\s,，、;；。.]+", "");
        return new ParsedFood(clean, explicitGrams, unitLabel, count);
    }

    private static double parseCount(String raw) {
        String s = raw.trim();
        if (s.matches("[0-9]+(?:\\.[0-9]+)?")) {
            try {
                return Double.parseDouble(s);
            } catch (NumberFormatException ex) {
                return 1;
            }
        }
        return parseChineseNumber(s);
    }

    private static double parseChineseNumber(String s) {
        String digits = "零一二三四五六七八九";
        String text = s.trim().replace("两", "二").replace("俩", "二");
        if ("半".equals(text)) {
            return 0.5;
        }
        if (text.contains("十")) {
            String[] parts = text.split("十", -1);
            int tens = parts[0].isEmpty() ? 1 : digits.indexOf(parts[0].charAt(parts[0].length() - 1));
            int ones = parts.length > 1 && !parts[1].isEmpty() ? digits.indexOf(parts[1].charAt(parts[1].length() - 1)) : 0;
            return (tens < 0 ? 1 : tens) * 10 + Math.max(0, ones);
        }
        int idx = digits.indexOf(text.charAt(text.length() - 1));
        return idx < 0 ? 1 : idx;
    }

    private double resolveGrams(FoodLibraryItem food, ParsedFood parsed) {
        if (parsed.explicitGrams() != null) {
            return parsed.explicitGrams();
        }
        double base = food.getDefaultServingG() == null ? 100 : food.getDefaultServingG();
        if (parsed.unitLabel() != null) {
            Integer grams = servingGrams(food, parsed.unitLabel());
            return (grams == null ? base : grams) * parsed.count();
        }
        return base;
    }

    private Integer servingGrams(FoodLibraryItem food, String unitLabel) {
        String json = food.getServingsJson();
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            JsonNode arr = objectMapper.readTree(json);
            if (arr != null && arr.isArray()) {
                for (JsonNode node : arr) {
                    if (node != null && node.isObject() && node.hasNonNull("label") && node.hasNonNull("grams")
                            && unitLabel.equals(node.get("label").asText().trim())) {
                        return node.get("grams").asInt();
                    }
                }
            }
        } catch (Exception ignored) {
            // 份量 JSON 异常时退回默认份量
        }
        return null;
    }

    private FoodLibraryItem match(List<FoodLibraryItem> library, String cleanName) {
        if (cleanName == null || cleanName.isEmpty() || library == null) {
            return null;
        }
        String query = normalize(cleanName);
        if (query.isEmpty()) {
            return null;
        }
        FoodLibraryItem best = null;
        int bestScore = 0;
        for (FoodLibraryItem food : library) {
            if (food == null || Boolean.FALSE.equals(food.getEnabled()) || food.getName() == null) {
                continue;
            }
            int score = candidateScore(normalize(food.getName()), query);
            String aliases = food.getAliases();
            if (aliases != null) {
                for (String alias : aliases.split("[,，、]")) {
                    score = Math.max(score, candidateScore(normalize(alias), query));
                }
            }
            if (score > bestScore) {
                bestScore = score;
                best = food;
            }
        }
        return best;
    }

    private int candidateScore(String candidate, String query) {
        if (candidate == null || candidate.length() < 1) {
            return 0;
        }
        if (candidate.equals(query)) {
            return 100 + candidate.length();
        }
        if (candidate.length() >= 2 && query.contains(candidate)) {
            return 50 + candidate.length();
        }
        if (query.length() >= 2 && candidate.contains(query)) {
            return 20 + query.length();
        }
        return 0;
    }

    private static String normalize(String text) {
        if (text == null) {
            return "";
        }
        return text.toLowerCase(Locale.ROOT).replaceAll("[\\s,，、;；。.()（）\\[\\]【】/]+", "");
    }

    private ValidationResult invalid(String reason, String detail) {
        return new ValidationResult(false, reason, detail, List.of());
    }

    private static Double grams(Double grams) {
        return grams == null ? null : round1(grams);
    }

    private static Double grams(Integer grams) {
        return grams == null ? null : grams.doubleValue();
    }

    private static double round1(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    private int elapsedMs(long startNanos) {
        return (int) Math.min(Integer.MAX_VALUE, (System.nanoTime() - startNanos) / 1_000_000L);
    }

    private String safeModelName(AppProperties.Model model) {
        return model.getName() == null || model.getName().isBlank() ? "unconfigured-model" : model.getName();
    }
}