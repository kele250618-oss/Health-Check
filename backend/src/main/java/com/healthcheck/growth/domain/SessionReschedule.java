package com.healthcheck.growth.domain;

import lombok.Data;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Data
public class SessionReschedule {
    private Long id;
    private Long sessionId;
    private Long planId;
    private Long studentId;
    private LocalDate fromDate;
    private String fromSlot;
    private LocalDate toDate;
    private String toSlot;
    private Long changedBy;
    private LocalDateTime createdAt;
}