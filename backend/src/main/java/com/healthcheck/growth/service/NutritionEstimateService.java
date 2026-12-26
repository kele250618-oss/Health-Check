package com.healthcheck.growth.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.growth.domain.MealOffer;
import com.healthcheck.growth.dto.FoodDtos;
import com.healthcheck.growth.dto.MealDtos;
import com.healthcheck.growth.mapper.FoodLibraryMapper;
import com.healthcheck.growth.mapper.MealOfferMapper;
import com.healthcheck.report.ReportModelClient;
import com.healthcheck.security.SecurityUser;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * 学生端「饮食营养参考」查询：
 * 食堂供应优先取菜品档案的每份营养成分；自由输入（校内外食物均可）先匹配后台食物营养库并按份量折算，
 * 未收录时才调用大模型估算（不写死食物数据）。仅做查询展示，不落库、不写审计日志，不改变食堂推荐排序与过敏原筛选；
 * 自由输入文本不保存、不写日志。服务不依赖食堂与班级，后续接入普通市民用户可直接复用。
 */
@Service
public class NutritionEstimateService {

    private static final int MAX_OFFERS = 4;
    private static final int MAX_TEXT_LENGTH = 120;
    private static final int MAX_TEXT_ITEMS = 8;
    private static final int MAX_ITEM_NAME_LENGTH = 40;

    private final GrowthAccessService accessService;
    private final AppProperties appProperties;
    private final MealOfferMapper offerMapper;
    private final NutritionEstimator estimator;
    private final FoodLibraryService foodLibraryService;

    public NutritionEstimateService(GrowthAccessService accessService, AppProperties appProperties,
                                    MealOfferMapper offerMapper, ReportModelClient modelClient,
                                    ObjectMapper objectMapper, FoodLibraryMapper foodLibraryMapper,
                                    FoodLibraryService foodLibraryService) {
        this.accessService = accessService;
        this.appProperties = appProperties;
        this.offerMapper = offerMapper;
        this.estimator = new NutritionEstimator(modelClient, appProperties, objectMapper, foodLibraryMapper::listEnabled);
        this.foodLibraryService = foodLibraryService;
    }

    /** 学生端浏览启用中的食物营养库（外出就餐/外卖组合用）：需要功能开启与 NUTRITION 用途授权。 */
    public List<FoodDtos.FoodView> listEnabledFoods(SecurityUser actor, String keyword, String category) {
        accessService.requireEnabled();
        accessService.requireConsent(actor.getId(), GrowthLabels.P_NUTRITION);
        return foodLibraryService.listEnabled(keyword, category);
    }

