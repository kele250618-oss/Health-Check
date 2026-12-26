package com.healthcheck.growth;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.growth.dto.FoodDtos;
import com.healthcheck.growth.mapper.FoodLibraryMapper;
import com.healthcheck.growth.service.FoodLibraryService;
import com.healthcheck.report.ModelCallException;
import com.healthcheck.report.ModelCallResult;
import com.healthcheck.report.ReportModelClient;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 食物营养库服务：大模型检索只产出草稿、不自动入库；外部模型关闭、调用失败、输出不合规与参数非法均返回明确错误码；
 * 成功路径使用提示词 food-lookup-v1 并严格校验字段白名单、条目顺序与数值范围。
 */
class FoodLibraryServiceTest {

    private static final String VALID_OUTPUT = """
            {"items":[
              {"name":"螺蛳粉","aliases":["螺蛳粉汤粉"],"category":"MIXED","energyKcal100g":142.0,"proteinG100g":4.1,"fatG100g":4.8,"carbG100g":21.6,"sodiumMg100g":610.0,"defaultServingG":450,"servingLabel":"一碗","servings":[{"label":"碗","grams":450},{"label":"小碗","grams":350}],"allergens":["GLUTEN","SHELLFISH"],"allergenInfoComplete":true,"note":"按带汤熟食估算"},
              {"name":"黄焖鸡米饭","aliases":[],"category":"MIXED","energyKcal100g":165.0,"proteinG100g":9.2,"fatG100g":6.4,"carbG100g":18.9,"sodiumMg100g":null,"defaultServingG":500,"servingLabel":"一份","servings":[{"label":"份","grams":500}],"allergens":["SOY"],"allergenInfoComplete":false}
            ]}""";

    private AppProperties props(boolean externalEnabled) {
        AppProperties p = new AppProperties();
        p.getModel().setExternalEnabled(externalEnabled);
        p.getModel().setName("deepseek-flash");
        return p;
    }

    private FoodLibraryService service(AppProperties props, ReportModelClient client) {
        FoodLibraryMapper mapper = mock(FoodLibraryMapper.class);
        Clock clock = Clock.fixed(Instant.parse("2026-12-25T08:00:00Z"), ZoneId.of("Asia/Shanghai"));
        return new FoodLibraryService(mapper, client, props, new ObjectMapper(), clock);
    }

    @Test
    @DisplayName("大模型检索成功：返回草稿与模型信息，提示词包含版本与输入名称，不写库")
    void llmLookupSuccessReturnsDrafts() {
        AtomicReference<String> prompt = new AtomicReference<>();
        AtomicReference<String> payload = new AtomicReference<>();
        ReportModelClient client = mock(ReportModelClient.class);
        when(client.generateWithMeta(anyString(), anyString())).thenAnswer(inv -> {
            prompt.set(inv.getArgument(0));
            payload.set(inv.getArgument(1));
            return new ModelCallResult(VALID_OUTPUT, "deepseek", "deepseek-flash");
        });
        FoodDtos.LlmLookupResponse res = service(props(true), client)
                .llmLookup(new FoodDtos.LlmLookupRequest(List.of("螺蛳粉", "黄焖鸡米饭")));

        assertThat(res.modelName()).isEqualTo("deepseek-flash");
        assertThat(res.provider()).isEqualTo("deepseek");
        assertThat(res.durationMs()).isGreaterThanOrEqualTo(0);
        assertThat(res.items()).hasSize(2);
        FoodDtos.FoodDraft first = res.items().get(0);
        assertThat(first.name()).isEqualTo("螺蛳粉");
        assertThat(first.category()).isEqualTo("MIXED");
        assertThat(first.energyKcal100g()).isEqualByComparingTo("142.00");
        assertThat(first.sodiumMg100g()).isEqualByComparingTo("610.00");
        assertThat(first.defaultServingG()).isEqualTo(450);
        assertThat(first.servings()).extracting(FoodDtos.ServingOption::label).containsExactly("碗", "小碗");
        assertThat(first.allergens()).containsExactly("GLUTEN", "SHELLFISH");
        FoodDtos.FoodDraft second = res.items().get(1);
        assertThat(second.sodiumMg100g()).isNull();
        assertThat(second.allergenInfoComplete()).isFalse();
        assertThat(second.allergens()).containsExactly("SOY");

        assertThat(prompt.get()).contains("food-lookup-v1").contains("只输出 JSON");
        assertThat(payload.get()).contains("螺蛳粉").contains("黄焖鸡米饭");
    }

    @Test
    @DisplayName("模型未返回实际模型名时回退到配置的模型名")
    void llmLookupFallsBackToConfiguredModelName() {
        ReportModelClient client = mock(ReportModelClient.class);
        when(client.generateWithMeta(anyString(), anyString()))
                .thenReturn(new ModelCallResult(VALID_OUTPUT, null, " "));
        FoodDtos.LlmLookupResponse res = service(props(true), client)
                .llmLookup(new FoodDtos.LlmLookupRequest(List.of("螺蛳粉", "黄焖鸡米饭")));
        assertThat(res.modelName()).isEqualTo("deepseek-flash");
    }

