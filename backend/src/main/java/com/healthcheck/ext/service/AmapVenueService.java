package com.healthcheck.ext.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.ext.domain.ExtVenueCache;
import com.healthcheck.ext.domain.ExtVenuePlaceholderCfg;
import com.healthcheck.ext.mapper.ExtVenueCacheMapper;
import com.healthcheck.ext.mapper.ExtVenuePlaceholderCfgMapper;
import com.healthcheck.ext.service.AmapClient.AmapException;
import com.healthcheck.ext.service.AmapClient.RawPoi;
import com.healthcheck.security.SecurityUser;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * F4/F5 附近训练场所：高德周边搜索 + 本地 TTL 缓存 + 代码侧距离重算排序 + POI 类型占位图解析。
 * 全程不调用大模型。
 */
@Service
public class AmapVenueService {

    private static final String DEFAULT_PLACEHOLDER = "/static/placeholders/default_venue.png";
    private static final String DEFAULT_LABEL = "示意图/暂无图片";
    /** 未指定类型时默认只搜索体育休闲服务与公园广场类 POI，避免「附近运动场所」返回餐饮、住宅等无关结果 */
    private static final String DEFAULT_SPORT_TYPES = "080000|110100|110101";
    /** 页码上限：防止异常大的 page / offset 触发高德超范围查询。 */
    private static final int MAX_PAGE = 1000;

    private final AmapClient amapClient;
    private final ExtVenueCacheMapper cacheMapper;
    private final ExtVenuePlaceholderCfgMapper placeholderMapper;
    private final ExtAccessService accessService;
    private final AppProperties appProperties;

    public AmapVenueService(AmapClient amapClient, ExtVenueCacheMapper cacheMapper,
                            ExtVenuePlaceholderCfgMapper placeholderMapper, ExtAccessService accessService,
                            AppProperties appProperties) {
        this.amapClient = amapClient;
        this.cacheMapper = cacheMapper;
        this.placeholderMapper = placeholderMapper;
        this.accessService = accessService;
        this.appProperties = appProperties;
    }

    public record SearchRequest(Double longitude, Double latitude, Integer radius, String keywords,
                                String types, Integer limit, Integer page, Integer offset, String coordinateSystem,
                                java.util.UUID searchId) {
    }

    public record VenueItem(String poiId, String name, String typeCode, String typeName, String address,
                            BigDecimal longitude, BigDecimal latitude, int distanceM, String photoUrl,
                            String photoStatus, String placeholderPath, String placeholderLabel,
                            boolean fromCache) {
    }

    public record SearchResult(boolean amapConfigured, boolean degraded, boolean cacheUsed, String dataSource,
                               String coordinateSystem, String message,
                               double longitude, double latitude, int radius, List<VenueItem> venues,
                               PageInfo page) {
    }

    /** 分页信息：总数 / 当前页 / 每页条数 / 总页数 / 是否有上一页 / 下一页。 */
    public record PageInfo(int page, int pageSize, int total, int totalPages, boolean hasNext, boolean hasPrev, boolean totalLowerBound) {
    }

    public record PlaceholderUpdateRequest(String poiTypeName, String localImagePath, String labelText,
                                           Boolean isEnabled) {
    }

