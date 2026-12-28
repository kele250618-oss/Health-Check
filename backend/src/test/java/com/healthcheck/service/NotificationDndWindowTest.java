package com.healthcheck.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * DND 时间窗纯逻辑单元测试：不依赖当前系统时间，覆盖开始包含/结束不包含、跨午夜、
 * 开始等于结束视为全天、只设置一个时间视为非法（不抑制投递）。
 */
class NotificationDndWindowTest {

    private static final LocalTime T00 = LocalTime.of(0, 0);
    private static final LocalTime T06 = LocalTime.of(6, 0);
    private static final LocalTime T08 = LocalTime.of(8, 0);
    private static final LocalTime T12 = LocalTime.of(12, 0);
    private static final LocalTime T18 = LocalTime.of(18, 0);
    private static final LocalTime T22 = LocalTime.of(22, 0);

    @Test
    @DisplayName("DND 关闭时任何时间窗都不生效")
    void disabledNeverActive() {
        assertThat(NotificationPreferenceService.isDndActive(false, null, null, T12)).isFalse();
        assertThat(NotificationPreferenceService.isDndActive(false, T22, T06, T12)).isFalse();
    }

    @Test
    @DisplayName("开启 DND 且两个时间均为空：全天生效")
    void bothTimesNullIsAllDay() {
        assertThat(NotificationPreferenceService.isDndActive(true, null, null, T00)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, null, null, T12)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, null, null, LocalTime.of(23, 59, 59))).isTrue();
    }

    @Test
    @DisplayName("开始与结束相等：视为全天生效")
    void equalStartAndEndIsAllDay() {
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T08, T00)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T08, T08)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T08, LocalTime.of(23, 59))).isTrue();
    }

    @Test
    @DisplayName("普通时间窗：开始包含、结束不包含")
    void normalWindowIsStartInclusiveEndExclusive() {
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T18, LocalTime.of(7, 59, 59))).isFalse();
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T18, T08)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T18, T12)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T18, LocalTime.of(17, 59, 59))).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T18, T18)).isFalse();
        assertThat(NotificationPreferenceService.isDndActive(true, T08, T18, LocalTime.of(18, 0, 1))).isFalse();
    }

    @Test
    @DisplayName("跨午夜时间窗：22:00-06:00 覆盖两段，边界同样开始包含/结束不包含")
    void overnightWindow() {
        assertThat(NotificationPreferenceService.isDndActive(true, T22, T06, LocalTime.of(21, 59, 59))).isFalse();
        assertThat(NotificationPreferenceService.isDndActive(true, T22, T06, T22)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T22, T06, LocalTime.of(23, 59, 59))).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T22, T06, T00)).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T22, T06, LocalTime.of(5, 59, 59))).isTrue();
        assertThat(NotificationPreferenceService.isDndActive(true, T22, T06, T06)).isFalse();
        assertThat(NotificationPreferenceService.isDndActive(true, T22, T06, T12)).isFalse();
    }

    @Test
    @DisplayName("只设置一个时间：非法状态，不抑制投递")
    void singleTimeDoesNotSuppress() {
        assertThat(NotificationPreferenceService.isDndActive(true, T22, null, T22)).isFalse();
        assertThat(NotificationPreferenceService.isDndActive(true, null, T06, T00)).isFalse();
    }
}
