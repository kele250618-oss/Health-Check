package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** 用户通知偏好：DND 与可选通知类型开关（SYSTEM/教师待办等强制通知不受此表控制）。 */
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
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
