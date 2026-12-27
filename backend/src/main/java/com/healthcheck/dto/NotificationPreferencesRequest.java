package com.healthcheck.dto;

import java.util.Map;

/** 更新本人通知偏好；optionalTypes 仅接受可选通知类型键，缺省字段保留当前值。 */
public record NotificationPreferencesRequest(
        Boolean dndEnabled,
        Map<String, Boolean> optionalTypes) {
}
