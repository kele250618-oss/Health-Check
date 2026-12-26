package com.healthcheck.ext.service;

import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.util.Locale;

/**
 * 模型 Endpoint SSRF 防护校验（V2.1 安全强化）：
 * 生产默认（allowPrivateEndpoints=false）强制 HTTPS，禁止 userInfo、localhost/本地域名，
 * 并拦截解析后指向回环、内网、链路本地（含云元数据 169.254.169.254）、多播及 IPv6 ULA 的地址。
 * 仅在自动化集成测试启动本地 Mock 服务时允许显式开启 allowPrivateEndpoints=true。
 */
public final class ExtEndpointGuard {

    private ExtEndpointGuard() {
    }

    public static void validate(String baseUrl, boolean allowPrivateEndpoints) {
        if (baseUrl == null || baseUrl.isBlank()) {
            throw new IllegalArgumentException("Base URL 不能为空");
        }
        URI uri;
        try {
            uri = URI.create(baseUrl.trim());
        } catch (Exception ex) {
            throw new IllegalArgumentException("Base URL 格式不合法");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new IllegalArgumentException("Base URL 缺少合法主机名");
        }
        if (uri.getUserInfo() != null && !uri.getUserInfo().isBlank()) {
            throw new IllegalArgumentException("Base URL 不允许包含用户名或口令");
        }
        if (allowPrivateEndpoints) {
            if (!"http".equals(scheme) && !"https".equals(scheme)) {
                throw new IllegalArgumentException("Base URL 仅支持 http/https 协议");
            }
            return;
        }
        if (!"https".equals(scheme)) {
            throw new IllegalArgumentException("生产模式下模型 Base URL 必须使用 https 协议");
        }
        String lowerHost = host.toLowerCase(Locale.ROOT);
        if (lowerHost.equals("localhost") || lowerHost.endsWith(".localhost") || lowerHost.endsWith(".local")) {
            throw new IllegalArgumentException("模型 Base URL 不允许指向本机或内网域名");
        }
        String normalizedHost = lowerHost.startsWith("[") && lowerHost.endsWith("]")
                ? lowerHost.substring(1, lowerHost.length() - 1)
                : lowerHost;
        InetAddress[] addresses;
        try {
            addresses = InetAddress.getAllByName(normalizedHost);
        } catch (Exception ex) {
            throw new IllegalArgumentException("模型 Base URL 域名无法解析或不可访问");
        }
        if (addresses.length == 0) {
            throw new IllegalArgumentException("模型 Base URL 未解析到有效地址");
        }
        for (InetAddress address : addresses) {
            if (isForbiddenAddress(address)) {
                throw new IllegalArgumentException("模型 Base URL 不允许指向回环、内网、链路本地或保留地址");
            }
        }
    }

    static boolean isForbiddenAddress(InetAddress address) {
        if (address.isAnyLocalAddress()
                || address.isLoopbackAddress()
                || address.isLinkLocalAddress()
                || address.isSiteLocalAddress()
                || address.isMulticastAddress()) {
            return true;
        }
        byte[] raw = address.getAddress();
        if (raw.length == 4) {
            int b0 = raw[0] & 0xFF;
            int b1 = raw[1] & 0xFF;
            // 0.0.0.0/8, 100.64.0.0/10 (CGNAT), 169.254.0.0/16 (云元数据), 192.0.0.0/24, 198.18.0.0/15
            if (b0 == 0 || (b0 == 100 && b1 >= 64 && b1 <= 127)
                    || (b0 == 169 && b1 == 254)
                    || (b0 == 192 && b1 == 0 && (raw[2] & 0xFF) == 0)
                    || (b0 == 198 && (b1 == 18 || b1 == 19))) {
                return true;
            }
        } else if (address instanceof Inet6Address && raw.length == 16) {
            // IPv6 ULA fc00::/7
            int first = raw[0] & 0xFF;
            if ((first & 0xFE) == 0xFC) {
                return true;
            }
        }
        return false;
    }
}
