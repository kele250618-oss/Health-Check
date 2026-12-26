package com.healthcheck.growth.dto;

import java.time.LocalDate;

public final class TemplateDtos {

    private TemplateDtos() {
    }

    public record TemplateRequest(String code, String name, String category, String targetItemCode,
                                  String targetDimension, String venue, java.util.List<String> equipment,
                                  String difficulty, String description, String instructions, String warmup,
                                  String cooldown, Integer durationMinutes, Integer intensityLow,
                                  Integer intensityHigh, Integer recoveryHours,
                                  java.util.List<String> alternatives, String stopTips, String source,
                                  Integer expectedLockVersion) {
    }

    public record TemplateReviewRequest(String decision, String comment, Integer expectedLockVersion) {
    }

    public record TemplateActionRequest(Integer expectedLockVersion) {
    }
}