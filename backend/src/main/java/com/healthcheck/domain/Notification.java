package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** 站内通知：归属单个用户，仅站内渠道（EXAM-04），不承载外部短信/微信发送。 */
@Data
public class Notification {
    private Long id;
    private Long userId;
    private String type;
    private String title;
    private String content;
    private String link;
    private LocalDateTime readAt;
    private LocalDateTime createdAt;
}
