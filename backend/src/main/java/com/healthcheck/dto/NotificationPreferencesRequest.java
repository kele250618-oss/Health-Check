package com.healthcheck.dto;

import java.util.Map;

/**
 * 更新本人通知偏好。
 * <p>
 * dndEnabled 为 null 时保留当前值；dndStartTime/dndEndTime 为 null 表示清空该时间
 * （两者同时为空且 dndEnabled=true 时为全天免打扰）。optionalTypes/channels 为 null 时保留当前值。
 * 时间使用 "HH:mm" 文本，由服务层校验并转换为 LocalTime。
 */
public record NotificationPreferencesRequest(
        Boolean dndEnabled,
        String dndStartTime,
        String dndEndTime,
        Map<String, Boolean> optionalTypes,
        Map<String, Boolean> channels) {
}
