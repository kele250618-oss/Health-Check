package com.healthcheck.dto;

import java.util.Map;

public record DashboardResponse(String role, Map<String, Long> metrics) {
}
