package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;
import java.time.LocalTime;

/**
 * 用户通知偏好：DND 时间窗、渠道开关与可选通知类型开关
 * （SYSTEM/教师待办等强制通知不受此表控制）。
 */
@Data
public class NotificationPreference {
    private Long userId;
    private Boolean reportPublished;
    private Boolean exemptionReviewed;
    private Boolean makeupCreated;
    private Boolean scoreAppealAccepted;
    private Boolean scoreAppealRejected;
    private Boolean scoreAppealCorrected;
    private Boolean dndEnabled;
    private LocalTime dndStartTime;
    private LocalTime dndEndTime;
    private Boolean channelInApp;
    private Boolean channelEmail;
    private Boolean channelSms;
    private Boolean channelWechat;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
