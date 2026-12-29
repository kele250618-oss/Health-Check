package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 验证码发送通道：
 * - 邮箱：配置 MAIL_HOST 后通过 SMTP 发送；
 * - 短信：配置 AUTH_SMS_ENABLED=true 与 AUTH_SMS_ENDPOINT 后，POST JSON（phone/code/ttlMinutes/scene）到网关；
 * - 演示环境：SMTP/短信未配置时，仅在 app.auth.dev-log-enabled=true 下把验证码写入后端日志，便于本地联调；
 *   不向客户端返回验证码，生产环境需设置 APP_DEMO_ENABLED=false 并配置真实通道。
 */
@Slf4j
@Service
public class VerificationCodeDeliveryService {

    private final AppProperties appProperties;
    private final ObjectProvider<JavaMailSender> mailSenderProvider;
    private final String mailHost;

    public VerificationCodeDeliveryService(AppProperties appProperties,
                                           ObjectProvider<JavaMailSender> mailSenderProvider,
                                           @Value("${spring.mail.host:}") String mailHost) {
        this.appProperties = appProperties;
        this.mailSenderProvider = mailSenderProvider;
        this.mailHost = mailHost == null ? "" : mailHost.trim();
    }

    public boolean emailAvailable() {
        return emailConfigured() || appProperties.getAuth().isDevLogEnabled();
    }

    public boolean smsAvailable() {
        return smsConfigured() || appProperties.getAuth().isDevLogEnabled();
    }

    public boolean devLogDelivery() {
        return appProperties.getAuth().isDevLogEnabled();
    }

    public boolean emailConfigured() {
        return appProperties.getAuth().getEmail().isEnabled() && !mailHost.isBlank();
    }

    public boolean smsConfigured() {
        AppProperties.Sms sms = appProperties.getAuth().getSms();
        return sms.isEnabled() && sms.getEndpoint() != null && !sms.getEndpoint().isBlank();
    }

    public void sendEmail(String email, String code, int ttlMinutes) {
        if (emailConfigured()) {
            JavaMailSender sender = mailSenderProvider.getIfAvailable();
            if (sender == null) {
                throw channelError("邮箱服务未就绪，请稍后重试或联系管理员");
            }
            try {
                SimpleMailMessage message = new SimpleMailMessage();
                String from = appProperties.getAuth().getEmail().getFrom();
                if (from != null && !from.isBlank()) {
                    message.setFrom(from);
                }
                message.setTo(email);
                message.setSubject("FitInsight 密码重置验证码");
                message.setText("您的密码重置验证码为：" + code + "，" + ttlMinutes + " 分钟内有效。如非本人操作，请忽略本邮件。");
                sender.send(message);
                return;
            } catch (RuntimeException ex) {
                log.error("邮箱验证码发送失败: {}", ex.getClass().getSimpleName());
                throw sendFailed();
            }
        }
        if (appProperties.getAuth().isDevLogEnabled()) {
            log.warn("[演示环境验证码] 通道=EMAIL 目标={} 验证码={} 有效期={}分钟", maskEmail(email), code, ttlMinutes);
            return;
        }
        throw channelError("邮箱找回暂未配置，请联系管理员");
    }

    public void sendSms(String phone, String code, int ttlMinutes) {
        if (smsConfigured()) {
            AppProperties.Sms sms = appProperties.getAuth().getSms();
            try {
                SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
                int timeoutMs = Math.max(1, sms.getTimeoutSeconds()) * 1000;
                factory.setConnectTimeout(timeoutMs);
                factory.setReadTimeout(timeoutMs);
                RestClient client = RestClient.builder().requestFactory(factory).build();
                Map<String, Object> payload = new LinkedHashMap<>();
                payload.put("phone", phone);
                payload.put("code", code);
                payload.put("ttlMinutes", ttlMinutes);
                payload.put("scene", "PASSWORD_RESET");
                RestClient.RequestBodySpec spec = client.post()
                        .uri(sms.getEndpoint().trim())
                        .contentType(MediaType.APPLICATION_JSON);
                if (sms.getApiKey() != null && !sms.getApiKey().isBlank()) {
                    spec.header("Authorization", "Bearer " + sms.getApiKey().trim());
                }
                spec.body(payload).retrieve().toBodilessEntity();
                return;
            } catch (RuntimeException ex) {
                log.error("短信验证码发送失败: {}", ex.getClass().getSimpleName());
                throw sendFailed();
            }
        }
        if (appProperties.getAuth().isDevLogEnabled()) {
            log.warn("[演示环境验证码] 通道=SMS 目标={} 验证码={} 有效期={}分钟", maskPhone(phone), code, ttlMinutes);
            return;
        }
        throw channelError("短信找回暂未配置，请联系管理员");
    }

    private ApiException channelError(String message) {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "CHANNEL_UNAVAILABLE", message);
    }

    private ApiException sendFailed() {
        return new ApiException(HttpStatus.BAD_GATEWAY, "CODE_SEND_FAILED", "验证码发送失败，请稍后重试");
    }

    private String maskEmail(String email) {
        int at = email.indexOf('@');
        if (at <= 1) {
            return "***" + email.substring(Math.max(0, at));
        }
        return email.charAt(0) + "***" + email.substring(at);
    }

    private String maskPhone(String phone) {
        if (phone.length() < 7) {
            return "***";
        }
        return phone.substring(0, 3) + "****" + phone.substring(phone.length() - 4);
    }
}