    @Test
    @DisplayName("外部模型未启用：返回 422 MODEL_UNAVAILABLE，不调用模型")
    void llmLookupDisabledReturnsModelUnavailable() {
        ReportModelClient client = mock(ReportModelClient.class);
        assertThatThrownBy(() -> service(props(false), client)
                .llmLookup(new FoodDtos.LlmLookupRequest(List.of("螺蛳粉"))))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getCode()).isEqualTo("MODEL_UNAVAILABLE");
                    assertThat(ex.getStatus().value()).isEqualTo(422);
                });
    }

    @Test
    @DisplayName("模型输出不合规：返回 422 MODEL_OUTPUT_INVALID，不产出任何草稿")
    void llmLookupInvalidOutputRejected() {
        ReportModelClient client = mock(ReportModelClient.class);
        when(client.generateWithMeta(anyString(), anyString()))
                .thenReturn(new ModelCallResult("```json\n" + VALID_OUTPUT + "\n```", "deepseek", "deepseek-flash"));
        assertThatThrownBy(() -> service(props(true), client)
                .llmLookup(new FoodDtos.LlmLookupRequest(List.of("螺蛳粉", "黄焖鸡米饭"))))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getCode()).isEqualTo("MODEL_OUTPUT_INVALID");
                    assertThat(ex.getMessage()).contains("NON_JSON");
                });
    }

    @Test
    @DisplayName("模型调用失败：返回 422 MODEL_CALL_FAILED")
    void llmLookupModelFailureReturnsCallFailed() {
        ReportModelClient client = mock(ReportModelClient.class);
        when(client.generateWithMeta(anyString(), anyString()))
                .thenThrow(new ModelCallException("UPSTREAM_ERROR", "HTTP 500"));
        assertThatThrownBy(() -> service(props(true), client)
                .llmLookup(new FoodDtos.LlmLookupRequest(List.of("螺蛳粉"))))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.getCode()).isEqualTo("MODEL_CALL_FAILED");
                    assertThat(ex.getMessage()).contains("HTTP 500");
                });
    }

    @Test
    @DisplayName("检索参数校验：空、重复、超过 5 个或名称过长返回 422 VALIDATION_ERROR")
    void llmLookupValidatesNames() {
        ReportModelClient client = mock(ReportModelClient.class);
        FoodLibraryService svc = service(props(true), client);
        assertThatThrownBy(() -> svc.llmLookup(new FoodDtos.LlmLookupRequest(List.of())))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getCode()).isEqualTo("VALIDATION_ERROR"));
        assertThatThrownBy(() -> svc.llmLookup(new FoodDtos.LlmLookupRequest(List.of("米饭", "米饭"))))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getCode()).isEqualTo("VALIDATION_ERROR"));
        assertThatThrownBy(() -> svc.llmLookup(new FoodDtos.LlmLookupRequest(
                List.of("一", "二", "三", "四", "五", "六"))))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getCode()).isEqualTo("VALIDATION_ERROR"));
        assertThatThrownBy(() -> svc.llmLookup(new FoodDtos.LlmLookupRequest(List.of("一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十多"))))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.getCode()).isEqualTo("VALIDATION_ERROR"));
    }

    @Test
    @DisplayName("输出校验：多余字段、数值越界、名称不一致均判定不合规")
    void validateLookupRejectsExtraFieldsOutOfRangeAndNameMismatch() {
        FoodLibraryService svc = service(props(false), mock(ReportModelClient.class));
        List<String> names = List.of("螺蛳粉", "黄焖鸡米饭");

        FoodLibraryService.ValidationResult extra = svc.validateLookup(
                VALID_OUTPUT.replace("\"note\":\"按带汤熟食估算\"", "\"note\":\"按带汤熟食估算\",\"advice\":\"减脂\"")
                        .replace("\"allergenInfoComplete\":false}", "\"allergenInfoComplete\":false,\"advice\":\"ok\"}"), names);
        assertThat(extra.valid()).isFalse();
        assertThat(extra.reason()).isEqualTo("EXTRA_FIELD");

        FoodLibraryService.ValidationResult range = svc.validateLookup(
                VALID_OUTPUT.replace("\"energyKcal100g\":142.0", "\"energyKcal100g\":1420.0"), names);
        assertThat(range.valid()).isFalse();

        FoodLibraryService.ValidationResult mismatch = svc.validateLookup(
                VALID_OUTPUT.replace("\"name\":\"黄焖鸡米饭\"", "\"name\":\"黄焖鸡\""), names);
        assertThat(mismatch.valid()).isFalse();
        assertThat(mismatch.reason()).isEqualTo("ITEM_NAME_MISMATCH");

        FoodLibraryService.ValidationResult banned = svc.validateLookup(
                VALID_OUTPUT.replace("按带汤熟食估算", "可治疗感冒"), names);
        assertThat(banned.valid()).isFalse();
        assertThat(banned.reason()).isEqualTo("BANNED_CONTENT");

        FoodLibraryService.ValidationResult ok = svc.validateLookup(VALID_OUTPUT, names);
        assertThat(ok.valid()).isTrue();
    }
}