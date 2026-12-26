package com.healthcheck.dto;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class MemberView {
    private Long id;
    private Long classId;
    private Long userId;
    private String roleInClass;
    private LocalDateTime createdAt;
    private String login;
    private String displayName;
    private String role;
    private Boolean userEnabled;
}
