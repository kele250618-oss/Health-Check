package com.healthcheck.dto;

import java.util.List;
import java.util.Map;

/**
 * 当前用户通知偏好：DND 时间窗/当前是否生效、可选类型开关、渠道开关与必须通知类型清单。
 */
public record NotificationPreferencesView(
        boolean dndEnabled,
        String dndStartTime,
        String dndEndTime,
        boolean dndActive,
        Map<String, Boolean> optionalTypes,
        List<String> mandatoryTypes,
        Map<String, Boolean> channels,
        List<String> availableChannels,
        List<String> unavailableChannels) {
}
