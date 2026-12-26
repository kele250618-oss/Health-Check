package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class Member {
    private Long id;
    private Long classId;
    private Long userId;
    private String roleInClass;
    private LocalDateTime createdAt;
}
