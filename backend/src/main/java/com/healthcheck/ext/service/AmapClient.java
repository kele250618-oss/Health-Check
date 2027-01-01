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
import java.util.UUID;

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

    /** 实时接口的 count 可能仅为当页数量。满页时用后续数据确定可达页。 */
    public record SearchPage(List<RawPoi> items, int total, boolean lowerBound) {
    }

    public boolean isConfigured() {
        String key = appProperties.getExtV2().getAmap().getApiKey();
        return key != null && !key.isBlank();
    }

    private record Query(long studentId, UUID searchId, double lng, double lat, int radius,
                         String keywords, String types, int pageSize) {}

    private static final class Snapshot {
        final long created = System.nanoTime();
        final Map<String, RawPoi> unique = new LinkedHashMap<>();
        int nextWindow = 1;
        boolean more = true;
    }

    // 仅进程内保留。不同查询互不阻塞，同一查询的并发翻页串行补齐窗口。
    private final Map<Query, Snapshot> snapshots = new LinkedHashMap<>(16, 0.75f, true);

    private synchronized Snapshot snapshot(Query query) {
        long now = System.nanoTime();
        snapshots.values().removeIf(s -> now - s.created >= Duration.ofMinutes(2).toNanos());
        Snapshot value = snapshots.computeIfAbsent(query, ignored -> new Snapshot());
        if (snapshots.size() > 64) snapshots.remove(snapshots.keySet().iterator().next());
        return value;
    }

    public SearchPage searchAround(double longitude, double latitude, int radius, String keywords,
                                   String types, int page, int pageSize, long studentId, UUID searchId) {
        AppProperties.Amap amap = appProperties.getExtV2().getAmap();
        if (!isConfigured()) {
            throw new AmapException("AMAP_NOT_CONFIGURED", "未配置高德 Web 服务 Key");
        }
        if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
            throw new AmapException("INVALID_COORDINATES", "经纬度超出合法范围");
        }
        Query query = new Query(studentId, searchId, longitude, latitude, radius, keywords, types, pageSize);
        Snapshot state = searchId == null ? new Snapshot() : snapshot(query);
        synchronized (state) {
            return readPage(query, page, state, amap.getTimeoutSeconds());
        }
    }

    private SearchPage readPage(Query query, int page, Snapshot state, int timeoutSeconds) {
        int pageSize = query.pageSize();
        int perPage = pageSize <= 5 ? 25 : Math.min(25, pageSize);
        int offset = (page - 1) * pageSize;
        // 不同上游页可能包含同一 POI。先按首次出现顺序去重，再切分业务页。
        Map<String, RawPoi> unique = state.unique;
        long deadline = System.nanoTime() + Duration.ofSeconds(Math.max(1, timeoutSeconds)).toNanos();
        while (state.more && unique.size() <= offset + pageSize) {
            long remaining = Duration.ofNanos(deadline - System.nanoTime()).toMillis();
            if (remaining <= 0) throw new AmapException("AMAP_TIMEOUT", "高德分页查询超时");
            List<RawPoi> chunk = fetchPage(query.lng(), query.lat(), query.radius(), query.keywords(),
                    query.types(), perPage, state.nextWindow, remaining);
            state.nextWindow++;
            int previous = unique.size();
            for (RawPoi poi : chunk) unique.putIfAbsent(poi.poiId(), poi);
            state.more = chunk.size() == perPage && unique.size() > previous;
        }
        List<RawPoi> items = unique.values().stream().skip(offset).limit(pageSize).toList();
        return new SearchPage(items, unique.size(), state.more);
    }

    private List<RawPoi> fetchPage(double longitude, double latitude, int radius, String keywords,
                                 String types, int pageSize, int pageNum, long timeoutMs) {
        AppProperties.Amap amap = appProperties.getExtV2().getAmap();
        Map<String, String> params = new LinkedHashMap<>();
        params.put("key", amap.getApiKey().trim());
        params.put("location", formatCoord(longitude) + "," + formatCoord(latitude));
        params.put("show_fields", "photos,business");
        params.put("sortrule", "distance");
        params.put("page_size", String.valueOf(pageSize));
        params.put("page_num", String.valueOf(pageNum));
        params.put("radius", String.valueOf(radius));
        if (keywords != null && !keywords.isBlank()) {
            params.put("keywords", keywords.trim());
        }
        if (types != null && !types.isBlank()) {
            params.put("types", types.trim());
        }
        String url = buildUrl(amap.getBaseUrl(), params);
        try {
            HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(timeoutMs)).build();
            HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("Accept", "application/json")
                    .GET().build();
            org.slf4j.LoggerFactory.getLogger(AmapClient.class).debug("AMAP_SEND window={}", pageNum);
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
                String address = composeFullAddress(poi);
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

    /**
     * 将高德 POI 的省 / 市 / 区县（及接口返回时的乡镇街道）与详细街道地址拼成完整地址，
     * 同时兼容直辖市省市重名、地址已包含行政区前缀以及缺失行政区字段的旧数据。
     */
    static String composeFullAddress(JsonNode poi) {
        String province = textField(poi, "pname");
        String city = textField(poi, "cityname");
        String district = textField(poi, "adname");
        String township = textField(poi, "township");
        String street = textField(poi, "address");

        StringBuilder prefix = new StringBuilder();
        for (String part : new String[]{province, city, district, township}) {
            if (!part.isEmpty() && !prefix.toString().contains(part)) {
                prefix.append(part);
            }
        }
        String base = prefix.toString();
        if (street.isEmpty()) {
            return base.isEmpty() ? district : base;
        }
        if (base.isEmpty()) {
            return street;
        }
        // 若详细地址已带有区县/城市前缀，去掉与行政区前缀尾部重叠的部分，避免重复拼接。
        int maxOverlap = Math.min(base.length(), street.length());
        for (int overlap = maxOverlap; overlap > 0; overlap--) {
            if (base.endsWith(street.substring(0, overlap))) {
                return base + street.substring(overlap);
            }
        }
        return base + street;
    }

    private static String textField(JsonNode poi, String field) {
        JsonNode node = poi.path(field);
        if (node.isMissingNode() || node.isNull() || node.isArray() || node.isObject()) {
            return "";
        }
        String value = node.asText("");
        return value == null ? "" : value.trim();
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
