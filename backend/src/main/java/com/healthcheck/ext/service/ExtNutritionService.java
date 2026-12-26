package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.ext.domain.ExtLlmAnalysisOutput;
import com.healthcheck.ext.domain.ExtNutritionAdvice;
import com.healthcheck.ext.mapper.ExtLlmAnalysisOutputMapper;
import com.healthcheck.ext.mapper.ExtNutritionAdviceMapper;
import com.healthcheck.ext.service.ExtDesensitizationGateway.Snapshot;
import com.healthcheck.ext.service.ExtLlmRouterService.LlmOutcome;
import com.healthcheck.ext.service.ExtLlmRouterService.LlmRequest;
import com.healthcheck.ext.service.ExtLlmRouterService.RouteContext;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AccessService;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * F3 食物营养搭配：确定性计算层（Mifflin-St Jeor + 活动系数 + BMI/体脂修正）给出目标区间，
 * 生成层只允许在区间内生成可替换食物组合；越界或不可用时回退为规则模板组合。
 */
@Service
public class ExtNutritionService {

    private static final String BIZ = "NUTRITION";
    private static final String ALGO_VERSION = "NUTRITION_V1";
    private static final String DISCLAIMER_VERSION = "1.0";
    private static final String DISCLAIMER_TEXT = "参考建议，特殊健康状况以医嘱为准";
    private static final String AI_DISCLAIMER = "AI参考建议，不替代实测数据和规则计算；参考建议，特殊健康状况以医嘱为准";
    private static final String RULE_DISCLAIMER = "当前为规则模板食物组合（无 AI 生成）；参考建议，特殊健康状况以医嘱为准";
    private static final Set<String> ROOT_FIELDS = Set.of("meals", "total", "tips");
    private static final Set<String> MEAL_FIELDS = Set.of("name", "energyKcal", "proteinG", "fatG", "carbG", "foods");
    private static final Set<String> TOTAL_FIELDS = Set.of("energyKcal", "proteinG", "fatG", "carbG");
    private static final List<String> BANNED = List.of("治疗", "治愈", "排毒", "减肥药", "节食", "代替药物", "停药", "诊断");

    private final ExtAccessService accessService;
    private final AccessService coreAccessService;
    private final ExtDesensitizationGateway gateway;
    private final ExtLlmRouterService router;
    private final ExtLlmAnalysisOutputMapper outputMapper;
    private final ExtNutritionAdviceMapper adviceMapper;
    private final ExtAuditService auditService;
    private final ExtJsonUtils jsonUtils;
    private final ObjectMapper objectMapper;
    private final AppProperties appProperties;

    public ExtNutritionService(ExtAccessService accessService, AccessService coreAccessService,
                               ExtDesensitizationGateway gateway, ExtLlmRouterService router,
                               ExtLlmAnalysisOutputMapper outputMapper, ExtNutritionAdviceMapper adviceMapper,
                               ExtAuditService auditService, ExtJsonUtils jsonUtils, ObjectMapper objectMapper,
                               AppProperties appProperties) {
        this.accessService = accessService;
        this.coreAccessService = coreAccessService;
        this.gateway = gateway;
        this.router = router;
        this.outputMapper = outputMapper;
        this.adviceMapper = adviceMapper;
        this.auditService = auditService;
        this.jsonUtils = jsonUtils;
        this.objectMapper = objectMapper;
        this.appProperties = appProperties;
    }

    public record Request(Long testId, Double heightCm, Double weightKg, Double bodyFatPercent,
                          String sex, Integer age, String trainingLoad) {
    }

    public record LatestView(Long testId, NutritionView advice) {
    }

    public record NutritionView(Long id, Long testId, Long analysisOutputId, String calcAlgoVersion,
                                JsonNode calcTargetRange, JsonNode foodCombos, String disclaimerVersion,
                                String disclaimerText, String status, String providerCode, String actualModelVersion,
                                boolean isFallbackSwitch, boolean aiGenerated, String disclaimerLabel,
                                LocalDateTime createdAt) {
    }

