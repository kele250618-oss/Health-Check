package com.healthcheck.growth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.config.AppProperties;
import com.healthcheck.growth.domain.FoodLibraryItem;
import com.healthcheck.growth.service.NutritionEstimator;
import com.healthcheck.report.ModelCallException;
import com.healthcheck.report.ModelCallResult;
import com.healthcheck.report.ReportModelClient;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 食物营养查询器：菜品档案（每份）→ 后台食物营养库（每 100 克折算份量）→ 大模型估算；
 * 模型输出白名单/数量/名称/范围校验，未收录不猜测，代码内不写死任何食物数据。
 */
class NutritionEstimatorTest {

    private AppProperties props(boolean externalEnabled) {
        AppProperties p = new AppProperties();
        p.getModel().setExternalEnabled(externalEnabled);
        p.getModel().setName("deepseek-flash");
        return p;
    }

    private NutritionEstimator estimator(AppProperties props, ReportModelClient client, List<FoodLibraryItem> library) {
        return new NutritionEstimator(client, props, new ObjectMapper(), () -> library);
    }

    private FoodLibraryItem food(long id, String name, String aliases, String category, double energy, double protein,
                                 double fat, double carb, Double sodium, int serving, String servingsJson) {
        FoodLibraryItem item = new FoodLibraryItem();
        item.setId(id);
        item.setName(name);
        item.setAliases(aliases);
        item.setCategory(category);
        item.setEnergyKcal100g(BigDecimal.valueOf(energy));
        item.setProteinG100g(BigDecimal.valueOf(protein));
        item.setFatG100g(BigDecimal.valueOf(fat));
        item.setCarbG100g(BigDecimal.valueOf(carb));
        item.setSodiumMg100g(sodium == null ? null : BigDecimal.valueOf(sodium));
        item.setDefaultServingG(serving);
        item.setServingsJson(servingsJson);
        item.setAllergens("NONE");
        item.setAllergenInfoComplete(true);
        item.setSource("SEED");
        item.setEnabled(true);
        return item;
    }

    private List<FoodLibraryItem> library() {
        return List.of(
                food(1L, "米饭", "白米饭", "STAPLE", 116.0, 2.6, 0.3, 25.9, 1.0, 200,
                        "[{\"label\":\"碗\",\"grams\":200}]"),
                food(2L, "鸡胸肉", "鸡胸", "PROTEIN", 126.67, 20.67, 2.33, 0.67, 233.33, 150,
                        "[{\"label\":\"份\",\"grams\":150}]"),
                food(3L, "牛肉拉面", "兰州拉面", "MIXED", 132.0, 6.0, 3.7, 18.0, 480.0, 450,
                        "[{\"label\":\"碗\",\"grams\":450}]"),
                food(4L, "苹果", null, "FRUIT", 53.0, 0.4, 0.2, 13.7, 1.6, 200,
                        "[{\"label\":\"个\",\"grams\":200}]"));
    }

    private NutritionEstimator.ArchiveNutrition riceArchive() {
        return new NutritionEstimator.ArchiveNutrition(200, 232.0, 5.2, 0.6, 51.8, 2.0);
    }