    public SearchResult search(SearchRequest req) {
        SecurityUser student = accessService.requireStudent();
        accessService.requireEnabled(null, null);
        if (!accessService.isBizFeatureEnabled("VENUE", null)) {
            throw ApiException.forbidden("EXT_BIZ_DISABLED", "附近运动场所已临时停用（灰度回退）");
        }
        accessService.requirePurposeConsent(student, "LOCATION");
        if (req == null || req.longitude() == null || req.latitude() == null) {
            throw ApiException.unprocessable("INVALID_COORDINATES", "请提供中心点经纬度（longitude/latitude）");
        }
        double inputLng = req.longitude();
        double inputLat = req.latitude();
        if (Double.isNaN(inputLng) || Double.isNaN(inputLat) || inputLng < -180 || inputLng > 180 || inputLat < -90 || inputLat > 90) {
            throw ApiException.unprocessable("INVALID_COORDINATES", "经度需在 -180~180，纬度需在 -90~90");
        }
        String sourceCoordinateSystem = normalizeCoordinateSystem(req.coordinateSystem());
        double lng;
        double lat;
        boolean converted = "WGS84".equals(sourceCoordinateSystem);
        if (converted) {
            double[] gcj02 = AmapCoordinateConverter.wgs84ToGcj02(inputLng, inputLat);
            lng = gcj02[0];
            lat = gcj02[1];
        } else {
            lng = inputLng;
            lat = inputLat;
        }
        String coordNote = converted ? "（WGS-84 已转换为 GCJ-02）" : "";
        AppProperties.Amap amap = appProperties.getExtV2().getAmap();
        int radius = req.radius() == null ? amap.getDefaultRadiusMeters() : req.radius();
        if (radius < 100 || radius > 50000) {
            throw ApiException.unprocessable("INVALID_RADIUS", "搜索半径需在 100~50000 米之间");
        }
        int pageSize = req.limit() == null ? amap.getMaxResults() : req.limit();
        if (pageSize < 1 || pageSize > 50) {
            throw ApiException.unprocessable("INVALID_LIMIT", "返回条数需在 1~50 之间");
        }
        int pageNo = normalizePage(req.page(), req.offset(), pageSize);
        String keywords = trimToEmpty(req.keywords());
        boolean defaultTypesApplied = trimToEmpty(req.types()).isEmpty();
        String types = defaultTypesApplied ? DEFAULT_SPORT_TYPES : trimToEmpty(req.types());
        if (keywords.length() > 50 || types.length() > 100) {
            throw ApiException.unprocessable("INVALID_SEARCH", "关键词或类型筛选过长");
        }
        LocalDateTime now = LocalDateTime.now();
        try {
            cacheMapper.deleteExpired(now);
        } catch (Exception ignored) {
        }
        if (amapClient.isConfigured()) {
            try {
                AmapClient.SearchPage rawPage = amapClient.searchAround(lng, lat, radius, keywords, types, pageNo, pageSize,
                        student.getId(), req.searchId());
                List<VenueItem> items = new ArrayList<>();
                List<ExtVenuePlaceholderCfg> placeholders = placeholderMapper.findEnabled();
                LocalDateTime expireAt = now.plusMinutes(Math.max(1, amap.getCacheTtlMinutes()));
                for (RawPoi poi : rawPage.items()) {
                    int distance = haversineMeters(lng, lat, poi.longitude(), poi.latitude());
                    ExtVenueCache cache = new ExtVenueCache();
                    cache.setPoiId(poi.poiId());
                    cache.setPoiName(poi.name());
                    cache.setPoiTypeCode(poi.typeCode());
                    cache.setPoiTypeName(poi.typeName());
                    cache.setAddress(poi.address());
                    cache.setLongitude(decimal(poi.longitude()));
                    cache.setLatitude(decimal(poi.latitude()));
                    cache.setDistanceM(distance);
                    cache.setPhotoUrl(poi.photoUrl());
                    cache.setPhotoStatus(poi.photoStatus());
                    cache.setPhotoCheckedAt(now);
                    cache.setTtlExpireAt(expireAt);
                    cacheMapper.upsert(cache);
                    if (distance <= radius) {
                        items.add(toItem(cache, distance, placeholders, false));
                    }
                }
                items.sort(Comparator.comparingInt(VenueItem::distanceM).thenComparing(VenueItem::poiId));
                int total = rawPage.total() >= 0 ? rawPage.total() : (pageNo - 1) * pageSize + items.size();
                return new SearchResult(true, false, false, "AMAP_V5", "GCJ02",
                        (defaultTypesApplied
                                ? "已通过高德 v5 周边搜索并按当前坐标重新计算距离并排序（未选类型，默认筛选体育休闲 / 公园广场类场所）"
                                : "已通过高德 v5 周边搜索并按当前坐标重新计算距离并排序") + coordNote,
                        lng, lat, radius, items, pageInfo(pageNo, pageSize, total, rawPage.lowerBound()));
            } catch (AmapException ex) {
                return fallbackCache(lng, lat, radius, keywords, types, pageNo, pageSize, now, true, true,
                        "AMAP_V5_FAILED_CACHE", ex.getMessage() + "，已降级使用本地缓存（非实时高德数据）" + coordNote);
            }
        }
        return fallbackCache(lng, lat, radius, keywords, types, pageNo, pageSize, now, false, true,
                "LOCAL_CACHE_NO_KEY",
                "未配置高德 Web 服务 Key（AMAP_WEB_KEY），当前为本地缓存降级模式（非实时高德数据）" + coordNote);
    }

