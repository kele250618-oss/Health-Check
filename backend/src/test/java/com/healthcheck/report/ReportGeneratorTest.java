package com.healthcheck.report;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.config.AppProperties;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class ReportGeneratorTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private ReportModelClient client;
    private AppProperties properties;
    private ReportGenerator generator;
    private ReportPromptContext context;

    @BeforeEach
    void setUp() {
        client = mock(ReportModelClient.class);
        properties = new AppProperties();
        properties.getModel().setExternalEnabled(true);
        properties.getModel().setName("fake-model");
        properties.getModel().setPromptVersion("v1");
        generator = new ReportGenerator(client, properties, objectMapper);
        context = new ReportPromptContext("DEMO",
                List.of(
                        new ReportPromptContext.Fact("F1", "run50", "50 米跑", new BigDecimal("80.0")),
                        new ReportPromptContext.Fact("F2", "jump", "立定跳远", new BigDecimal("90.0"))),
                List.of(new ReportPromptContext.Change("F3", "run50", "50 米跑", new BigDecimal("10.0"))),
                List.of(
                        new ReportPromptContext.Tip("T01", "run50", "短跑专项练习", "短跑练习原文"),
                        new ReportPromptContext.Tip("T03", "jump", "下肢力量基础", "跳跃练习原文"),
                        new ReportPromptContext.Tip("T05", null, "规律运动与恢复", "通用恢复建议原文")));
    }

    private JsonNode contentJson(ReportGenerationOutcome outcome) throws Exception {
        return objectMapper.readTree(outcome.contentJson());
    }

    private void stubModel(String content) {
        when(client.generateWithMeta(anyString(), anyString())).thenReturn(new ModelCallResult(content, null, null));
    }

    private void stubModelError(ModelCallException ex) {
        when(client.generateWithMeta(anyString(), anyString())).thenThrow(ex);
    }

    @Test
    @DisplayName("模型路由到备用模型：报告记录实际应答的模型名（如 glm-5.3-flash）")
    void routedModelNameIsRecorded() throws Exception {
        when(client.generateWithMeta(anyString(), anyString())).thenReturn(new ModelCallResult(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T01\",\"summary\":\"立定跳远表现相对较好，可优先关注短跑。\"}",
                "zhipu", "glm-5.3-flash"));
        ReportGenerationOutcome outcome = generator.generate(context);
        assertThat(outcome.status()).isEqualTo("COMPLETED");
        assertThat(outcome.modelName()).isEqualTo("glm-5.3-flash");
        assertThat(outcome.fallbackReason()).isNull();
    }

    @Test
    @DisplayName("合法模型输出：通过字段、事实、排序与白名单校验，数字与建议原文由程序填入")
    void validModelOutputAcceptedAndResolvedByServer() throws Exception {
        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T01\",\"summary\":\"立定跳远表现相对较好，可优先关注短跑。\"}");

        ReportGenerationOutcome outcome = generator.generate(context);
        assertThat(outcome.status()).isEqualTo("COMPLETED");
        assertThat(outcome.modelName()).isEqualTo("fake-model");
        assertThat(outcome.fallbackReason()).isNull();
        JsonNode content = contentJson(outcome);
        assertThat(content.path("source").asText()).isEqualTo("MODEL");
        assertThat(content.path("focus").asText()).isEqualTo("run50");
        assertThat(content.path("strength").asText()).isEqualTo("jump");
        assertThat(content.path("tip").asText()).isEqualTo("T01");
        assertThat(content.path("facts")).extracting(JsonNode::asText).containsExactly("F1", "F2");
        // 数字与建议原文由服务端从已审核白名单填入，不采用模型输出的任何数字或建议文本
        assertThat(content.path("resolved").path("facts").get(0).path("text").asText()).isEqualTo("50 米跑：80.0 分");
        assertThat(content.path("resolved").path("facts").get(1).path("text").asText()).isEqualTo("立定跳远：90.0 分");
        assertThat(content.path("resolved").path("tipText").asText()).isEqualTo("短跑练习原文");
        assertThat(content.path("resolved").path("tipTitle").asText()).isEqualTo("短跑专项练习");
    }

    @Test
    @DisplayName("T05 模型超时：回退固定模板并记录 TIMEOUT")
    void timeoutFallsBackToTemplate() throws Exception {
        stubModelError(new ModelCallException("TIMEOUT", "模型调用超时"));
        ReportGenerationOutcome outcome = generator.generate(context);
        assertThat(outcome.status()).isEqualTo("FALLBACK");
        assertThat(outcome.modelName()).isEqualTo("template-v1");
        assertThat(outcome.fallbackReason()).isEqualTo("TIMEOUT");
        assertThat(outcome.errorDetail()).contains("fake-model").contains("超时");
        JsonNode content = contentJson(outcome);
        assertThat(content.path("source").asText()).isEqualTo("TEMPLATE");
        assertThat(content.path("summary").asText()).contains("立定跳远").contains("50 米跑");
        assertThat(content.path("summary").asText()).doesNotContain("1", "2", "3", "8", "9");
        assertThat(content.path("focus").asText()).isEqualTo("run50");
        assertThat(content.path("strength").asText()).isEqualTo("jump");
        assertThat(content.path("tip").asText()).isEqualTo("T01");
    }

    @Test
    @DisplayName("T05 返回未知事实编号：回退固定模板并记录 UNKNOWN_FACT")
    void unknownFactFallsBackToTemplate() throws Exception {
        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\",\"F9\"],\"tip\":\"T01\",\"summary\":\"立定跳远表现较好，可关注短跑。\"}");
        ReportGenerationOutcome outcome = generator.generate(context);
        assertThat(outcome.status()).isEqualTo("FALLBACK");
        assertThat(outcome.fallbackReason()).isEqualTo("UNKNOWN_FACT");
        assertThat(outcome.modelName()).isEqualTo("template-v1");
        assertThat(contentJson(outcome).path("source").asText()).isEqualTo("TEMPLATE");
        assertThat(contentJson(outcome).path("facts")).extracting(JsonNode::asText).containsExactly("F1", "F2");
    }

    @Test
    @DisplayName("T05 返回非 JSON：回退固定模板并记录 INVALID_JSON")
    void nonJsonFallsBackToTemplate() throws Exception {
        stubModel("立定跳远很好，建议多练短跑。");
        ReportGenerationOutcome outcome = generator.generate(context);
        assertThat(outcome.status()).isEqualTo("FALLBACK");
        assertThat(outcome.fallbackReason()).isEqualTo("INVALID_JSON");
        JsonNode content = contentJson(outcome);
        assertThat(content.path("source").asText()).isEqualTo("TEMPLATE");
        assertThat(content.path("summary").asText()).contains("立定跳远");
    }

    @Test
    @DisplayName("Markdown 代码块、字段缺失或多余字段均按格式错误回退")
    void invalidShapeFallsBack() {
        stubModel(
                "```json\n{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T01\",\"summary\":\"可关注短跑。\"}\n```");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("INVALID_JSON");

        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T01\",\"summary\":\"可关注短跑。\",\"score\":99}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("INVALID_SHAPE");

        stubModel("{\"focus\":\"run50\"}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("INVALID_SHAPE");
    }

    @Test
    @DisplayName("事实归属、强弱排序、建议白名单与摘要数字校验不通过时均回退")
    void semanticRulesEnforced() {
        // facts 未包含 strength 对应事实
        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\"],\"tip\":\"T01\",\"summary\":\"立定跳远表现较好，可关注短跑。\"}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("FACT_MISMATCH");

        // strength 得分低于 focus
        stubModel(
                "{\"focus\":\"jump\",\"strength\":\"run50\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T05\",\"summary\":\"短跑表现较好，可关注跳远。\"}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("FACT_ORDER");

        // 未知建议编号
        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T99\",\"summary\":\"立定跳远表现较好，可关注短跑。\"}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("TIP_NOT_ALLOWED");

        // 建议 T03 仅适用于 jump，但 focus 为 run50 -> 白名单归属不匹配
        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T03\",\"summary\":\"立定跳远表现较好，可关注短跑。\"}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("TIP_NOT_ALLOWED");

        // summary 含数字（模型不得自行生成数字）
        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\"],\"tip\":\"T01\",\"summary\":\"立定跳远高出 10 分，可关注短跑。\"}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("SUMMARY_INVALID");

        // focus 与 strength 相同（存在多个项目时不允许）
        stubModel(
                "{\"focus\":\"jump\",\"strength\":\"jump\",\"facts\":[\"F2\"],\"tip\":\"T05\",\"summary\":\"立定跳远表现较好，可继续关注。\"}");
        assertThat(generator.generate(context).fallbackReason()).isEqualTo("FACT_ORDER");

        // 允许引用变化事实 F3，但 facts 仍必须覆盖 focus/strength 的基础事实
        stubModel(
                "{\"focus\":\"run50\",\"strength\":\"jump\",\"facts\":[\"F1\",\"F2\",\"F3\"],\"tip\":\"T05\",\"summary\":\"立定跳远表现较好，短跑仍有提升空间。\"}");
        ReportGenerationOutcome outcome = generator.generate(context);
        assertThat(outcome.status()).isEqualTo("COMPLETED");
        assertThat(outcome.contentJson()).contains("与上一可比版本相比");
    }

    @Test
    @DisplayName("外部调用默认关闭：不调用模型客户端，直接回退固定模板")
    void externalDisabledUsesTemplateWithoutCallingClient() throws Exception {
        properties.getModel().setExternalEnabled(false);
        ReportGenerationOutcome outcome = generator.generate(context);
        verifyNoInteractions(client);
        assertThat(outcome.status()).isEqualTo("FALLBACK");
        assertThat(outcome.fallbackReason()).isEqualTo("EXTERNAL_DISABLED");
        assertThat(outcome.modelName()).isEqualTo("template-v1");
        assertThat(contentJson(outcome).path("source").asText()).isEqualTo("TEMPLATE");
    }

    @Test
    @DisplayName("模型输入仅含项目编码、得分、可比变化与建议编号，不含姓名、学号、班级或项目名")
    void payloadContainsNoPersonalOrFreeTextData() {
        String payload = generator.buildPayload(context);
        assertThat(payload).contains("F1", "F2", "F3", "run50", "jump", "80.0", "90.0", "T01", "T05");
        assertThat(payload).doesNotContain("50 米跑", "立定跳远", "学生", "student_", "班级", "姓名", "短跑练习原文");
    }

    @Test
    @DisplayName("模板按得分最高/最低项目选择优势与可关注项目并挑选对应建议")
    void templateSelectionRules() throws Exception {
        properties.getModel().setExternalEnabled(false);
        ReportPromptContext lowRun = new ReportPromptContext("DEMO",
                List.of(
                        new ReportPromptContext.Fact("F1", "run50", "50 米跑", new BigDecimal("70.0")),
                        new ReportPromptContext.Fact("F2", "jump", "立定跳远", new BigDecimal("80.0"))),
                List.of(),
                context.tips());
        ReportGenerationOutcome outcome = generator.generate(lowRun);
        JsonNode content = contentJson(outcome);
        assertThat(content.path("focus").asText()).isEqualTo("run50");
        assertThat(content.path("strength").asText()).isEqualTo("jump");
        assertThat(content.path("tip").asText()).isEqualTo("T01");
    }
}