    @Test
    @DisplayName("外部模型关闭：菜品档案与食物营养库优先，按份量折算，未收录不猜测且不计入合计")
    void externalDisabledUsesArchiveAndLibrary() {
        ReportModelClient forbidden = (sys, payload) -> {
            throw new AssertionError("外部模型关闭时不应调用模型");
        };
        List<NutritionEstimator.FoodInput> inputs = List.of(
                new NutritionEstimator.FoodInput("米饭", "配料：大米；按食堂常规一份估算", "D_RICE", riceArchive()),
                new NutritionEstimator.FoodInput("香煎鸡胸肉", "配料：鸡胸肉；按食堂常规一份估算", "D_CHICKEN", null),
                new NutritionEstimator.FoodInput("档口时令小炒", "配料：时令蔬菜,肉类；按食堂常规一份估算", "D_MYSTERY", null),
                new NutritionEstimator.FoodInput("鸡胸肉 150 克", "按输入描述估算", null, null),
                new NutritionEstimator.FoodInput("神秘料理", "按输入描述估算", null, null));
        NutritionEstimator.EstimateResult r = estimator(props(false), forbidden, library()).estimate(inputs);
        assertThat(r.source()).isEqualTo("LIBRARY");
        assertThat(r.fallbackReason()).isEqualTo("EXTERNAL_DISABLED");
        assertThat(r.modelName()).isNull();
        assertThat(r.items()).hasSize(5);
        // 1) 菜品档案（每份）优先，原样输出 232 千卡 / 5.2 蛋白质 / 0.6 脂肪 / 51.8 碳水 / 2 钠
        var rice = r.items().get(0);
        assertThat(rice.source()).isEqualTo("DISH");
        assertThat(rice.known()).isTrue();
        assertThat(rice.grams()).isEqualTo(200.0);
        assertThat(rice.energyKcal()).isEqualTo(232.0);
        assertThat(rice.proteinG()).isEqualTo(5.2);
        assertThat(rice.fatG()).isEqualTo(0.6);
        assertThat(rice.carbG()).isEqualTo(51.8);
        assertThat(rice.sodiumMg()).isEqualTo(2.0);
        // 2) 菜品档案未维护 → 按名称匹配营养库「香煎鸡胸肉」别名/名称失败（库中为鸡胸肉，输入为香煎鸡胸肉 → 包含匹配到鸡胸肉）
        var chickenDish = r.items().get(1);
        assertThat(chickenDish.source()).isEqualTo("LIBRARY");
        assertThat(chickenDish.matchedName()).isEqualTo("鸡胸肉");
        assertThat(chickenDish.grams()).isEqualTo(150.0);
        assertThat(chickenDish.proteinG()).isEqualTo(31.0);
        assertThat(chickenDish.fatG()).isEqualTo(3.5);
        // 3) 未收录菜品不猜测
        var mystery = r.items().get(2);
        assertThat(mystery.known()).isFalse();
        assertThat(mystery.source()).isEqualTo("UNKNOWN");
        assertThat(mystery.energyKcal()).isNull();
        // 4) 自由输入带克数：按每 100 克折算
        var textChicken = r.items().get(3);
        assertThat(textChicken.source()).isEqualTo("LIBRARY");
        assertThat(textChicken.grams()).isEqualTo(150.0);
        assertThat(textChicken.energyKcal()).isEqualTo(190.0);
        assertThat(textChicken.proteinG()).isEqualTo(31.0);
        assertThat(textChicken.carbG()).isEqualTo(1.0);
        assertThat(textChicken.sodiumMg()).isEqualTo(350.0);
        // 5) 未知食物
        assertThat(r.items().get(4).known()).isFalse();
        // 合计只含已知项：232+190+190=612；5.2+31+31=67.2；0.6+3.5+3.5=7.6；51.8+1.0+1.0=53.8；2+350+350=702
        assertThat(r.totalEnergyKcal()).isEqualTo(612.0);
        assertThat(r.totalProteinG()).isEqualTo(67.2);
        assertThat(r.totalFatG()).isEqualTo(7.6);
        assertThat(r.totalCarbG()).isEqualTo(53.8);
        assertThat(r.totalSodiumMg()).isEqualTo(702.0);
    }

    @Test
    @DisplayName("自由输入：解析碗/个/克与中文数量并折算；管理员新入库的食物无需改代码即可匹配")
    void freeTextParsesServingAndMatchesLibrary() {
        NutritionEstimator est = estimator(props(false), (s, p) -> "", library());
        List<NutritionEstimator.FoodInput> inputs = List.of(
                new NutritionEstimator.FoodInput("米饭一碗", "h", null, null),
                new NutritionEstimator.FoodInput("半碗米饭", "h", null, null),
                new NutritionEstimator.FoodInput("兰州拉面一碗", "h", null, null),
                new NutritionEstimator.FoodInput("苹果两个", "h", null, null));
        NutritionEstimator.EstimateResult r = est.estimate(inputs);
        var riceBowl = r.items().get(0);
        assertThat(riceBowl.grams()).isEqualTo(200.0);
        assertThat(riceBowl.energyKcal()).isEqualTo(232.0);
        assertThat(riceBowl.proteinG()).isEqualTo(5.2);
        assertThat(riceBowl.carbG()).isEqualTo(51.8);
        var halfRice = r.items().get(1);
        assertThat(halfRice.grams()).isEqualTo(100.0);
        assertThat(halfRice.energyKcal()).isEqualTo(116.0);
        assertThat(halfRice.proteinG()).isEqualTo(2.6);
        // 别名「兰州拉面」匹配到库中「牛肉拉面」，按碗 450 克折算：132*4.5=594 千卡，蛋白 6*4.5=27g
        var noodles = r.items().get(2);
        assertThat(noodles.source()).isEqualTo("LIBRARY");
        assertThat(noodles.matchedName()).isEqualTo("牛肉拉面");
        assertThat(noodles.grams()).isEqualTo(450.0);
        assertThat(noodles.energyKcal()).isEqualTo(594.0);
        assertThat(noodles.proteinG()).isEqualTo(27.0);
        // 两个苹果：按「个」200 克 ×2 = 400 克 → 能量 53*4=212 千卡
        var apples = r.items().get(3);
        assertThat(apples.grams()).isEqualTo(400.0);
        assertThat(apples.energyKcal()).isEqualTo(212.0);
        assertThat(apples.proteinG()).isEqualTo(1.6);
        // 未匹配到的食物不会凭空有值
        assertThat(r.items()).allMatch(NutritionEstimator.EstimateItem::known);
    }