    public MealDtos.NutritionEstimateResponse estimate(SecurityUser student, MealDtos.NutritionEstimateRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_NUTRITION);
        if (request == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少营养查询请求");
        }
        List<Long> offerIds = request.offerIds() == null ? List.of() : request.offerIds();
        String foodText = request.foodText() == null ? "" : request.foodText().trim();
        boolean hasOffers = !offerIds.isEmpty();
        boolean hasText = !foodText.isEmpty();
        if (hasOffers == hasText) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请在食堂供应与自由输入食物中选择一种方式",
                    List.of(new FieldErrorItem("offerIds", "offerIds 与 foodText 必须且只能提供一个")));
        }
        String mode;
        List<NutritionEstimator.FoodInput> inputs;
        if (hasOffers) {
            mode = "OFFER";
            inputs = offerInputs(offerIds);
        } else {
            mode = "TEXT";
            inputs = textInputs(foodText);
        }
        NutritionEstimator.EstimateResult result = estimator.estimate(inputs);
        List<MealDtos.NutritionItemView> items = result.items().stream()
                .map(i -> new MealDtos.NutritionItemView(i.name(), i.proteinG(), i.fatG(), i.known(), i.energyKcal(),
                        i.carbG(), i.sodiumMg(), i.grams(), i.matchedName(), i.source(),
                        GrowthLabels.label(GrowthLabels.NUTRITION_ITEM_SOURCE_LABELS, i.source()),
                        i.allergens(), allergenLabels(i.allergens()), i.allergenInfoComplete()))
                .toList();
        return new MealDtos.NutritionEstimateResponse(mode, items, result.totalProteinG(), result.totalFatG(),
                result.source(), result.modelName(), result.fallbackReason(), result.fallbackDetail(),
                result.durationMs(), result.promptVersion(), notices(mode, result), result.totalEnergyKcal(),
                result.totalCarbG(), result.totalSodiumMg());
    }

    private List<NutritionEstimator.FoodInput> offerInputs(List<Long> offerIds) {
        if (offerIds.size() > MAX_OFFERS || offerIds.stream().anyMatch(Objects::isNull)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "一次最多查询 4 道在售菜品",
                    List.of(new FieldErrorItem("offerIds", "菜品数量需为 1 至 4，且不能为空")));
        }
        Set<Long> distinct = new LinkedHashSet<>(offerIds);
        if (distinct.size() != offerIds.size()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "查询的菜品不能重复",
                    List.of(new FieldErrorItem("offerIds", "包含重复的供应编号")));
        }
        List<MealOffer> offers = offerMapper.findJoinedByIds(offerIds);
        if (offers.size() != distinct.size()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "所选菜品不存在",
                    List.of(new FieldErrorItem("offerIds", "包含不存在的供应记录")));
        }
        Map<Long, MealOffer> byId = new HashMap<>();
        for (MealOffer offer : offers) {
            byId.put(offer.getId(), offer);
        }
        List<NutritionEstimator.FoodInput> list = new ArrayList<>();
        for (Long id : offerIds) {
            MealOffer offer = byId.get(id);
            String ingredients = offer.getIngredients() == null ? "" : offer.getIngredients().trim();
            String hint = (ingredients.isEmpty() ? "" : "配料：" + ingredients + "；") + "按食堂常规一份估算";
            NutritionEstimator.ArchiveNutrition archive = new NutritionEstimator.ArchiveNutrition(
                    offer.getServingSizeG(), dbl(offer.getEnergyKcal()), dbl(offer.getProteinG()), dbl(offer.getFatG()),
                    dbl(offer.getCarbG()), dbl(offer.getSodiumMg()));
            if (!archive.complete()) {
                archive = null;
            }
            list.add(new NutritionEstimator.FoodInput(offer.getDishName(), hint, offer.getDishCode(), archive,
                    NutritionEstimator.splitAllergens(offer.getAllergens()),
                    Boolean.TRUE.equals(offer.getAllergenInfoComplete())));
        }
        return list;
    }

    private static List<String> allergenLabels(List<String> codes) {
        if (codes == null || codes.isEmpty()) {
            return List.of();
        }
        List<String> labels = new ArrayList<>();
        for (String code : codes) {
            String label = GrowthLabels.ALLERGEN_LABELS.get(code);
            if (label != null) {
                labels.add(label);
            }
        }
        return labels;
    }

    private static Double dbl(BigDecimal value) {
        return value == null ? null : value.doubleValue();
    }

    private List<NutritionEstimator.FoodInput> textInputs(String foodText) {
        List<FieldErrorItem> errors = new ArrayList<>();
        if (foodText.length() > MAX_TEXT_LENGTH) {
            errors.add(new FieldErrorItem("foodText", "自由输入不超过 120 个字符"));
        }
        List<String> names = new ArrayList<>();
        for (String part : foodText.split("[，,、;；\\n\\r]+")) {
            if (part == null) {
                continue;
            }
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                names.add(trimmed);
            }
        }
        if (names.isEmpty()) {
            errors.add(new FieldErrorItem("foodText", "请填写吃了什么，例如：米饭一碗、鸡胸肉 150 克、兰州拉面一碗"));
        }
        if (names.size() > MAX_TEXT_ITEMS) {
            errors.add(new FieldErrorItem("foodText", "一次最多查询 8 项食物"));
        }
        for (String name : names) {
            if (name.length() > MAX_ITEM_NAME_LENGTH) {
                errors.add(new FieldErrorItem("foodText", "单项食物名称不超过 40 个字符"));
                break;
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "自由输入的食物描述不符合要求", errors);
        }
        List<NutritionEstimator.FoodInput> list = new ArrayList<>();
        for (String name : names) {
            list.add(new NutritionEstimator.FoodInput(name, "按输入描述估算；未注明份量时按常见一人份估算", null, null));
        }
        return list;
    }

    private List<String> notices(String mode, NutritionEstimator.EstimateResult result) {
        List<String> notices = new ArrayList<>();
        notices.add("营养数据为参考值：食堂菜品取自菜品档案（每份），校内外食物由后台食物营养库按每 100 克折算份量，未收录时才由大模型估算；"
                + "仅供了解大致摄入，不构成营养、医疗、减重或补剂建议，实际用油、用盐和份量会造成差异。");
        if ("OFFER".equals(mode)) {
            notices.add("按食堂常规一份计算，不影响推荐排序、预算与过敏原筛选结果。");
        } else {
            notices.add("自由输入的食物描述只用于本次查询：不保存、不写入日志或审计记录。");
            if (appProperties.getModel().isExternalEnabled()) {
                notices.add("已启用外部模型：仅当食物营养库未收录时，会把食物名称与份量发送给模型服务用于估算，不包含你的身份信息。");
            }
        }
        notices.add("过敏原提示仅取自菜品档案或后台食物营养库中已标注的信息：标注「未标注」或「信息不完整」的不代表不含过敏原，"
                + "大模型估算项不判断过敏原；外出就餐、外卖请以商家或包装配料标识为准，严重过敏请直接向商家确认。");
        if (result.routeNote() != null && !result.routeNote().isBlank()) {
            notices.add(result.routeNote());
        }
        if ("MODEL".equals(result.source())) {
            notices.add("本次结果含模型 " + result.modelName() + " 估算项，并通过服务端字段与数值范围校验；模型不参与推荐排序与过敏原判断。");
        } else if (result.fallbackReason() != null) {
            notices.add("未调用模型估算（原因：" + result.fallbackReason() + "），仅使用菜品档案与食物营养库数据。");
        } else {
            notices.add("本次结果全部来自菜品档案与后台食物营养库，未调用模型。");
        }
        long unknown = result.items().stream().filter(i -> !i.known()).count();
        if (unknown > 0) {
            notices.add("有 " + unknown + " 项食物在菜品档案与食物营养库中未收录，未给出估算值，也未计入合计（不猜测数值），可由管理员在食物营养库中补充。");
        }
        return notices;
    }
}