package com.healthcheck.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;

import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class VerificationCodeDeliveryServiceTest {

    @Test
    void emailConfiguredSendsViaJavaMailSender() {
        AppProperties props = new AppProperties();
        props.getAuth().getEmail().setFrom("noreply@example.com");
        JavaMailSender sender = mock(JavaMailSender.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        VerificationCodeDeliveryService service =
                new VerificationCodeDeliveryService(props, provider, "smtp.example.com");

        assertThat(service.emailAvailable()).isTrue();
        service.sendEmail("student@example.com", "123456", 10);

        var messageCaptor = org.mockito.ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(sender).send(messageCaptor.capture());
        SimpleMailMessage message = messageCaptor.getValue();
        assertThat(message.getFrom()).isEqualTo("noreply@example.com");
        assertThat(message.getTo()).containsExactly("student@example.com");
        assertThat(message.getText()).contains("123456", "10 分钟");
    }

    @Test
    void smsConfiguredPostsJsonToGatewayWithBearerToken() throws Exception {
        AtomicReference<String> bodyRef = new AtomicReference<>();
        AtomicReference<String> authRef = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/sms", exchange -> {
            authRef.set(exchange.getRequestHeaders().getFirst("Authorization"));
            bodyRef.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        server.start();
        try {
            AppProperties props = new AppProperties();
            props.getAuth().getSms().setEnabled(true);
            props.getAuth().getSms().setEndpoint("http://127.0.0.1:" + server.getAddress().getPort() + "/sms");
            props.getAuth().getSms().setApiKey("test-key");
            @SuppressWarnings("unchecked")
            ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
            VerificationCodeDeliveryService service = new VerificationCodeDeliveryService(props, provider, "");

            assertThat(service.smsAvailable()).isTrue();
            service.sendSms("13800138000", "654321", 10);

            assertThat(authRef.get()).isEqualTo("Bearer test-key");
            JsonNode body = new ObjectMapper().readTree(bodyRef.get());
            assertThat(body.path("phone").asText()).isEqualTo("13800138000");
            assertThat(body.path("code").asText()).isEqualTo("654321");
            assertThat(body.path("scene").asText()).isEqualTo("PASSWORD_RESET");
            assertThat(body.path("ttlMinutes").asInt()).isEqualTo(10);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void devLogModeAllowsBothChannelsWithoutRealProvider() {
        AppProperties props = new AppProperties();
        props.getAuth().setDevLogEnabled(true);
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        VerificationCodeDeliveryService service = new VerificationCodeDeliveryService(props, provider, "");

        assertThat(service.emailAvailable()).isTrue();
        assertThat(service.smsAvailable()).isTrue();
        assertThat(service.devLogDelivery()).isTrue();
        service.sendEmail("dev@example.com", "111111", 10);
        service.sendSms("13800138000", "222222", 10);
    }

    @Test
    void unconfiguredProductionChannelReturnsServiceUnavailable() {
        AppProperties props = new AppProperties();
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        VerificationCodeDeliveryService service = new VerificationCodeDeliveryService(props, provider, "");

        assertThat(service.emailAvailable()).isFalse();
        assertThat(service.smsAvailable()).isFalse();
        assertThatThrownBy(() -> service.sendEmail("student@example.com", "123456", 10))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getCode())
                .isEqualTo("CHANNEL_UNAVAILABLE");
        assertThatThrownBy(() -> service.sendSms("13800138000", "123456", 10))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getCode())
                .isEqualTo("CHANNEL_UNAVAILABLE");
    }
}