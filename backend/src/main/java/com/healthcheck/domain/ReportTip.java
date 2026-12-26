package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ReportTip {
    private String code;
    private String itemCode;
    private String title;
    private String content;
    private Boolean approved;
    private String version;
    private LocalDateTime createdAt;
}