    private SearchResult fallbackCache(double lng, double lat, int radius, String keywords, String types,
                                       int page, int pageSize, LocalDateTime now, boolean configured, boolean degraded,
                                       String dataSource, String message) {
        List<ExtVenuePlaceholderCfg> placeholders = placeholderMapper.findEnabled();
        List<ExtVenueCache> cached = cacheMapper.findUnexpired(now);
        List<VenueItem> items = new ArrayList<>();
        for (ExtVenueCache row : cached) {
            if (row.getLongitude() == null || row.getLatitude() == null) {
                continue;
            }
            int distance = haversineMeters(lng, lat, row.getLongitude().doubleValue(), row.getLatitude().doubleValue());
            if (distance > radius) {
                continue;
            }
            if (!types.isEmpty() && !matchesTypes(row.getPoiTypeCode(), types)) {
                continue;
            }
            if (!keywords.isEmpty()) {
                String haystack = (row.getPoiName() == null ? "" : row.getPoiName()) + " "
                        + (row.getAddress() == null ? "" : row.getAddress());
                if (!haystack.contains(keywords)) {
                    continue;
                }
            }
            items.add(toItem(row, distance, placeholders, true));
        }
        items.sort(Comparator.comparingInt(VenueItem::distanceM).thenComparing(VenueItem::poiId));
        int total = items.size();
        int offset = (page - 1) * pageSize;
        List<VenueItem> window = offset < total
                ? new ArrayList<>(items.subList(offset, Math.min(offset + pageSize, total)))
                : new ArrayList<>();
        if (items.isEmpty()) {
            message = message + "，但当前范围内没有可用缓存";
        }
        return new SearchResult(configured, degraded, !window.isEmpty(), dataSource, "GCJ02", message, lng, lat, radius,
                window, pageInfo(page, pageSize, total, false));
    }

    private int normalizePage(Integer page, Integer offset, int pageSize) {
        if (page != null) {
            if (page < 1 || page > MAX_PAGE) {
                throw ApiException.unprocessable("INVALID_PAGE", "页码需在 1~" + MAX_PAGE + " 之间");
            }
            return page;
        }
        if (offset != null) {
            if (offset < 0) {
                throw ApiException.unprocessable("INVALID_OFFSET", "偏移量需 >= 0");
            }
            long p = (long) offset / pageSize + 1L;
            if (p > MAX_PAGE) {
                throw ApiException.unprocessable("INVALID_OFFSET", "偏移量超出范围（对应页码超过 " + MAX_PAGE + "）");
            }
            return (int) p;
        }
        return 1;
    }

    private static PageInfo pageInfo(int page, int pageSize, int total, boolean lowerBound) {
        int totalPages = total <= 0 ? 0 : (int) Math.ceil((double) total / pageSize);
        boolean hasNext = page < totalPages;
        boolean hasPrev = page > 1;
        return new PageInfo(page, pageSize, total, totalPages, hasNext, hasPrev, lowerBound);
    }

    private static String normalizeCoordinateSystem(String raw) {
        if (raw == null || raw.isBlank()) {
            return "GCJ02";
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT).replace("-", "");
        if ("GCJ02".equals(normalized) || "WGS84".equals(normalized)) {
            return normalized;
        }
        throw ApiException.unprocessable("INVALID_COORDINATE_SYSTEM", "coordinateSystem 仅支持 GCJ02 或 WGS84");
    }

    private VenueItem toItem(ExtVenueCache row, int distance, List<ExtVenuePlaceholderCfg> placeholders,
                             boolean fromCache) {
        ExtVenuePlaceholderCfg cfg = resolvePlaceholder(row.getPoiTypeCode(), placeholders);
        String placeholderPath = cfg == null ? DEFAULT_PLACEHOLDER : cfg.getLocalImagePath();
        String label = cfg == null ? DEFAULT_LABEL : cfg.getLabelText();
        String status = row.getPhotoStatus() == null ? "MISSING" : row.getPhotoStatus();
        String photoUrl = "VALID".equals(status) ? row.getPhotoUrl() : null;
        return new VenueItem(row.getPoiId(), row.getPoiName(), row.getPoiTypeCode(), row.getPoiTypeName(),
                row.getAddress(), row.getLongitude(), row.getLatitude(), distance, photoUrl, status,
                placeholderPath, label, fromCache);
    }

