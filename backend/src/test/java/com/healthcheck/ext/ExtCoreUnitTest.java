package com.healthcheck.ext;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.dto.ResultView;
import com.healthcheck.ext.domain.ExtFeatureFlag;
import com.healthcheck.ext.domain.ExtLlmProviderCfg;
import com.healthcheck.ext.mapper.ExtFeatureFlagMapper;
import com.healthcheck.ext.service.AmapCoordinateConverter;
import com.healthcheck.ext.service.ExtFeatureFlagService;
import com.healthcheck.ext.service.AmapVenueService;
import com.healthcheck.ext.service.ExtCircuitBreakerService;
import com.healthcheck.ext.service.ExtConflictDetector;
import com.healthcheck.ext.service.ExtCryptoService;
import com.healthcheck.ext.service.ExtDesensitizationGateway;
import com.healthcheck.ext.service.ExtFittVpValidator;
import com.healthcheck.ext.service.ExtJsonUtils;
import com.healthcheck.mapper.ItemMapper;
import com.healthcheck.mapper.ResultMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ExtCoreUnitTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    @DisplayName("API Key AES-GCM 加密/解密/掩码；错误主密钥不可解密")
    void cryptoRoundTripAndMask() {
        AppProperties props = new AppProperties();
        props.getExtV2().setCryptoKey("unit-test-key-abcdefghijklmnop");
        ExtCryptoService crypto = new ExtCryptoService(props);
        String cipher = crypto.encrypt("sk-deepseek-super-secret-123456");
        assertThat(cipher).startsWith("v1:").doesNotContain("super-secret");
        assertThat(crypto.decrypt(cipher)).isEqualTo("sk-deepseek-super-secret-123456");
        String masked = crypto.maskCipher(cipher);
        assertThat(masked).contains("****").doesNotContain("super-secret");

        AppProperties other = new AppProperties();
        other.getExtV2().setCryptoKey("another-key-0000000000000000");
        ExtCryptoService otherCrypto = new ExtCryptoService(other);
        assertThatThrownBy(() -> otherCrypto.decrypt(cipher)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("滑动窗口熔断：达到阈值开启，成功后清零，窗口外失败不计入")
    void circuitBreakerWindow() throws Exception {
        ExtCircuitBreakerService cb = new ExtCircuitBreakerService();
        ExtLlmProviderCfg cfg = new ExtLlmProviderCfg();
        cfg.setId(7L);
        cfg.setCbErrorThreshold(2);
        cfg.setCbWindowSeconds(10);
        cfg.setCbCooldownSeconds(5);
        assertThat(cb.isOpen(7L)).isFalse();
        assertThat(cb.recordFailure(cfg, "TIMEOUT").openedNow()).isFalse();
        assertThat(cb.recordFailure(cfg, "SERVER_ERROR").openedNow()).isTrue();
        assertThat(cb.isOpen(7L)).isTrue();
        cb.recordSuccess(7L);
        assertThat(cb.isOpen(7L)).isFalse();
        assertThat(cb.recordFailure(cfg, "TIMEOUT").openedNow()).isFalse();
    }

    @Test
    @DisplayName("FITT-VP 阈值校验：MEDIUM 强度上限 4，缺停止信号/出现冲刺表述均拒绝")
    void fittVpValidatorThresholds() throws Exception {
        ExtFittVpValidator validator = new ExtFittVpValidator(objectMapper);
        String ok = """
                {"focusItems":["run50"],
                 "frequency":{"sessionsPerWeek":3,"note":"从每周三次开始"},
                 "intensity":{"rpeLow":2,"rpeHigh":4,"note":"以能对话为宜"},
                 "time":{"minutesLow":20,"minutesHigh":30,"note":"含热身放松"},
                 "type":{"aerobic":["快走"],"strength":["徒手深蹲"],"flexibility":["拉伸"]},
                 "volume":{"weeklyMinutesLow":60,"weeklyMinutesHigh":90,"note":"先稳定频次"},
                 "progression":{"note":"四周内保持同一范围，不自动加量，调整须经教师复核"},
                 "safety":["如出现胸痛或头晕，立即停止并报告体育教师"]}
                """;
        var pass = validator.validate(objectMapper.readTree(ok), "MEDIUM", List.of("run50", "jump"));
        assertThat(pass.valid()).isTrue();
        assertThat(pass.normalized().path("focusItems").get(0).asText()).isEqualTo("run50");

        String tooHard = ok.replace("\"rpeHigh\":4", "\"rpeHigh\":5");
        assertThat(validator.validate(objectMapper.readTree(tooHard), "MEDIUM", List.of("run50", "jump")).valid()).isFalse();

        String noSafety = ok.replace("立即停止并报告体育教师", "报告体育教师");
        assertThat(validator.validate(objectMapper.readTree(noSafety), "MEDIUM", List.of("run50", "jump")).valid()).isFalse();

        String sprint = ok.replace("快走", "冲刺跑");
        assertThat(validator.validate(objectMapper.readTree(sprint), "MEDIUM", List.of("run50", "jump")).valid()).isFalse();
    }

    @Test
    @DisplayName("冲突比对：AI 分数与规则不一致被识别；一致则无冲突；规则回退内容自身一致")
    void conflictDetector() throws Exception {
        ResultMapper resultMapper = mock(ResultMapper.class);
        ExtDesensitizationGateway gateway = new ExtDesensitizationGateway(resultMapper, mock(ItemMapper.class), objectMapper);
        ExtConflictDetector detector = new ExtConflictDetector(gateway, new ExtJsonUtils(objectMapper), objectMapper);
        TestRecord test = new TestRecord();
        test.setId(99L);
        test.setStudentId(4L);
        test.setTotal(new BigDecimal("80.0"));
        test.setGrade("良好");
        ResultView r = new ResultView();
        r.setItemCode("run50");
        r.setItemName("50 米跑");
        r.setValue(new BigDecimal("8.50"));
        r.setUnit("s");
        r.setPoints(new BigDecimal("80.00"));
        r.setWeight(new BigDecimal("0.4000"));
        r.setContribution(new BigDecimal("32.0000"));
        var snapshot = new ExtDesensitizationGateway.Snapshot(test, List.of(r), "{}", List.of(), List.of(),
                List.of(), List.of("run50"), List.of("50 米跑"));

        String good = """
                {"summary":"本次体测总分80分，整体处于良好水平，建议在教师指导下巩固薄弱项目。","strengths":["50米跑达到80分"],
                 "suggestions":["在体育教师指导和健康筛查前提下安排基础练习。"],
                 "numericClaims":[{"itemCode":"run50","points":80},{"itemCode":"TOTAL","points":80}]}
                """;
        var ok = detector.validateReport(snapshot, good);
        assertThat(ok.valid()).isTrue();
        assertThat(ok.conflicts()).isEmpty();

        String wrong = good.replace("\"points\":80", "\"points\":95");
        var bad = detector.validateReport(snapshot, wrong);
        assertThat(bad.valid()).isTrue();
        assertThat(bad.conflicts()).isNotEmpty();
        assertThat(bad.conflicts().get(0).type()).isEqualTo("ITEM_MISMATCH");
        assertThat(bad.conflicts().get(0).actual()).isEqualTo("80");

        String fallback = detector.buildRuleFallbackReport(snapshot);
        JsonNode fb = objectMapper.readTree(fallback);
        assertThat(fb.path("summary").asText()).contains("80");
        var fbCheck = detector.validateReport(snapshot, fallback);
        assertThat(fbCheck.valid()).isTrue();
        assertThat(fbCheck.conflicts()).isEmpty();
    }

    @Test
    @DisplayName("高德距离计算：同点 0 米，纬度 0.001 度约 111 米")
    void haversineDistance() {
        assertThat(AmapVenueService.haversineMeters(119.4, 26.08, 119.4, 26.08)).isZero();
        int d = AmapVenueService.haversineMeters(119.4, 26.08, 119.4, 26.081);
        assertThat(d).isBetween(105, 118);
    }

    @Test
    @DisplayName("SSRF 防护（V2.1）：默认生产模式拒绝 http、回环、内网、云元数据与 userInfo 地址")
    void endpointGuardBlocksSsrf() {
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("http://127.0.0.1:8080/v1", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("http://169.254.169.254/latest/meta-data/", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("https://169.254.169.254/v1", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("https://10.0.0.1/v1", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("https://192.168.1.10/v1", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("https://[::1]/v1", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("https://localhost/v1", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("file:///etc/passwd", false))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> com.healthcheck.ext.service.ExtEndpointGuard.validate("https://user:pass@93.184.216.34/v1", false))
                .isInstanceOf(IllegalArgumentException.class);
        // 公网 IP + HTTPS 允许；仅显式 allowPrivateEndpoints=true 时允许本地 Mock
        com.healthcheck.ext.service.ExtEndpointGuard.validate("https://93.184.216.34/v1", false);
        com.healthcheck.ext.service.ExtEndpointGuard.validate("http://127.0.0.1:8080/v1", true);
    }

    @Test
    @DisplayName("智谱配额错误码 1308/1310（V2.1）：零重试直接标记 QUOTA_EXCEEDED 且不触发熔断计数")
    void zhipuQuotaCodeClassifiedWithoutRetry() throws Exception {
        com.sun.net.httpserver.HttpServer server = com.sun.net.httpserver.HttpServer.create(
                new java.net.InetSocketAddress("127.0.0.1", 0), 0);
        java.util.concurrent.atomic.AtomicInteger hits = new java.util.concurrent.atomic.AtomicInteger();
        server.createContext("/chat/completions", ex -> {
            hits.incrementAndGet();
            byte[] body = "{\"error\":{\"code\":\"1308\",\"message\":\"quota reached\"}}"
                    .getBytes(java.nio.charset.StandardCharsets.UTF_8);
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(429, body.length);
            ex.getResponseBody().write(body);
            ex.close();
        });
        server.start();
        try {
            int port = server.getAddress().getPort();
            var provider = new com.healthcheck.ext.llm.ZhipuProvider(objectMapper);
            var target = new com.healthcheck.ext.llm.ILLMProvider.ExtProviderTarget(
                    "zhipu", "http://127.0.0.1:" + port, "glm-5.3-flash", "mock-key", 3000, 3, true);
            var req = new com.healthcheck.ext.llm.ILLMProvider.LlmCallRequest(target, "sys json", "user", null);
            assertThatThrownBy(() -> provider.invokeStructured(req))
                    .isInstanceOf(com.healthcheck.ext.llm.LlmProviderException.class)
                    .hasMessageContaining("1308")
                    .matches(e -> {
                        var ex = (com.healthcheck.ext.llm.LlmProviderException) e;
                        return "QUOTA_EXCEEDED".equals(ex.getReason()) && !ex.isCircuitEligible();
                    });
            assertThat(hits.get()).isEqualTo(1);
        } finally {
            server.stop(0);
        }
    }

    @Test
    @DisplayName("Task A：WGS-84 → GCJ-02 坐标转换、境外保持原值与福州参考点")
    void wgs84ToGcj02() {
        double[] fuzhou = AmapCoordinateConverter.wgs84ToGcj02(119.4005, 26.0805);
        assertThat(fuzhou[0]).isCloseTo(119.4054427, org.assertj.core.data.Offset.offset(0.000001));
        assertThat(fuzhou[1]).isCloseTo(26.0775420, org.assertj.core.data.Offset.offset(0.000001));
        double[] beijing = AmapCoordinateConverter.wgs84ToGcj02(116.397428, 39.90923);
        assertThat(beijing[0]).isCloseTo(116.4036716, org.assertj.core.data.Offset.offset(0.000001));
        assertThat(beijing[1]).isCloseTo(39.9106335, org.assertj.core.data.Offset.offset(0.000001));
        double[] overseas = AmapCoordinateConverter.wgs84ToGcj02(2.3522, 48.8566);
        assertThat(overseas[0]).isEqualTo(2.3522);
        assertThat(overseas[1]).isEqualTo(48.8566);
    }

    @Test
    @DisplayName("Task C：灰度开关默认启用、GLOBAL/CLASS 覆盖、异常回退关闭与 10s 默认 TTL")
    void featureFlagResolutionAndFailureMode() {
        assertThat(ExtFeatureFlagService.DEFAULT_CACHE_TTL_MS).isEqualTo(10_000L);
        assertThat(ExtFeatureFlagService.flagKeyForBiz("REPORT_EXPLAIN")).isEqualTo("V2_REPORT_AI");
        assertThat(ExtFeatureFlagService.flagKeyForBiz("prescription")).isEqualTo("V2_PRESCRIPTION");
        assertThat(ExtFeatureFlagService.flagKeyForBiz("UNKNOWN")).isNull();

        AppProperties props = new AppProperties();
        props.getExtV2().setEnabled(true);
        assertThat(props.getExtV2().getFlagCacheTtlMs()).isEqualTo(10_000L);
        ExtFeatureFlagMapper mapper = mock(ExtFeatureFlagMapper.class);

        // 未配置任何行：默认启用
        when(mapper.findOne("V2_REPORT_AI", "CLASS", "1")).thenReturn(null);
        when(mapper.findOne("V2_REPORT_AI", "GLOBAL", "*")).thenReturn(null);
        ExtFeatureFlagService service = new ExtFeatureFlagService(mapper, props);
        assertThat(service.isEnabled("V2_REPORT_AI", 1L)).isTrue();
        service.invalidateAll();

        // GLOBAL 停用 → 默认关闭；CLASS 显式启用覆盖 GLOBAL
        ExtFeatureFlag globalOff = new ExtFeatureFlag();
        globalOff.setEnabled(false);
        ExtFeatureFlag classOn = new ExtFeatureFlag();
        classOn.setEnabled(true);
        when(mapper.findOne("V2_NUTRITION", "GLOBAL", "*")).thenReturn(globalOff);
        assertThat(service.isEnabled("V2_NUTRITION", 1L)).isFalse();

        service.invalidateAll();
        when(mapper.findOne("V2_NUTRITION", "CLASS", "1")).thenReturn(classOn);
        assertThat(service.isEnabled("V2_NUTRITION", 1L)).isTrue();
        assertThat(service.isEnabled("V2_NUTRITION", 2L)).isFalse();

        // 环境总开关关闭 → 直接关闭（纯规则）
        props.getExtV2().setEnabled(false);
        service.invalidateAll();
        assertThat(service.isEnabled("V2_REPORT_AI", null)).isFalse();

        // DB 异常 → 失败关闭（回退纯规则）
        props.getExtV2().setEnabled(true);
        service.invalidateAll();
        when(mapper.findOne("V2_VENUE", "GLOBAL", "*")).thenThrow(new RuntimeException("db down"));
        assertThat(service.isEnabled("V2_VENUE", null)).isFalse();
    }
}