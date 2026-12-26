package com.healthcheck.dto;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class AuditLogView {
    private Long id;
    private Long actorId;
    private String actorLogin;
    private String actorName;
    private String action;
    private String targetType;
    private Long targetId;
    private String reason;
    private LocalDateTime createdAt;
}