    private ExtVenuePlaceholderCfg resolvePlaceholder(String poiTypeCode, List<ExtVenuePlaceholderCfg> cfgs) {
        if (poiTypeCode != null && !poiTypeCode.isBlank()) {
            String code = poiTypeCode.trim();
            for (ExtVenuePlaceholderCfg cfg : cfgs) {
                if (cfg.getPoiTypeCode() != null && !"DEFAULT".equalsIgnoreCase(cfg.getPoiTypeCode())
                        && code.equalsIgnoreCase(cfg.getPoiTypeCode().trim())) {
                    return cfg;
                }
            }
            for (ExtVenuePlaceholderCfg cfg : cfgs) {
                if (cfg.getPoiTypeCode() != null && !"DEFAULT".equalsIgnoreCase(cfg.getPoiTypeCode())) {
                    String prefix = cfg.getPoiTypeCode().trim();
                    if (!prefix.isEmpty() && (code.startsWith(prefix) || prefix.startsWith(code))) {
                        return cfg;
                    }
                }
            }
        }
        return cfgs.stream().filter(c -> "DEFAULT".equalsIgnoreCase(c.getPoiTypeCode())).findFirst().orElse(null);
    }

    public List<ExtVenuePlaceholderCfg> listPlaceholders() {
        return placeholderMapper.findAll();
    }

    public List<ExtVenuePlaceholderCfg> updatePlaceholder(String poiTypeCode, PlaceholderUpdateRequest req) {
        if (req == null) {
            throw ApiException.unprocessable("INVALID_PLACEHOLDER", "请求体不能为空");
        }
        String path = trimToEmpty(req.localImagePath());
        if (!path.startsWith("/static/placeholders/") || !(path.endsWith(".png") || path.endsWith(".jpg")
                || path.endsWith(".jpeg") || path.endsWith(".webp") || path.endsWith(".svg")) || path.contains("..")) {
            throw ApiException.unprocessable("INVALID_PLACEHOLDER", "占位图路径必须位于 /static/placeholders/ 且为 png/jpg/webp/svg 文件");
        }
        String label = trimToEmpty(req.labelText());
        if (label.isEmpty() || label.length() > 40) {
            throw ApiException.unprocessable("INVALID_PLACEHOLDER", "标注文本不能为空且不超过 40 字");
        }
        String typeName = trimToEmpty(req.poiTypeName());
        if (typeName.isEmpty() || typeName.length() > 64) {
            throw ApiException.unprocessable("INVALID_PLACEHOLDER", "类型名称不能为空且不超过 64 字");
        }
        ExtVenuePlaceholderCfg cfg = placeholderMapper.findEnabledByType(poiTypeCode);
        if (cfg == null) {
            // 允许修改已停用配置：从全量里找
            cfg = placeholderMapper.findAll().stream().filter(c -> c.getPoiTypeCode().equals(poiTypeCode)).findFirst().orElse(null);
        }
        if (cfg == null) {
            throw ApiException.notFound("PLACEHOLDER_NOT_FOUND", "占位图配置不存在");
        }
        ExtVenuePlaceholderCfg update = new ExtVenuePlaceholderCfg();
        update.setPoiTypeCode(poiTypeCode);
        update.setPoiTypeName(typeName);
        update.setLocalImagePath(path);
        update.setLabelText(label);
        update.setIsEnabled(req.isEnabled() == null || req.isEnabled());
        placeholderMapper.updateByType(update);
        return placeholderMapper.findAll();
    }

    private boolean matchesTypes(String poiTypeCode, String types) {
        if (poiTypeCode == null || poiTypeCode.isBlank()) {
            return false;
        }
        String code = poiTypeCode.trim().toLowerCase(Locale.ROOT);
        for (String raw : types.split("\\|")) {
            String wanted = raw.trim().toLowerCase(Locale.ROOT);
            if (wanted.isEmpty()) {
                continue;
            }
            String prefix = wanted.replaceAll("0+$", "");
            if (prefix.isEmpty()) {
                prefix = wanted.substring(0, Math.min(2, wanted.length()));
            }
            if (code.startsWith(prefix) || wanted.startsWith(code)) {
                return true;
            }
        }
        return false;
    }

    public static int haversineMeters(double lng1, double lat1, double lng2, double lat2) {
        double earthRadius = 6371000d;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(Math.toRadians(lat1))
                * Math.cos(Math.toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return (int) Math.round(earthRadius * c);
    }

    private static BigDecimal decimal(double value) {
        return BigDecimal.valueOf(value).setScale(6, RoundingMode.HALF_UP);
    }

    private static String trimToEmpty(String s) {
        return s == null ? "" : s.trim();
    }
}