    @Test
    @DisplayName("食物营养库为唯一数据源：库为空时所有未带菜品档案的食物均为未收录（不在代码里写死食物表）")
    void emptyLibraryMeansUnknown() {
        NutritionEstimator est = estimator(props(false), (s, p) -> "", List.of());
        NutritionEstimator.EstimateResult r = est.estimate(List.of(
                new NutritionEstimator.FoodInput("米饭一碗", "h", null, null),
                new NutritionEstimator.FoodInput("鸡胸肉 150 克", "h", null, null)));
        assertThat(r.source()).isEqualTo("UNKNOWN");
        assertThat(r.items()).allMatch(i -> !i.known() && i.source().equals("UNKNOWN"));
        assertThat(r.totalEnergyKcal()).isZero();
        assertThat(r.totalProteinG()).isZero();
    }

    @Test
    @DisplayName("模型输出合规：按输入顺序校验并采用完整营养成分表，合计由服务端累加")
    void validModelOutputAccepted() {
        AtomicReference<String> seenSystem = new AtomicReference<>();
        AtomicReference<String> seenPayload = new AtomicReference<>();
        ReportModelClient client = (sys, payload) -> {
            seenSystem.set(sys);
            seenPayload.set(payload);
            return "{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":560.0,\"proteinG\":18.5,\"fatG\":20.0,\"carbG\":72.0,\"sodiumMg\":1600.0},"
                    + "{\"name\":\"煎饼 250 克\",\"energyKcal\":420.0,\"proteinG\":12.0,\"fatG\":16.0,\"carbG\":52.0,\"sodiumMg\":800.0}]}";
        };
        List<NutritionEstimator.FoodInput> inputs = List.of(
                new NutritionEstimator.FoodInput("螺蛳粉", "按输入描述估算", null, null),
                new NutritionEstimator.FoodInput("煎饼 250 克", "按输入描述估算", null, null));
        NutritionEstimator.EstimateResult r = estimator(props(true), client, library()).estimate(inputs);
        assertThat(r.source()).isEqualTo("MODEL");
        assertThat(r.modelName()).isEqualTo("deepseek-flash");
        assertThat(r.fallbackReason()).isNull();
        assertThat(r.items()).allMatch(NutritionEstimator.EstimateItem::known);
        assertThat(r.items()).allMatch(i -> i.source().equals("MODEL"));
        assertThat(r.items().get(1).grams()).isEqualTo(250.0);
        assertThat(r.totalEnergyKcal()).isEqualTo(980.0);
        assertThat(r.totalProteinG()).isEqualTo(30.5);
        assertThat(r.totalFatG()).isEqualTo(36.0);
        assertThat(r.totalCarbG()).isEqualTo(124.0);
        assertThat(r.totalSodiumMg()).isEqualTo(2400.0);
        assertThat(seenSystem.get()).contains("nutrition-estimate-v2").contains("energyKcal").contains("纯 JSON");
        // 载荷仅含食物名称与提示，不含学生身份信息
        assertThat(seenPayload.get()).contains("\"name\":\"螺蛳粉\"").contains("\"hint\":").doesNotContain("student");
    }

    @Test
    @DisplayName("主模型失败后路由到备用模型：采用备用模型输出并记录实际模型名与切换提示")
    void routedModelOutputAccepted() {
        ReportModelClient routed = new ReportModelClient() {
            @Override
            public String generate(String systemPrompt, String userPayload) {
                throw new AssertionError("应调用 generateWithMeta 以获取实际应答的模型信息");
            }

            @Override
            public ModelCallResult generateWithMeta(String systemPrompt, String userPayload) {
                return new ModelCallResult("{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":560.0,\"proteinG\":18.0,"
                        + "\"fatG\":20.0,\"carbG\":72.0,\"sodiumMg\":1500.0}]}", "zhipu", "glm-5.3-flash");
            }
        };
        NutritionEstimator.EstimateResult r = estimator(props(true), routed, library())
                .estimate(List.of(new NutritionEstimator.FoodInput("螺蛳粉", "h", null, null)));
        assertThat(r.source()).isEqualTo("MODEL");
        assertThat(r.modelName()).isEqualTo("glm-5.3-flash");
        assertThat(r.fallbackReason()).isNull();
        assertThat(r.routeNote()).contains("deepseek-flash").contains("glm-5.3-flash").contains("zhipu");
        assertThat(r.totalEnergyKcal()).isEqualTo(560.0);
    }

