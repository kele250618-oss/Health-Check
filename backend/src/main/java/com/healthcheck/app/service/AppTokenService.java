package com.healthcheck.app.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.app.domain.AppRefreshToken;
import com.healthcheck.app.mapper.AppRefreshTokenMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.User;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * APP-01 一期小程序 Token 服务：
 * - Access Token：无状态 HMAC-SHA256 签名（payload + 签名），不落库；每次请求由过滤器核对账号状态与 credential_version；
 * - Refresh Token：随机不透明字符串，仅存 SHA-256 哈希，支持轮换、按设备撤销与全部撤销。
 * 禁止把密码、Token 明文写入日志。
 */
@Slf4j
@Service
public class AppTokenService {

    public static final String PRINCIPAL_TYPE = "CAMPUS_STUDENT";
    private static final String HMAC_ALG = "HmacSHA256";
    private static final String ACCESS_TYPE = "app_access";
    private static final Base64.Encoder B64_URL = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_URL_DECODER = Base64.getUrlDecoder();

    private final AppProperties appProperties;
    private final AppRefreshTokenMapper refreshTokenMapper;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final byte[] secret;

    public AppTokenService(AppProperties appProperties, AppRefreshTokenMapper refreshTokenMapper,
                           ObjectMapper objectMapper, Clock clock) {
        this.appProperties = appProperties;
        this.refreshTokenMapper = refreshTokenMapper;
        this.objectMapper = objectMapper;
        this.clock = clock;
        String configured = appProperties.getAppAuth().getAccessTokenSecret();
        if (configured == null || configured.isBlank()) {
            byte[] random = new byte[32];
            new SecureRandom().nextBytes(random);
            this.secret = random;
            log.warn("APP_AUTH_TOKEN_SECRET 未配置，已生成本进程随机签名密钥；重启后已签发的小程序 Access Token 将失效");
        } else {
            this.secret = configured.getBytes(StandardCharsets.UTF_8);
        }
    }

    /** Access Token 解析后的最小声明：只用于服务端校验，不下发客户端。 */
    public record AccessClaims(Long userId, String login, String role, int credentialVersion, long expiresAtEpochSecond) {
    }

    public int accessTokenTtlSeconds() {
        return Math.max(1, appProperties.getAppAuth().getAccessTokenTtlMinutes()) * 60;
    }

    // ------------------------------------------------------------------ Access Token

    public String issueAccessToken(User user) {
        Instant now = clock.instant();
        long iat = now.getEpochSecond();
        long exp = iat + accessTokenTtlSeconds();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("typ", ACCESS_TYPE);
        payload.put("sub", user.getId());
        payload.put("login", user.getLogin());
        payload.put("role", user.getRole());
        payload.put("cv", user.getCredentialVersion() == null ? 0 : user.getCredentialVersion());
        payload.put("iat", iat);
        payload.put("exp", exp);
        payload.put("jti", UUID.randomUUID().toString());
        try {
            String body = B64_URL.encodeToString(objectMapper.writeValueAsBytes(payload));
            return body + "." + B64_URL.encodeToString(sign(body));
        } catch (Exception ex) {
            throw new IllegalStateException("无法签发访问令牌", ex);
        }
    }

    public AccessClaims parseAccessToken(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw ApiException.unauthorized("ACCESS_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        int dot = rawToken.indexOf('.');
        if (dot <= 0 || dot == rawToken.length() - 1 || rawToken.indexOf('.', dot + 1) >= 0) {
            throw ApiException.unauthorized("ACCESS_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        String body = rawToken.substring(0, dot);
        String sig = rawToken.substring(dot + 1);
        byte[] expected = sign(body);
        byte[] actual;
        try {
            actual = B64_URL_DECODER.decode(sig);
        } catch (IllegalArgumentException ex) {
            throw ApiException.unauthorized("ACCESS_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        if (!MessageDigest.isEqual(expected, actual)) {
            throw ApiException.unauthorized("ACCESS_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        JsonNode node;
        try {
            node = objectMapper.readTree(B64_URL_DECODER.decode(body));
        } catch (Exception ex) {
            throw ApiException.unauthorized("ACCESS_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        if (!ACCESS_TYPE.equals(node.path("typ").asText())) {
            throw ApiException.unauthorized("ACCESS_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        long exp = node.path("exp").asLong(0);
        if (exp <= clock.instant().getEpochSecond()) {
            throw ApiException.unauthorized("ACCESS_TOKEN_EXPIRED", "登录已过期，请重新登录");
        }
        Long userId = node.hasNonNull("sub") ? node.path("sub").asLong() : null;
        String login = node.path("login").asText(null);
        String role = node.path("role").asText(null);
        if (userId == null || login == null || role == null) {
            throw ApiException.unauthorized("ACCESS_TOKEN_INVALID", "登录状态无效，请重新登录");
        }
        return new AccessClaims(userId, login, role, node.path("cv").asInt(0), exp);
    }

    private byte[] sign(String body) {
        try {
            Mac mac = Mac.getInstance(HMAC_ALG);
            mac.init(new SecretKeySpec(secret, HMAC_ALG));
            return mac.doFinal(body.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ex) {
            throw new IllegalStateException("访问令牌签名失败", ex);
        }
    }

    // ------------------------------------------------------------------ Refresh Token

    public String issueRefreshToken(User user, String clientType, String deviceId) {
        String raw = generateOpaqueToken();
        LocalDateTime now = LocalDateTime.now(clock);
        AppRefreshToken row = new AppRefreshToken();
        row.setPrincipalType(PRINCIPAL_TYPE);
        row.setPrincipalId(user.getId());
        row.setTokenHash(hashToken(raw));
        row.setClientType(clientType);
        row.setDeviceId(deviceId);
        row.setCredentialVersion(user.getCredentialVersion() == null ? 0 : user.getCredentialVersion());
        row.setExpiresAt(now.plusDays(Math.max(1, appProperties.getAppAuth().getRefreshTokenTtlDays())));
        row.setCreatedAt(now);
        refreshTokenMapper.insert(row);
        return raw;
    }

    public AppRefreshToken findRefreshToken(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        return refreshTokenMapper.findByTokenHash(hashToken(raw));
    }

    /** 轮换/退出时撤销当前 Refresh Token；返回 false 表示它已被其他请求撤销（并发重放）。 */
    public boolean revokeToken(AppRefreshToken row) {
        return refreshTokenMapper.revokeIfActive(row.getId(), LocalDateTime.now(clock)) == 1;
    }

    public void revokeAllForUser(Long userId) {
        refreshTokenMapper.revokeAllForPrincipal(PRINCIPAL_TYPE, userId, LocalDateTime.now(clock));
    }

    public String hashToken(String raw) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception ex) {
            throw new IllegalStateException("Token 哈希计算失败", ex);
        }
    }

    private String generateOpaqueToken() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return B64_URL.encodeToString(bytes);
    }
}
