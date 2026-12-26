package com.healthcheck.dto;

import java.time.LocalDateTime;
import java.util.List;

public record RuleSetDetail(Long id, String code, String name, Integer version, String source, String scope,
                            String roundingMode, String status, boolean isDemo, Object formalConfig, String notes,
                            Long createdBy, String createdByName, String publishedByName,
                            LocalDateTime createdAt, LocalDateTime publishedAt,
                            List<RuleDto> rules, List<String> groups) {
}
