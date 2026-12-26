package com.healthcheck.ext.service;

import com.healthcheck.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

/**
 * API Key 加密服务：AES-256-GCM，密文格式 v1:base64(iv[12] + ciphertext+tag[16])。
 * 主密钥只来自 AppProperties.extV2.cryptoKey（环境变量 EXT_CRYPTO_KEY），不落库。
 */
@Service
public class ExtCryptoService {

    private static final Logger log = LoggerFactory.getLogger(ExtCryptoService.class);
    private static final String PREFIX = "v1:";
    private static final String DEV_FALLBACK_KEY = "dev-only-ext-v2-key-change-me";
    private static final int IV_LENGTH = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec keySpec;
    private final SecureRandom random = new SecureRandom();

    public ExtCryptoService(AppProperties appProperties) {
        String configured = appProperties.getExtV2().getCryptoKey();
        String material = configured == null ? "" : configured.trim();
        if (material.isEmpty()) {
            log.warn("EXT_CRYPTO_KEY 未配置，暂使用本地开发默认密钥；生产/演示环境请通过环境变量设置独立主密钥。");
            material = DEV_FALLBACK_KEY;
        }
        this.keySpec = new SecretKeySpec(sha256(material), "AES");
    }

    public String encrypt(String plaintext) {
        if (plaintext == null) {
            plaintext = "";
        }
        try {
            byte[] iv = new byte[IV_LENGTH];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, keySpec, new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] combined = new byte[iv.length + encrypted.length];
            System.arraycopy(iv, 0, combined, 0, iv.length);
            System.arraycopy(encrypted, 0, combined, iv.length, encrypted.length);
            return PREFIX + Base64.getEncoder().encodeToString(combined);
        } catch (Exception ex) {
            throw new IllegalStateException("API Key 加密失败", ex);
        }
    }

    public String decrypt(String cipherText) {
        if (cipherText == null || cipherText.isBlank()) {
            return "";
        }
        String payload = cipherText.startsWith(PREFIX) ? cipherText.substring(PREFIX.length()) : cipherText;
        try {
            byte[] combined = Base64.getDecoder().decode(payload);
            if (combined.length <= IV_LENGTH + 16) {
                throw new IllegalArgumentException("cipher too short");
            }
            byte[] iv = new byte[IV_LENGTH];
            byte[] encrypted = new byte[combined.length - IV_LENGTH];
            System.arraycopy(combined, 0, iv, 0, IV_LENGTH);
            System.arraycopy(combined, IV_LENGTH, encrypted, 0, encrypted.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, keySpec, new GCMParameterSpec(TAG_BITS, iv));
            return new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        } catch (Exception ex) {
            throw new IllegalStateException("API Key 解密失败，请确认 EXT_CRYPTO_KEY 未变更", ex);
        }
    }

    public String mask(String plaintext) {
        if (plaintext == null || plaintext.isBlank()) {
            return "";
        }
        int len = plaintext.length();
        if (len <= 6) {
            return "****";
        }
        if (len <= 10) {
            return plaintext.substring(0, 2) + "****" + plaintext.substring(len - 2);
        }
        return plaintext.substring(0, 4) + "****" + plaintext.substring(len - 4);
    }

    public String maskCipher(String cipherText) {
        try {
            return mask(decrypt(cipherText));
        } catch (Exception ex) {
            return "****（密文无法解密）";
        }
    }

    private static byte[] sha256(String material) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(material.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 不可用", ex);
        }
    }
}