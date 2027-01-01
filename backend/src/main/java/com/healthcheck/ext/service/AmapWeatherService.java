package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * 桌面 AI 小助手「小康」天气代理：只从后端读取高德 Web 服务 Key，桌面端不接触密钥。
 * - 调用高德 v3/weather/weatherInfo（extensions=base 实况）；
 * - 成功结果按 adcode 在进程内缓存（默认 30 分钟）；
 * - 未配置 AMAP_WEB_KEY 时返回明确的演示降级态；上游失败时返回可读降级态，不泄露 Key 或上游原文。
 */
@Service
public class AmapWeatherService {

    private static final Pattern ADCODE_PATTERN = Pattern.compile("^\\d{6}$");
    private static final Map<String, String> MUNICIPALITY_ADCODES = Map.of(
            "北京市", "110000",
            "天津市", "120000",
            "上海市", "310000",
            "重庆市", "500000");

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final Map<String, CachedWeather> cache = new ConcurrentHashMap<>();

    public AmapWeatherService(AppProperties appProperties, ObjectMapper objectMapper, Clock clock) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        this.clock = clock;
    }

    public record WeatherView(
            String adcode,
            String city,
            String province,
            String weather,
            String temperature,
            String windDirection,
            String windPower,
            String humidity,
            String reportTime,
            String advice,
            boolean degraded,
            boolean demo,
            String degradedReason,
            String degradedMessage,
            String source,
            LocalDateTime fetchedAt,
            LocalDateTime expiresAt,
            boolean cacheHit,
            boolean located
    ) {
    }

    private record RegeoResult(String districtAdcode, String province) {
    }

    private record CachedWeather(WeatherView view, LocalDateTime expiresAt) {
    }

    public WeatherView weather(String rawAdcode) {
        AppProperties.Amap amap = appProperties.getExtV2().getAmap();
        String adcode = normalizeAdcode(rawAdcode, amap.getDefaultAdcode());
        LocalDateTime now = LocalDateTime.now(clock);

        CachedWeather cached = cache.get(adcode);
        if (cached != null) {
            if (now.isBefore(cached.expiresAt())) {
                return withCacheHit(cached.view(), true);
            }
            cache.remove(adcode, cached);
        }

        String apiKey = amap.getApiKey() == null ? "" : amap.getApiKey().trim();
        if (apiKey.isEmpty()) {
            return degraded(adcode, "AMAP_KEY_MISSING", true, "DEMO", now,
                    "天气服务未配置高德 Key，当前为演示降级态；请以现场天气为准。");
        }

        try {
            WeatherView fetched = fetchFromAmap(adcode, apiKey, amap, now);
            int ttlMinutes = Math.max(1, amap.getCacheTtlMinutes());
            LocalDateTime expiresAt = now.plusMinutes(ttlMinutes);
            WeatherView fresh = new WeatherView(fetched.adcode(), fetched.city(), fetched.province(),
                    fetched.weather(), fetched.temperature(), fetched.windDirection(), fetched.windPower(),
                    fetched.humidity(), fetched.reportTime(), fetched.advice(), false, false, null, null,
                    "AMAP", now, expiresAt, false, false);
            cache.put(adcode, new CachedWeather(fresh, expiresAt));
            if (cache.size() > 128) {
                cache.entrySet().removeIf(e -> !now.isBefore(e.getValue().expiresAt()));
                if (cache.size() > 128) {
                    String firstKey = cache.keySet().iterator().next();
                    cache.remove(firstKey);
                }
            }
            return fresh;
        } catch (Exception ex) {
            // 对上游异常做平滑降级；不缓存失败结果，便于恢复后重试。
            return degraded(adcode, "AMAP_UPSTREAM_ERROR", false, "DEGRADED", now,
                    "天气暂不可用，请以现场天气为准。");
        }
    }

    private WeatherView fetchFromAmap(String adcode, String apiKey, AppProperties.Amap amap,
                                      LocalDateTime now) throws Exception {
        String baseUrl = amap.getWeatherBaseUrl() == null || amap.getWeatherBaseUrl().isBlank()
                ? "https://restapi.amap.com/v3/weather/weatherInfo" : amap.getWeatherBaseUrl().trim();
        StringBuilder url = new StringBuilder(baseUrl);
        url.append(baseUrl.contains("?") ? "&" : "?")
                .append("key=").append(URLEncoder.encode(apiKey, StandardCharsets.UTF_8))
                .append("&city=").append(URLEncoder.encode(adcode, StandardCharsets.UTF_8))
                .append("&extensions=base")
                .append("&output=JSON");
        int timeoutMs = Math.max(1, amap.getTimeoutSeconds()) * 1000;
        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(timeoutMs)).build();
        HttpRequest request = HttpRequest.newBuilder(URI.create(url.toString()))
                .timeout(Duration.ofMillis(timeoutMs))
                .header("Accept", "application/json")
                .GET().build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("AMAP_HTTP_" + response.statusCode());
        }
        JsonNode root = objectMapper.readTree(response.body());
        if (!"1".equals(root.path("status").asText(""))) {
            throw new IllegalStateException("AMAP_API_ERROR");
        }
        JsonNode lives = root.path("lives");
        if (!lives.isArray() || lives.isEmpty()) {
            throw new IllegalStateException("AMAP_EMPTY_LIVES");
        }
        JsonNode live = lives.get(0);
        String weather = text(live, "weather");
        String temperature = text(live, "temperature");
        String windPower = text(live, "windpower");
        String city = text(live, "city");
        String province = text(live, "province");
        String windDirection = text(live, "winddirection");
        String humidity = text(live, "humidity");
        String reportTime = text(live, "reporttime");
        if (weather.isBlank()) {
            throw new IllegalStateException("AMAP_NO_WEATHER");
        }
        return new WeatherView(
                text(live, "adcode").isBlank() ? adcode : text(live, "adcode"),
                city.isBlank() ? "未知城市" : city,
                province,
                weather,
                temperature,
                windDirection,
                windPower,
                humidity,
                reportTime,
                outdoorAdvice(weather, temperature, windPower),
                false, false, null, null, "AMAP", now, now, false, false);
    }

    /**
     * 按浏览器定位坐标解析当地城市后返回实况天气：
     * 坐标只用于本次反查与查询，不落库、不写日志；WGS-84 会先转换为高德 GCJ-02。
     */
    public WeatherView weatherByLocation(Double longitude, Double latitude, String rawCoordinateSystem) {
        if (longitude == null || latitude == null || longitude.isNaN() || latitude.isNaN()
                || longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
            throw ApiException.unprocessable("INVALID_COORDINATES", "经纬度不合法，需为经度 -180~180、纬度 -90~90");
        }
        String coordinateSystem = normalizeCoordinateSystem(rawCoordinateSystem);
        double lng = longitude;
        double lat = latitude;
        if ("WGS84".equals(coordinateSystem)) {
            double[] gcj02 = AmapCoordinateConverter.wgs84ToGcj02(longitude, latitude);
            lng = gcj02[0];
            lat = gcj02[1];
        }
        AppProperties.Amap amap = appProperties.getExtV2().getAmap();
        String defaultAdcode = normalizeAdcode(null, amap.getDefaultAdcode());
        LocalDateTime now = LocalDateTime.now(clock);
        String apiKey = amap.getApiKey() == null ? "" : amap.getApiKey().trim();
        if (apiKey.isEmpty()) {
            return degraded(defaultAdcode, "AMAP_KEY_MISSING", true, "DEMO", now,
                    "天气服务未配置高德 Key，当前为演示降级态；请以现场天气为准。");
        }
        RegeoResult regeo;
        try {
            regeo = reverseGeocode(lng, lat, apiKey, amap);
        } catch (Exception ex) {
            return degraded(defaultAdcode, "AMAP_UPSTREAM_ERROR", false, "DEGRADED", now,
                    "天气暂不可用，请以现场天气为准。");
        }
        String adcode = resolveCityAdcode(regeo.districtAdcode(), regeo.province(), defaultAdcode);
        WeatherView view = weather(adcode);
        return view.degraded() ? view : withLocated(view, true);
    }

    private RegeoResult reverseGeocode(double lng, double lat, String apiKey, AppProperties.Amap amap)
            throws Exception {
        String baseUrl = amap.getRegeoBaseUrl() == null || amap.getRegeoBaseUrl().isBlank()
                ? "https://restapi.amap.com/v3/geocode/regeo" : amap.getRegeoBaseUrl().trim();
        StringBuilder url = new StringBuilder(baseUrl);
        url.append(baseUrl.contains("?") ? "&" : "?")
                .append("key=").append(URLEncoder.encode(apiKey, StandardCharsets.UTF_8))
                .append("&location=").append(URLEncoder.encode(formatCoord(lng) + "," + formatCoord(lat), StandardCharsets.UTF_8))
                .append("&extensions=base")
                .append("&output=JSON");
        int timeoutMs = Math.max(1, amap.getTimeoutSeconds()) * 1000;
        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(timeoutMs)).build();
        HttpRequest request = HttpRequest.newBuilder(URI.create(url.toString()))
                .timeout(Duration.ofMillis(timeoutMs))
                .header("Accept", "application/json")
                .GET().build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("AMAP_HTTP_" + response.statusCode());
        }
        JsonNode root = objectMapper.readTree(response.body());
        if (!"1".equals(root.path("status").asText(""))) {
            throw new IllegalStateException("AMAP_API_ERROR");
        }
        JsonNode address = root.path("regeocode").path("addressComponent");
        String districtAdcode = address.path("adcode").isTextual() ? address.path("adcode").asText("").trim() : "";
        String province = address.path("province").isTextual() ? address.path("province").asText("").trim() : "";
        if (!ADCODE_PATTERN.matcher(districtAdcode).matches()) {
            throw new IllegalStateException("AMAP_NO_ADCODE");
        }
        return new RegeoResult(districtAdcode, province);
    }

    static String resolveCityAdcode(String districtAdcode, String province, String defaultAdcode) {
        if (province != null && MUNICIPALITY_ADCODES.containsKey(province.trim())) {
            return MUNICIPALITY_ADCODES.get(province.trim());
        }
        if (districtAdcode != null && ADCODE_PATTERN.matcher(districtAdcode.trim()).matches()) {
            return districtAdcode.trim().substring(0, 4) + "00";
        }
        return defaultAdcode;
    }

    private static String normalizeCoordinateSystem(String raw) {
        if (raw == null || raw.isBlank()) {
            return "GCJ02";
        }
        String normalized = raw.trim().toUpperCase(java.util.Locale.ROOT).replace("-", "");
        if ("GCJ02".equals(normalized) || "WGS84".equals(normalized)) {
            return normalized;
        }
        throw ApiException.unprocessable("INVALID_COORDINATE_SYSTEM", "coordinateSystem 仅支持 GCJ02 或 WGS84");
    }

    private static String formatCoord(double value) {
        return String.format(java.util.Locale.ROOT, "%.6f", value);
    }

    private WeatherView degraded(String adcode, String reason, boolean demo, String source,
                                 LocalDateTime now, String message) {
        return new WeatherView(adcode, "未知城市", "", "未知", null, null, null, null, null,
                "天气暂不可用，请以现场天气为准。", true, demo, reason, message, source, now, now, false, false);
    }

    private static WeatherView withCacheHit(WeatherView v, boolean cacheHit) {
        return new WeatherView(v.adcode(), v.city(), v.province(), v.weather(), v.temperature(),
                v.windDirection(), v.windPower(), v.humidity(), v.reportTime(), v.advice(),
                v.degraded(), v.demo(), v.degradedReason(), v.degradedMessage(), v.source(),
                v.fetchedAt(), v.expiresAt(), cacheHit, v.located());
    }

    private static WeatherView withLocated(WeatherView v, boolean located) {
        return new WeatherView(v.adcode(), v.city(), v.province(), v.weather(), v.temperature(),
                v.windDirection(), v.windPower(), v.humidity(), v.reportTime(), v.advice(),
                v.degraded(), v.demo(), v.degradedReason(), v.degradedMessage(), v.source(),
                v.fetchedAt(), v.expiresAt(), v.cacheHit(), located);
    }

    private static String normalizeAdcode(String raw, String defaultAdcode) {
        String fallback = defaultAdcode == null || defaultAdcode.isBlank() ? "350100" : defaultAdcode.trim();
        String value = raw == null || raw.isBlank() ? fallback : raw.trim();
        if (!ADCODE_PATTERN.matcher(value).matches()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "adcode 需为 6 位数字行政区划代码",
                    java.util.List.of(new FieldErrorItem("adcode", "请输入 6 位行政区划代码，例如 350100")));
        }
        return value;
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.path(field);
        return value.isNull() || value.isMissingNode() ? "" : value.asText("").trim();
    }

    static String outdoorAdvice(String weather, String temperature, String windPower) {
        String w = weather == null ? "" : weather;
        if (w.contains("暴雨") || w.contains("大暴雨") || w.contains("特大暴雨") || w.contains("雷阵雨")
                || w.contains("冰雹") || w.contains("大雪") || w.contains("暴雪") || w.contains("台风")) {
            return "天气条件不佳，建议优先选择室内运动；户外出行注意安全。";
        }
        Integer temp = parseFirstInteger(temperature);
        if (temp != null && temp >= 34) {
            return "气温偏高，运动时请注意补水与防暑，可调整到较凉爽时段或室内。";
        }
        if (temp != null && temp <= 5) {
            return "气温偏低，运动前请充分热身并注意保暖。";
        }
        Integer wind = parseFirstInteger(windPower);
        if (wind != null && wind >= 6) {
            return "风力较大，建议优先选择室内运动，户外注意防风。";
        }
        return "天气条件较平稳，可结合实际安排户外运动，注意热身、补水并留意身体感受。";
    }

    private static Integer parseFirstInteger(String value) {
        if (value == null) {
            return null;
        }
        java.util.regex.Matcher matcher = Pattern.compile("-?\\d+").matcher(value);
        if (!matcher.find()) {
            return null;
        }
        try {
            return Integer.parseInt(matcher.group());
        } catch (NumberFormatException ex) {
            return null;
        }
    }
}