    @Test
    @DisplayName("手动切换模型：记录手动切换提示，不再显示“主模型失败自动切换”")
    void manuallyRoutedModelOutputAccepted() {
        ReportModelClient routed = new ReportModelClient() {
            @Override
            public String generate(String systemPrompt, String userPayload) {
                throw new AssertionError("应调用 generateWithMeta 以获取实际应答的模型信息");
            }

            @Override
            public ModelCallResult generateWithMeta(String systemPrompt, String userPayload) {
                return new ModelCallResult("{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":560.0,\"proteinG\":18.0,"
                        + "\"fatG\":20.0,\"carbG\":72.0,\"sodiumMg\":1500.0}]}", "zhipu", "glm-5.3-flash", true);
            }
        };
        NutritionEstimator.EstimateResult r = estimator(props(true), routed, library())
                .estimate(List.of(new NutritionEstimator.FoodInput("螺蛳粉", "h", null, null)));
        assertThat(r.source()).isEqualTo("MODEL");
        assertThat(r.modelName()).isEqualTo("glm-5.3-flash");
        assertThat(r.routeNote()).contains("已手动切换").contains("glm-5.3-flash").contains("zhipu")
                .doesNotContain("自动切换至备用模型");
    }

    @Test
    @DisplayName("模型调用失败（如 HTTP 402）：营养库命中项仍可用，未收录项保持未知并保留失败原因")
    void httpErrorKeepsLibraryItemsAndMarksUnknown() {
        ReportModelClient client = (sys, payload) -> {
            throw new ModelCallException("HTTP_ERROR", "模型服务返回 HTTP 402");
        };
        List<NutritionEstimator.FoodInput> inputs = List.of(
                new NutritionEstimator.FoodInput("米饭一碗", "h", null, null),
                new NutritionEstimator.FoodInput("螺蛳粉", "h", null, null));
        NutritionEstimator.EstimateResult r = estimator(props(true), client, library()).estimate(inputs);
        assertThat(r.source()).isEqualTo("LIBRARY");
        assertThat(r.modelName()).isNull();
        assertThat(r.fallbackReason()).isEqualTo("HTTP_ERROR");
        assertThat(r.fallbackDetail()).contains("模型服务返回 HTTP 402");
        assertThat(r.items().get(0).known()).isTrue();
        assertThat(r.items().get(0).source()).isEqualTo("LIBRARY");
        assertThat(r.items().get(1).known()).isFalse();
        assertThat(r.items().get(1).source()).isEqualTo("UNKNOWN");
        assertThat(r.totalEnergyKcal()).isEqualTo(232.0);
        assertThat(r.totalProteinG()).isEqualTo(5.2);
    }