    public NutritionView generate(Request request) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, request == null ? null : request.testId());
        accessService.requireStudentEnabled(user, BIZ, test);
        if (request == null) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "请填写身高、体重、体脂率、年龄、性别与训练负荷");
        }
        ValidatedInputs in = validateInputs(request);
        ObjectNode target = calculateTarget(in);
        String targetJson = target.toString();
        String promptVersion = appProperties.getExtV2().getPromptVersion() + "-nutrition";
        Long classId = accessService.classIdOf(test);
        if (!accessService.isBizFeatureEnabled(BIZ, classId)) {
            return fallbackCombos(test, target, targetJson, promptVersion,
                    "灰度开关 V2_NUTRITION 已关闭，回退规则模板", false);
        }
        String systemPrompt = """
                你是高校体质健康测试系统的校园餐营养搭配助手（提示词版本 %s）。
                你只能根据 targetRange 生成一日三餐的可替换食物组合，targetRange 由确定性算法计算，你不能修改或突破其边界。
                不得作疾病诊断，不得推荐药物、补剂、节食、减肥药或“排毒/治愈/代替药物/停药”等表述；不得输出任何个人身份信息。
                只输出 JSON 对象，字段必须且只能包含 meals、total、tips：
                {"meals":[{"name":"早餐","energyKcal":550,"proteinG":25.0,"fatG":15.0,"carbG":70.0,"foods":["全麦面包2片","水煮蛋1个","无糖牛奶250ml"]},{"name":"午餐","energyKcal":...},{"name":"晚餐","energyKcal":...}],"total":{"energyKcal":...,"proteinG":...,"fatG":...,"carbG":...},"tips":["1-2条饮食与饮水提示"]}
                要求：
                1. meals 必须恰好 3 项，名称分别为早餐、午餐、晚餐；每餐 foods 为 2~6 项常见校园/食堂食物。
                2. total 的 energyKcal/proteinG/fatG/carbG 必须等于三餐之和，并同时落在 targetRange 对应区间内（含边界），不得越界。
                3. tips 为 1~2 条不超过 80 字的提示，并提醒特殊健康状况以医嘱为准。
                4. 只输出纯 JSON，不要输出 Markdown 代码块或额外解释。
                """.formatted(promptVersion);
        try {
            LlmOutcome outcome = router.invoke(new LlmRequest(new RouteContext(classId, BIZ), systemPrompt,
                    targetJson, null));
            CombosResult validation = validateCombos(outcome.content(), target);
            if (!validation.valid) {
                // 推理模型在低思考档位下偶发格式/边界偏差：带上校验原因重试一次，仍不合格才回退规则模板
                LlmOutcome retry = router.invoke(new LlmRequest(new RouteContext(classId, BIZ), systemPrompt,
                        targetJson + "\n上一次输出未通过校验：" + validation.reason + "。请严格修正后重新只输出 JSON 对象。",
                        null));
                CombosResult retryValidation = validateCombos(retry.content(), target);
                if (retryValidation.valid) {
                    outcome = retry;
                    validation = retryValidation;
                }
            }
            if (!validation.valid) {
                return fallbackCombos(test, target, targetJson, promptVersion,
                        "模型食物组合未通过目标区间校验：" + validation.reason, true);
            }
            String wrapper = buildWrapper(validation.normalized).toString();
            ExtLlmAnalysisOutput output = saveOutput(test.getId(), outcome.providerCode(), outcome.actualModelVersion(),
                    promptVersion, outcome.fallbackSwitch(), targetJson, wrapper, "SUCCESS", AI_DISCLAIMER);
            auditService.logCall(output.getId(), outcome.providerCode(), outcome.actualModelVersion(), promptVersion, targetJson);
            return saveAdvice(test.getId(), output.getId(), targetJson, validation.normalized.toString());
        } catch (ExtModelUnavailableException ex) {
            return fallbackCombos(test, target, targetJson, promptVersion,
                    "模型渠道均不可用：" + ex.getMessage(), false);
        } catch (Exception ex) {
            return fallbackCombos(test, target, targetJson, promptVersion,
                    "营养食物组合生成异常，回退规则模板：" + ex.getMessage(), true);
        }
    }

    private NutritionView fallbackCombos(TestRecord test, ObjectNode target, String targetJson, String promptVersion,
                                         String reason, boolean markSwitch) {
        ObjectNode combos = buildRuleCombos(target);
        String wrapper = buildWrapper(combos).toString();
        ExtLlmAnalysisOutput output = saveOutput(test.getId(), null, null, promptVersion, markSwitch, targetJson,
                wrapper, "FALLBACK_RULE", RULE_DISCLAIMER);
        String safeReason = reason == null ? "纯规则回退" : (reason.length() > 400 ? reason.substring(0, 400) : reason);
        auditService.logFallbackRule(output.getId(), promptVersion, targetJson, safeReason);
        return saveAdvice(test.getId(), output.getId(), targetJson, combos.toString());
    }

    public LatestView getLatest(Long testId) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, testId);
        accessService.requireStudentEnabled(user, BIZ, test);
        ExtNutritionAdvice latest = adviceMapper.findLatest(test.getId());
        return new LatestView(test.getId(), latest == null ? null : toView(latest));
    }

    public List<NutritionView> history(Long testId) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, testId);
        accessService.requireStudentEnabled(user, BIZ, test);
        return adviceMapper.findByTest(test.getId()).stream().map(this::toView).toList();
    }

    private record ValidatedInputs(double heightCm, double weightKg, double bodyFatPercent, String sex, int age,
                                   String trainingLoad, double bmi) {
    }

    private ValidatedInputs validateInputs(Request r) {
        if (r.heightCm() == null || r.weightKg() == null || r.bodyFatPercent() == null || r.age() == null
                || r.sex() == null || r.trainingLoad() == null) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "身高、体重、体脂率、性别、年龄、训练负荷均为必填项");
        }
        double h = r.heightCm();
        double w = r.weightKg();
        double bf = r.bodyFatPercent();
        int age = r.age();
        if (Double.isNaN(h) || Double.isInfinite(h) || h < 120 || h > 230) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "身高需在 120~230 cm 之间");
        }
        if (Double.isNaN(w) || Double.isInfinite(w) || w < 30 || w > 250) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "体重需在 30~250 kg 之间");
        }
        if (Double.isNaN(bf) || Double.isInfinite(bf) || bf < 3 || bf > 60) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "体脂率需在 3%~60% 之间");
        }
        if (age < 14 || age > 80) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "年龄需在 14~80 岁之间");
        }
        String sex = r.sex().trim().toUpperCase(Locale.ROOT);
        if (!Set.of("MALE", "FEMALE").contains(sex)) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "性别仅支持 MALE/FEMALE");
        }
        String load = r.trainingLoad().trim().toUpperCase(Locale.ROOT);
        if (!Set.of("LOW", "MODERATE", "HIGH", "VERY_HIGH").contains(load)) {
            throw ApiException.unprocessable("INVALID_NUTRITION_INPUT", "训练负荷仅支持 LOW/MODERATE/HIGH/VERY_HIGH");
        }
        double bmi = round1(w / Math.pow(h / 100.0, 2));
        return new ValidatedInputs(round1(h), round1(w), round1(bf), sex, age, load, bmi);
    }

    private ObjectNode calculateTarget(ValidatedInputs in) {
        double bmrRaw = 10 * in.weightKg + 6.25 * in.heightCm - 5 * in.age + ("MALE".equals(in.sex) ? 5 : -161);
        double bmr = Math.max(800, round0(bmrRaw));
        double activity = switch (in.trainingLoad) {
            case "LOW" -> 1.2;
            case "MODERATE" -> 1.375;
            case "HIGH" -> 1.55;
            default -> 1.725;
        };
        double tdee = round0(bmr * activity);
        double lowFactor;
        double highFactor;
        String bmiBand;
        if (in.bmi < 18.5) {
            lowFactor = 1.10;
            highFactor = 1.20;
            bmiBand = "BMI < 18.5（偏低），能量系数 1.10~1.20，支持健康增重与恢复";
        } else if (in.bmi < 24.0) {
            lowFactor = 0.95;
            highFactor = 1.05;
            bmiBand = "18.5 ≤ BMI < 24（正常），能量系数 0.95~1.05，维持能量平衡";
        } else if (in.bmi < 28.0) {
            lowFactor = 0.85;
            highFactor = 0.95;
            bmiBand = "24 ≤ BMI < 28（超重），能量系数 0.85~0.95，温和能量缺口";
        } else {
            lowFactor = 0.80;
            highFactor = 0.90;
            bmiBand = "BMI ≥ 28（肥胖），能量系数 0.80~0.90，温和能量缺口并建议咨询医生/营养师";
        }
        boolean male = "MALE".equals(in.sex);
        String bodyFatNote = "体脂率 " + in.bodyFatPercent + "% 未触发体脂修正";
        if (male && in.bodyFatPercent > 25.0) {
            lowFactor -= 0.05;
            highFactor -= 0.05;
            bodyFatNote = "男性体脂率 > 25%，能量系数下调 0.05";
        } else if (male && in.bodyFatPercent < 10.0) {
            lowFactor += 0.05;
            highFactor += 0.05;
            bodyFatNote = "男性体脂率 < 10%，能量系数上调 0.05";
        } else if (!male && in.bodyFatPercent > 32.0) {
            lowFactor -= 0.05;
            highFactor -= 0.05;
            bodyFatNote = "女性体脂率 > 32%，能量系数下调 0.05";
        } else if (!male && in.bodyFatPercent < 18.0) {
            lowFactor += 0.05;
            highFactor += 0.05;
            bodyFatNote = "女性体脂率 < 18%，能量系数上调 0.05";
        }
        lowFactor = Math.max(0.70, lowFactor);
        highFactor = Math.max(highFactor, lowFactor + 0.03);
        int energyLow = (int) Math.round(tdee * lowFactor);
        int energyHigh = (int) Math.round(tdee * highFactor);
        if (energyHigh <= energyLow) {
            energyHigh = energyLow + 50;
        }
        boolean highLoad = "HIGH".equals(in.trainingLoad) || "VERY_HIGH".equals(in.trainingLoad);
        double proteinLow = round1(Math.max(40.0, in.weightKg * (highLoad ? 1.4 : 1.2)));
        double proteinHigh = round1(Math.max(proteinLow + 10.0, in.weightKg * (highLoad ? 1.8 : 1.6)));
        double fatLow = round1(Math.max(30.0, energyLow * 0.20 / 9.0));
        double fatHigh = round1(Math.max(fatLow + 10.0, energyHigh * 0.30 / 9.0));
        double carbLow = round1(Math.max(60.0, (energyLow - proteinHigh * 4 - fatHigh * 9) / 4.0));
        double carbHigh = round1(Math.max(carbLow + 30.0, (energyHigh - proteinLow * 4 - fatLow * 9) / 4.0));

        ObjectNode target = objectMapper.createObjectNode();
        target.put("algoVersion", ALGO_VERSION);
        target.put("formula", "Mifflin-St Jeor");
        ObjectNode inputs = target.putObject("inputs");
        inputs.put("heightCm", in.heightCm);
        inputs.put("weightKg", in.weightKg);
        inputs.put("bmi", in.bmi);
        inputs.put("bodyFatPercent", in.bodyFatPercent);
        inputs.put("sex", in.sex);
        inputs.put("age", in.age);
        inputs.put("trainingLoad", in.trainingLoad);
        target.put("bmr", round1(bmrRaw));
        target.put("tdee", round1(tdee));
        target.put("activityFactor", activity);
        putRange(target, "energyKcal", energyLow, energyHigh, true);
        putRange(target, "proteinG", proteinLow, proteinHigh, false);
        putRange(target, "fatG", fatLow, fatHigh, false);
        putRange(target, "carbG", carbLow, carbHigh, false);
        ArrayNode rationale = target.putArray("rationale");
        rationale.add("基础代谢（BMR）采用 Mifflin-St Jeor 公式：" + ("MALE".equals(in.sex) ? "10×体重 + 6.25×身高 − 5×年龄 + 5" : "10×体重 + 6.25×身高 − 5×年龄 − 161") + " = " + round1(bmrRaw) + " kcal");
        rationale.add("训练负荷 " + in.trainingLoad + " 对应活动系数 " + activity + "，每日总消耗（TDEE）约 " + round1(tdee) + " kcal");
        rationale.add(bmiBand);
        rationale.add(bodyFatNote);
        rationale.add("蛋白质 " + (highLoad ? "1.4~1.8" : "1.2~1.6") + " g/kg（中高强度训练取下限以上），脂肪占总能量 20%~30%，碳水由剩余能量反推");
        rationale.add("目标区间由确定性算法计算，模型只能在该区间内生成可替换食物组合，不得突破边界");
        return target;
    }

    private void putRange(ObjectNode target, String name, double low, double high, boolean integer) {
        ObjectNode node = target.putObject(name);
        if (integer) {
            node.put("low", (int) Math.round(low));
            node.put("high", (int) Math.round(high));
        } else {
            node.put("low", round1(low));
            node.put("high", round1(high));
        }
    }

    private record CombosResult(boolean valid, String reason, ObjectNode normalized) {
    }

    private CombosResult validateCombos(String raw, ObjectNode target) {
        JsonNode root;
        try {
            root = jsonUtils.extractObject(raw);
        } catch (Exception ex) {
            return new CombosResult(false, ex.getMessage(), null);
        }
        if (gateway.containsDirectIdentifier(root.toString())) {
            return new CombosResult(false, "输出包含直接标识符", null);
        }
        if (!exactFields(root, ROOT_FIELDS)) {
            return new CombosResult(false, "根字段必须且只能包含 meals/total/tips", null);
        }
        String all = root.toString();
        for (String banned : BANNED) {
            if (all.contains(banned)) {
                return new CombosResult(false, "包含越界表述：" + banned, null);
            }
        }
        JsonNode meals = root.get("meals");
        if (meals == null || !meals.isArray() || meals.size() != 3) {
            return new CombosResult(false, "meals 必须恰好包含早餐、午餐、晚餐 3 项", null);
        }
        double sumE = 0;
        double sumP = 0;
        double sumF = 0;
        double sumC = 0;
        List<String> names = new ArrayList<>();
        ObjectNode normalized = objectMapper.createObjectNode();
        ArrayNode mealsOut = normalized.putArray("meals");
        for (JsonNode meal : meals) {
            if (!exactFields(meal, MEAL_FIELDS)) {
                return new CombosResult(false, "每餐字段必须且只能包含 name/energyKcal/proteinG/fatG/carbG/foods", null);
            }
            String name = meal.path("name").isTextual() ? meal.path("name").asText().trim() : "";
            if (name.isEmpty() || name.length() > 20 || names.contains(name)) {
                return new CombosResult(false, "餐次名称缺失、重复或过长", null);
            }
            names.add(name);
            Double e = number(meal.get("energyKcal"));
            Double p = number(meal.get("proteinG"));
            Double f = number(meal.get("fatG"));
            Double c = number(meal.get("carbG"));
            if (e == null || p == null || f == null || c == null || e <= 0 || e > 3000 || p < 0 || p > 300 || f < 0 || f > 200 || c < 0 || c > 600) {
                return new CombosResult(false, "餐次营养数值缺失或超出合理范围", null);
            }
            JsonNode foods = meal.get("foods");
            if (foods == null || !foods.isArray() || foods.size() < 2 || foods.size() > 6) {
                return new CombosResult(false, "每餐 foods 必须为 2~6 项", null);
            }
            ObjectNode mealOut = mealsOut.addObject();
            mealOut.put("name", name);
            mealOut.put("energyKcal", round2(e));
            mealOut.put("proteinG", round2(p));
            mealOut.put("fatG", round2(f));
            mealOut.put("carbG", round2(c));
            ArrayNode foodsArray = mealOut.putArray("foods");
            for (JsonNode food : foods) {
                if (!food.isTextual()) {
                    return new CombosResult(false, "foods 只能包含文字", null);
                }
                String text = food.asText().trim();
                if (text.isEmpty() || text.length() > 40) {
                    return new CombosResult(false, "foods 单条为空或超过 40 字", null);
                }
                foodsArray.add(text);
            }
            sumE += e;
            sumP += p;
            sumF += f;
            sumC += c;
        }
        if (!names.containsAll(Set.of("早餐", "午餐", "晚餐"))) {
            return new CombosResult(false, "三餐名称必须为早餐、午餐、晚餐", null);
        }
        JsonNode total = root.get("total");
        if (!exactFields(total, TOTAL_FIELDS)) {
            return new CombosResult(false, "total 字段不符合约定", null);
        }
        Double tE = number(total.get("energyKcal"));
        Double tP = number(total.get("proteinG"));
        Double tF = number(total.get("fatG"));
        Double tC = number(total.get("carbG"));
        if (tE == null || tP == null || tF == null || tC == null) {
            return new CombosResult(false, "total 营养数值缺失", null);
        }
        if (Math.abs(tE - sumE) > 1.0 || Math.abs(tP - sumP) > 0.2 || Math.abs(tF - sumF) > 0.2 || Math.abs(tC - sumC) > 0.2) {
            return new CombosResult(false, "total 与三餐之和差异超出舍入误差", null);
        }
        if (!inRange(tE, target, "energyKcal", 0.0) || !inRange(tP, target, "proteinG", 0.0)
                || !inRange(tF, target, "fatG", 0.0) || !inRange(tC, target, "carbG", 0.0)) {
            return new CombosResult(false, "食物组合合计超出确定性计算层给出的目标区间", null);
        }
        JsonNode tips = root.get("tips");
        if (tips == null || !tips.isArray() || tips.size() < 1 || tips.size() > 2) {
            return new CombosResult(false, "tips 必须为 1~2 条", null);
        }
        ArrayNode tipsOut = normalized.putArray("tips");
        boolean hasMedicalHint = false;
        for (JsonNode tip : tips) {
            if (!tip.isTextual()) {
                return new CombosResult(false, "tips 只能包含文字", null);
            }
            String text = tip.asText().trim();
            if (text.isEmpty() || text.length() > 80) {
                return new CombosResult(false, "tips 单条为空或超过 80 字", null);
            }
            if (text.contains("医嘱") || text.contains("医生")) {
                hasMedicalHint = true;
            }
            tipsOut.add(text);
        }
        if (!hasMedicalHint) {
            tipsOut.add("特殊健康状况以医嘱为准。");
        }
        ObjectNode totalOut = normalized.putObject("total");
        totalOut.put("energyKcal", round2(tE));
        totalOut.put("proteinG", round2(tP));
        totalOut.put("fatG", round2(tF));
        totalOut.put("carbG", round2(tC));
        return new CombosResult(true, null, normalized);
    }

    private boolean inRange(double value, ObjectNode target, String field, double tolerance) {
        JsonNode r = target.get(field);
        if (r == null) {
            return false;
        }
        double low = r.path("low").asDouble();
        double high = r.path("high").asDouble();
        return value >= low - tolerance && value <= high + tolerance;
    }

    private ObjectNode buildRuleCombos(ObjectNode target) {
        int energyLow = target.get("energyKcal").path("low").asInt();
        int energyHigh = target.get("energyKcal").path("high").asInt();
        double pLow = target.get("proteinG").path("low").asDouble();
        double pHigh = target.get("proteinG").path("high").asDouble();
        double fLow = target.get("fatG").path("low").asDouble();
        double fHigh = target.get("fatG").path("high").asDouble();
        double cLow = target.get("carbG").path("low").asDouble();
        double cHigh = target.get("carbG").path("high").asDouble();
        int energy = (int) Math.round((energyLow + energyHigh) / 2.0);
        energy = Math.max(energyLow, Math.min(energyHigh, energy));
        double protein = clamp(round1((pLow + pHigh) / 2.0), pLow, pHigh);
        double fat = clamp(round1((fLow + fHigh) / 2.0), fLow, fHigh);
        double carb = clamp(round1((cLow + cHigh) / 2.0), cLow, cHigh);

        int bE = (int) Math.round(energy * 0.30);
        int lE = (int) Math.round(energy * 0.40);
        int dE = energy - bE - lE;
        double bP = round1(protein * 0.30);
        double lP = round1(protein * 0.40);
        double dP = round1(protein - bP - lP);
        double bF = round1(fat * 0.30);
        double lF = round1(fat * 0.40);
        double dF = round1(fat - bF - lF);
        double bC = round1(carb * 0.30);
        double lC = round1(carb * 0.40);
        double dC = round1(carb - bC - lC);

        ObjectNode root = objectMapper.createObjectNode();
        ArrayNode meals = root.putArray("meals");
        addMeal(meals, "早餐", bE, bP, bF, bC, List.of("全麦面包2片", "水煮蛋1个", "无糖牛奶250ml"));
        addMeal(meals, "午餐", lE, lP, lF, lC, List.of("米饭1碗", "清蒸鱼/鸡胸肉1份", "清炒时蔬1份"));
        addMeal(meals, "晚餐", dE, dP, dF, dC, List.of("杂粮饭1小碗", "豆腐或瘦肉1份", "焯拌蔬菜1份"));
        ObjectNode total = root.putObject("total");
        total.put("energyKcal", energy);
        total.put("proteinG", protein);
        total.put("fatG", fat);
        total.put("carbG", carb);
        ArrayNode tips = root.putArray("tips");
        tips.add("食物份量需按食堂实际供应与个人食量调整，训练日注意补水。");
        tips.add("特殊健康状况以医嘱为准。");
        return root;
    }

    private void addMeal(ArrayNode meals, String name, int energy, double protein, double fat, double carb,
                         List<String> foods) {
        ObjectNode meal = meals.addObject();
        meal.put("name", name);
        meal.put("energyKcal", energy);
        meal.put("proteinG", protein);
        meal.put("fatG", fat);
        meal.put("carbG", carb);
        ArrayNode arr = meal.putArray("foods");
        foods.forEach(arr::add);
    }

    private ObjectNode buildWrapper(JsonNode combos) {
        ObjectNode wrapper = objectMapper.createObjectNode();
        wrapper.set("output", combos);
        wrapper.set("conflicts", objectMapper.createArrayNode());
        return wrapper;
    }

    private ExtLlmAnalysisOutput saveOutput(Long testId, String provider, String model, String promptVersion,
                                            boolean fallbackSwitch, String desensitizedInput, String outputJson,
                                            String status, String disclaimer) {
        ExtLlmAnalysisOutput output = new ExtLlmAnalysisOutput();
        output.setTestRecordId(testId);
        output.setBizType(BIZ);
        output.setProviderCode(provider);
        output.setActualModelVersion(model);
        output.setPromptVersion(promptVersion);
        output.setIsFallbackSwitch(fallbackSwitch);
        output.setDesensitizedInput(desensitizedInput);
        output.setOutputJson(outputJson);
        output.setStatus(status);
        output.setDisclaimerText(disclaimer);
        outputMapper.insert(output);
        return output;
    }

    private NutritionView saveAdvice(Long testId, Long outputId, String targetJson, String combosJson) {
        ExtNutritionAdvice advice = new ExtNutritionAdvice();
        advice.setTestRecordId(testId);
        advice.setAnalysisOutputId(outputId);
        advice.setCalcAlgoVersion(ALGO_VERSION);
        advice.setCalcTargetRange(targetJson);
        advice.setFoodCombosJson(combosJson);
        advice.setDisclaimerVersion(DISCLAIMER_VERSION);
        advice.setDisclaimerText(DISCLAIMER_TEXT);
        adviceMapper.insert(advice);
        return toView(adviceMapper.findById(advice.getId()));
    }

    private NutritionView toView(ExtNutritionAdvice advice) {
        JsonNode target = null;
        JsonNode combos = null;
        try {
            target = advice.getCalcTargetRange() == null ? null : objectMapper.readTree(advice.getCalcTargetRange());
            combos = advice.getFoodCombosJson() == null ? null : objectMapper.readTree(advice.getFoodCombosJson());
        } catch (Exception ignored) {
        }
        ExtLlmAnalysisOutput output = advice.getAnalysisOutputId() == null ? null
                : outputMapper.findById(advice.getAnalysisOutputId());
        String status = output == null ? "FALLBACK_RULE" : output.getStatus();
        boolean fallback = "FALLBACK_RULE".equals(status);
        String provider = output == null ? null : output.getProviderCode();
        String model = output == null ? null : output.getActualModelVersion();
        boolean fallbackSwitch = output != null && Boolean.TRUE.equals(output.getIsFallbackSwitch());
        String label = fallback ? "当前为规则模板食物组合（无 AI 生成）；" + DISCLAIMER_TEXT
                : "AI 生成参考建议；" + DISCLAIMER_TEXT;
        LocalDateTime createdAt = advice.getCreatedAt();
        if (createdAt == null && output != null) {
            createdAt = output.getCreatedAt();
        }
        return new NutritionView(advice.getId(), advice.getTestRecordId(), advice.getAnalysisOutputId(),
                advice.getCalcAlgoVersion(), target, combos, advice.getDisclaimerVersion(), advice.getDisclaimerText(),
                status, provider, model, fallbackSwitch, !fallback, label, createdAt);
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

    private static Double number(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (node.isNumber()) {
            return node.asDouble();
        }
        if (node.isTextual()) {
            try {
                return new BigDecimal(node.asText().trim()).doubleValue();
            } catch (Exception ex) {
                return null;
            }
        }
        return null;
    }

    private static double clamp(double value, double low, double high) {
        return Math.max(low, Math.min(high, value));
    }

    private static double round0(double value) {
        return BigDecimal.valueOf(value).setScale(0, RoundingMode.HALF_UP).doubleValue();
    }

    private static double round1(double value) {
        return BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP).doubleValue();
    }

    private static double round2(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}