package com.healthcheck.dto;

import java.util.List;
import java.util.Map;

/** 当前用户通知偏好：可选类型开关、DND 总开关与必须通知类型清单。 */
public record NotificationPreferencesView(
        boolean dndEnabled,
        Map<String, Boolean> optionalTypes,
        List<String> mandatoryTypes) {
}
