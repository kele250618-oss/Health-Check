package com.healthcheck.dto;

import java.time.LocalDateTime;

public record ClassView(Long id, String name, String academicYear, String major, String groupCode,
                        long studentCount, long teacherCount, LocalDateTime createdAt) {
}
