package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ClassEntity {
    private Long id;
    private String name;
    private String academicYear;
    private String major;
    private String groupCode;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
