package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.config.AppProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 高德 Web 服务 API v5 周边搜索适配层：
 * - 调用 /v5/place/around，使用 page_size/page_num 分页；
 * - 强制携带 show_fields=photos,business 获取图片与营业信息字段；
 * - 调用方须传入 GCJ-02 坐标（浏览器 WGS-84 在服务层转换后传入）；
 * - 不依赖模型，仅返回接口原始 POI 结构；Key 只从环境变量读取，不写入日志。
 */
@Component
public class AmapClient {

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;

    public AmapClient(AppProperties appProperties, ObjectMapper objectMapper) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
    }

    public record RawPoi(String poiId, String name, String typeCode, String typeName, String address,
                         double longitude, double latitude, Integer apiDistanceM, String photoUrl,
                         boolean photoFieldPresent, boolean photoUrlValid, String photoStatus) {
    }

    public boolean isConfigured() {
        String key = appProperties.getExtV2().getAmap().getApiKey();
        return key != null && !key.isBlank();
    }

    public List<RawPoi> searchAround(double longitude, double latitude, int radius, String keywords,
                                     String types, int limit) {
        AppProperties.Amap amap = appProperties.getExtV2().getAmap();
        if (!isConfigured()) {
            throw new AmapException("AMAP_NOT_CONFIGURED", "未配置高德 Web 服务 Key");
        }
        if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
            throw new AmapException("INVALID_COORDINATES", "经纬度超出合法范围");
        }
        int pageSize = Math.max(1, Math.min(25, limit));
        Map<String, String> params = new LinkedHashMap<>();
        params.put("key", amap.getApiKey().trim());
        params.put("location", formatCoord(longitude) + "," + formatCoord(latitude));
        params.put("show_fields", "photos,business");
        params.put("sortrule", "distance");
        params.put("page_size", String.valueOf(pageSize));
        params.put("page_num", "1");
        params.put("radius", String.valueOf(radius));
        if (keywords != null && !keywords.isBlank()) {
            params.put("keywords", keywords.trim());
        }
        if (types != null && !types.isBlank()) {
            params.put("types", types.trim());
        }
        String url = buildUrl(amap.getBaseUrl(), params);
        int timeoutMs = Math.max(1, amap.getTimeoutSeconds()) * 1000;
        try {
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(timeoutMs)).build();
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("Accept", "application/json")
                    .GET().build();
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new AmapException("AMAP_HTTP_ERROR", "高德服务返回 HTTP " + response.statusCode());
            }
            return parseResponse(response.body());
        } catch (AmapException ex) {
            throw ex;
        } catch (HttpTimeoutException ex) {
            throw new AmapException("AMAP_TIMEOUT", "高德服务请求超时");
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new AmapException("AMAP_TIMEOUT", "高德服务请求被中断");
        } catch (Exception ex) {
            throw new AmapException("AMAP_NETWORK_ERROR", "高德服务网络异常：" + ex.getClass().getSimpleName());
        }
    }

    private List<RawPoi> parseResponse(String body) {
        try {
            JsonNode root = objectMapper.readTree(body);
            String status = root.path("status").asText("");
            if (!"1".equals(status)) {
                String info = root.path("info").asText("高德接口返回失败");
                String infocode = root.path("infocode").asText("");
                throw new AmapException("AMAP_API_ERROR", "高德接口返回失败：" + info + (infocode.isBlank() ? "" : "（" + infocode + "）"));
            }
            List<RawPoi> result = new ArrayList<>();
            JsonNode pois = root.path("pois");
            if (!pois.isArray()) {
                return result;
            }
            for (JsonNode poi : pois) {
                String id = poi.path("id").asText("").trim();
                String name = poi.path("name").asText("").trim();
                if (id.isEmpty() || name.isEmpty()) {
                    continue;
                }
                String[] loc = poi.path("location").asText("").split(",");
                if (loc.length != 2) {
                    continue;
                }
                double lng;
                double lat;
                try {
                    lng = Double.parseDouble(loc[0].trim());
                    lat = Double.parseDouble(loc[1].trim());
                } catch (NumberFormatException ex) {
                    continue;
                }
                if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
                    continue;
                }
                Integer apiDist = null;
                String distText = poi.path("distance").asText("");
                if (!distText.isBlank()) {
                    try {
                        apiDist = (int) Math.round(Double.parseDouble(distText));
                    } catch (NumberFormatException ignored) {
                    }
                }
                String fullType = poi.path("type").asText("");
                String typeCode = poi.path("typecode").asText("").trim();
                if (typeCode.isEmpty()) {
                    typeCode = "DEFAULT";
                }
                String typeName = fullType.contains(";")
                        ? fullType.substring(fullType.lastIndexOf(';') + 1).trim() : fullType.trim();
                if (typeName.isEmpty()) {
                    typeName = "训练场所";
                }
                String address = poi.path("address").asText("");
                if (address.isBlank() && poi.has("adname")) {
                    address = poi.path("adname").asText("");
                }
                JsonNode photos = poi.path("photos");
                boolean photoFieldPresent = photos.isArray() && !photos.isEmpty();
                String photoUrl = null;
                if (photoFieldPresent) {
                    JsonNode first = photos.get(0);
                    String candidate = first.isTextual() ? first.asText("") : first.path("url").asText("");
                    candidate = candidate == null ? "" : candidate.trim();
                    if (!candidate.isEmpty()) {
                        if (candidate.regionMatches(true, 0, "http://", 0, 7)) {
                            candidate = "https://" + candidate.substring(7);
                        }
                        photoUrl = candidate.length() > 1024 ? candidate.substring(0, 1024) : candidate;
                    }
                }
                boolean valid = isValidHttpUrl(photoUrl);
                String photoStatus = valid ? "VALID" : (photoFieldPresent ? "INVALID" : "MISSING");
                result.add(new RawPoi(id, name, typeCode.length() > 32 ? typeCode.substring(0, 32) : typeCode,
                        typeName.length() > 64 ? typeName.substring(0, 64) : typeName,
                        address.length() > 255 ? address.substring(0, 255) : address, lng, lat, apiDist,
                        valid ? photoUrl : (photoUrl == null ? null : photoUrl), photoFieldPresent, valid, photoStatus));
            }
            return result;
        } catch (AmapException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new AmapException("AMAP_INVALID_RESPONSE", "高德响应解析失败");
        }
    }

    private static boolean isValidHttpUrl(String url) {
        if (url == null || url.isBlank()) {
            return false;
        }
        try {
            URI uri = URI.create(url);
            return ("http".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme()))
                    && uri.getHost() != null;
        } catch (Exception ex) {
            return false;
        }
    }

    private static String buildUrl(String baseUrl, Map<String, String> params) {
        StringBuilder sb = new StringBuilder(baseUrl);
        sb.append(baseUrl.contains("?") ? "&" : "?");
        boolean first = true;
        for (Map.Entry<String, String> entry : params.entrySet()) {
            if (!first) {
                sb.append('&');
            }
            first = false;
            sb.append(URLEncoder.encode(entry.getKey(), StandardCharsets.UTF_8))
                    .append('=')
                    .append(URLEncoder.encode(entry.getValue() == null ? "" : entry.getValue(), StandardCharsets.UTF_8));
        }
        return sb.toString();
    }

    private static String formatCoord(double value) {
        return String.format(java.util.Locale.ROOT, "%.6f", value);
    }

    public static class AmapException extends RuntimeException {
        private final String code;

        public AmapException(String code, String message) {
            super(message);
            this.code = code;
        }

        public String getCode() {
            return code;
        }
    }
}