    @Test
    @DisplayName("模型输出不合规：Markdown / 额外字段 / 数量或名称不一致 / 非数字 / 越界 均不采用")
    void invalidModelOutputsRejected() {
        NutritionEstimator est = estimator(props(true), (s, p) -> "", library());
        List<NutritionEstimator.FoodInput> inputs = List.of(
                new NutritionEstimator.FoodInput("螺蛳粉", "h", null, null),
                new NutritionEstimator.FoodInput("煎饼", "h", null, null));
        String okSecond = "{\"name\":\"煎饼\",\"energyKcal\":420.0,\"proteinG\":12.0,\"fatG\":16.0,\"carbG\":52.0,\"sodiumMg\":800.0}";

        assertThat(est.validate("```json\n{\"items\":[]}\n```", inputs).reason()).isEqualTo("NON_JSON");
        assertThat(est.validate("不是 JSON", inputs).reason()).isEqualTo("INVALID_JSON");
        assertThat(est.validate("{\"items\":[],\"advice\":\"少吃\"}", inputs).reason()).isEqualTo("EXTRA_FIELD");
        assertThat(est.validate("{\"result\":[]}", inputs).reason()).isEqualTo("EXTRA_FIELD");
        assertThat(est.validate("{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":560.0,\"proteinG\":18.5,\"fatG\":20.0,\"carbG\":72.0}]}", inputs).reason())
                .isEqualTo("ITEM_COUNT_MISMATCH");
        assertThat(est.validate("{\"items\":[{\"name\":\"面条\",\"energyKcal\":560.0,\"proteinG\":18.5,\"fatG\":20.0,\"carbG\":72.0}," + okSecond + "]}", inputs).reason())
                .isEqualTo("ITEM_NAME_MISMATCH");
        assertThat(est.validate("{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":\"560\",\"proteinG\":18.5,\"fatG\":20.0,\"carbG\":72.0}," + okSecond + "]}", inputs).reason())
                .isEqualTo("INVALID_NUMBER");
        assertThat(est.validate("{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":560.0,\"proteinG\":301.0,\"fatG\":20.0,\"carbG\":72.0}," + okSecond + "]}", inputs).reason())
                .isEqualTo("OUT_OF_RANGE");
        assertThat(est.validate("{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":560.0,\"proteinG\":-1.0,\"fatG\":20.0,\"carbG\":72.0}," + okSecond + "]}", inputs).reason())
                .isEqualTo("OUT_OF_RANGE");

        // 端到端：模型给出额外字段 → 不采用，未收录项保持未知且原因可区分
        ReportModelClient extra = (s, p) -> "{\"items\":[{\"name\":\"螺蛳粉\",\"energyKcal\":560.0,\"proteinG\":18.5,"
                + "\"fatG\":20.0,\"carbG\":72.0,\"kcal\":560}," + okSecond + "]}";
        NutritionEstimator.EstimateResult r = estimator(props(true), extra, library()).estimate(inputs);
        assertThat(r.source()).isEqualTo("UNKNOWN");
        assertThat(r.fallbackReason()).isEqualTo("EXTRA_FIELD");
        assertThat(r.fallbackDetail()).contains("未通过校验");
        assertThat(r.items()).allMatch(i -> !i.known());
    }

    @Test
    @DisplayName("过敏原：菜品档案与营养库保留标注，NONE 占位被过滤，模型估算与未收录项不判断过敏原")
    void allergensComeOnlyFromArchiveAndLibrary() {
        FoodLibraryItem noodle = food(9L, "螺蛳粉", "柳州螺蛳粉", "MIXED", 120.0, 5.0, 4.0, 18.0, 500.0, 500,
                "[{\"label\":\"碗\",\"grams\":500}]");
        noodle.setAllergens("PEANUT,SOY");
        noodle.setAllergenInfoComplete(false);
        FoodLibraryItem rice = food(1L, "米饭", "白米饭", "STAPLE", 116.0, 2.6, 0.3, 25.9, 1.0, 200,
                "[{\"label\":\"碗\",\"grams\":200}]");
        ReportModelClient ok = (s, p) -> "{\"items\":[{\"name\":\"神秘料理\",\"energyKcal\":300.0,\"proteinG\":10.0,"
                + "\"fatG\":8.0,\"carbG\":40.0,\"sodiumMg\":600.0}]}";
        List<NutritionEstimator.FoodInput> inputs = List.of(
                new NutritionEstimator.FoodInput("番茄炒蛋", "h", "D_TOMATO_EGG", riceArchive(),
                        List.of("EGG"), true),
                new NutritionEstimator.FoodInput("螺蛳粉一碗", "h", null, null),
                new NutritionEstimator.FoodInput("米饭一碗", "h", null, null),
                new NutritionEstimator.FoodInput("神秘料理", "h", null, null));
        NutritionEstimator.EstimateResult r = estimator(props(true), ok, List.of(noodle, rice)).estimate(inputs);
        // 菜品档案：保留传入的过敏原与完整性
        assertThat(r.items().get(0).source()).isEqualTo("DISH");
        assertThat(r.items().get(0).allergens()).containsExactly("EGG");
        assertThat(r.items().get(0).allergenInfoComplete()).isTrue();
        // 营养库：拆分编码并保留“信息不完整”
        assertThat(r.items().get(1).source()).isEqualTo("LIBRARY");
        assertThat(r.items().get(1).allergens()).containsExactly("PEANUT", "SOY");
        assertThat(r.items().get(1).allergenInfoComplete()).isFalse();
        // 营养库 NONE：过滤占位
        assertThat(r.items().get(2).allergens()).isEmpty();
        assertThat(r.items().get(2).allergenInfoComplete()).isTrue();
        // 模型估算：不判断过敏原
        assertThat(r.items().get(3).source()).isEqualTo("MODEL");
        assertThat(r.items().get(3).allergens()).isEmpty();
        assertThat(r.items().get(3).allergenInfoComplete()).isFalse();
    }
}