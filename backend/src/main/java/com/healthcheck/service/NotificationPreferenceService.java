package com.healthcheck.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.domain.NotificationPreference;
import com.healthcheck.dto.NotificationPreferencesRequest;
import com.healthcheck.dto.NotificationPreferencesView;
import com.healthcheck.mapper.NotificationPreferenceMapper;
import com.healthcheck.security.SecurityUser;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 本人通知偏好与免打扰：只过滤可选通知；SYSTEM、教师待办类通知始终投递。
 * 未保存过偏好的用户按全部开启、DND 关闭处理。
 * <p>
 * 可选通知的站内投递需同时满足：channel_in_app=true、对应类型开关为 true、当前不在 DND 时间窗内。
 * EMAIL/SMS/WECHAT 渠道开关仅持久化并通过接口返回，当前没有发送实现，不会产生真实外发。
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class NotificationPreferenceService {

    public static final List<String> OPTIONAL_TYPES = List.of(
            NotificationService.TYPE_REPORT_PUBLISHED,
            NotificationService.TYPE_EXEMPTION_REVIEWED,
            NotificationService.TYPE_MAKEUP_CREATED,
            NotificationService.TYPE_SCORE_APPEAL_ACCEPTED,
            NotificationService.TYPE_SCORE_APPEAL_REJECTED,
            NotificationService.TYPE_SCORE_APPEAL_CORRECTED
    );

    public static final List<String> MANDATORY_TYPES = List.of(
            NotificationService.TYPE_SYSTEM,
            NotificationService.TYPE_EXEMPTION_SUBMITTED,
            NotificationService.TYPE_GROWTH_ADJUSTMENT_REQUESTED,
            NotificationService.TYPE_GROWTH_RESUME_REQUESTED,
            NotificationService.TYPE_GROWTH_REVIEW_SUBMITTED,
            NotificationService.TYPE_SCORE_APPEAL_SUBMITTED,
            NotificationService.TYPE_PRESCRIPTION_APPROVED,
            NotificationService.TYPE_PRESCRIPTION_REJECTED,
            NotificationService.TYPE_PRESCRIPTION_REFERRAL
    );

    public static final String CHANNEL_IN_APP = "IN_APP";
    public static final String CHANNEL_EMAIL = "EMAIL";
    public static final String CHANNEL_SMS = "SMS";
    public static final String CHANNEL_WECHAT = "WECHAT";

    /** 当前可实际投递的渠道，仅站内通知。 */
    public static final List<String> AVAILABLE_CHANNELS = List.of(CHANNEL_IN_APP);
    /** 仅保存偏好、暂无真实发送实现的渠道。 */
    public static final List<String> UNAVAILABLE_CHANNELS =
            List.of(CHANNEL_EMAIL, CHANNEL_SMS, CHANNEL_WECHAT);
    private static final List<String> CHANNELS = List.of(
            CHANNEL_IN_APP, CHANNEL_EMAIL, CHANNEL_SMS, CHANNEL_WECHAT);

    private static final DateTimeFormatter DND_TIME_FORMAT = DateTimeFormatter.ofPattern("HH:mm");
    private static final Pattern DND_TIME_PATTERN = Pattern.compile("^(?:[01]\\d|2[0-3]):[0-5]\\d$");

    private final NotificationPreferenceMapper preferenceMapper;
    private final AccessService accessService;
    private final Clock clock;

    public NotificationPreferencesView get() {
        SecurityUser user = accessService.requireUser();
        return view(current(user.getId()));
    }

    public NotificationPreferencesView update(NotificationPreferencesRequest request) {
        SecurityUser user = accessService.requireUser();
        if (request == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败",
                    List.of(new FieldErrorItem("preferences", "preferences 不能为空")));
        }
        List<FieldErrorItem> errors = new ArrayList<>();
        validateOptionalTypes(request.optionalTypes(), errors);
        validateChannels(request.channels(), errors);

        boolean startProvided = request.dndStartTime() != null;
        boolean endProvided = request.dndEndTime() != null;
        if (startProvided != endProvided) {
            String missing = startProvided ? "dndEndTime" : "dndStartTime";
            errors.add(new FieldErrorItem(missing, "免打扰开始与结束时间必须同时设置或同时为空"));
        }
        LocalTime dndStart = parseDndTime(request.dndStartTime(), "dndStartTime", errors);
        LocalTime dndEnd = parseDndTime(request.dndEndTime(), "dndEndTime", errors);

        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败", errors);
        }
        NotificationPreference preference = current(user.getId());
        if (request.dndEnabled() != null) {
            preference.setDndEnabled(request.dndEnabled());
        }
        // 时间字段 null 表示显式清空；两者同时为空且 DND 开启时按全天免打扰处理。
        preference.setDndStartTime(dndStart);
        preference.setDndEndTime(dndEnd);
        if (request.optionalTypes() != null) {
            for (Map.Entry<String, Boolean> entry : request.optionalTypes().entrySet()) {
                setOptional(preference, entry.getKey(), entry.getValue());
            }
        }
        if (request.channels() != null) {
            for (Map.Entry<String, Boolean> entry : request.channels().entrySet()) {
                setChannel(preference, entry.getKey(), entry.getValue());
            }
        }
        preferenceMapper.upsert(preference);
        return view(preference);
    }

    /** 仅控制可选类型；强制类型、未知类型与偏好读取失败均按投递处理。 */
    public boolean isDeliverable(Long userId, String type) {
        if (userId == null || !OPTIONAL_TYPES.contains(type)) {
            return true;
        }
        try {
            NotificationPreference preference = preferenceMapper.findByUserId(userId);
            if (preference == null) {
                return true;
            }
            if (!inAppChannelEnabled(preference)) {
                return false;
            }
            if (dndActive(preference, LocalTime.now(clock))) {
                return false;
            }
            return Boolean.TRUE.equals(optionalValue(preference, type));
        } catch (Exception ex) {
            log.warn("读取通知偏好失败，按默认投递处理：userId={}, type={}, reason={}",
                    userId, type, ex.getMessage());
            return true;
        }
    }

    /**
     * DND 时间窗计算：开始时间包含、结束时间不包含；跨午夜时按 start &gt; end 处理；
     * 开始与结束相等视为全天；只设置一个时间属于非法状态，不抑制投递。
     */
    static boolean isDndActive(boolean dndEnabled, LocalTime start, LocalTime end, LocalTime now) {
        if (!dndEnabled) {
            return false;
        }
        if (start == null && end == null) {
            return true;
        }
        if (start == null || end == null) {
            return false;
        }
        if (start.equals(end)) {
            return true;
        }
        if (start.isBefore(end)) {
            return !now.isBefore(start) && now.isBefore(end);
        }
        return !now.isBefore(start) || now.isBefore(end);
    }

    private NotificationPreference current(Long userId) {
        NotificationPreference preference = preferenceMapper.findByUserId(userId);
        return preference != null ? preference : defaults(userId);
    }

    private NotificationPreference defaults(Long userId) {
        NotificationPreference preference = new NotificationPreference();
        preference.setUserId(userId);
        preference.setReportPublished(true);
        preference.setExemptionReviewed(true);
        preference.setMakeupCreated(true);
        preference.setScoreAppealAccepted(true);
        preference.setScoreAppealRejected(true);
        preference.setScoreAppealCorrected(true);
        preference.setDndEnabled(false);
        preference.setDndStartTime(null);
        preference.setDndEndTime(null);
        preference.setChannelInApp(true);
        preference.setChannelEmail(false);
        preference.setChannelSms(false);
        preference.setChannelWechat(false);
        return preference;
    }

    private NotificationPreferencesView view(NotificationPreference preference) {
        Map<String, Boolean> optional = new LinkedHashMap<>();
        for (String type : OPTIONAL_TYPES) {
            optional.put(type, Boolean.TRUE.equals(optionalValue(preference, type)));
        }
        Map<String, Boolean> channels = new LinkedHashMap<>();
        channels.put(CHANNEL_IN_APP, inAppChannelEnabled(preference));
        channels.put(CHANNEL_EMAIL, Boolean.TRUE.equals(preference.getChannelEmail()));
        channels.put(CHANNEL_SMS, Boolean.TRUE.equals(preference.getChannelSms()));
        channels.put(CHANNEL_WECHAT, Boolean.TRUE.equals(preference.getChannelWechat()));
        boolean dndEnabled = Boolean.TRUE.equals(preference.getDndEnabled());
        return new NotificationPreferencesView(
                dndEnabled,
                formatDndTime(preference.getDndStartTime()),
                formatDndTime(preference.getDndEndTime()),
                dndActive(preference, LocalTime.now(clock)),
                optional,
                MANDATORY_TYPES,
                channels,
                AVAILABLE_CHANNELS,
                UNAVAILABLE_CHANNELS);
    }

    private boolean dndActive(NotificationPreference preference, LocalTime now) {
        return isDndActive(Boolean.TRUE.equals(preference.getDndEnabled()),
                preference.getDndStartTime(), preference.getDndEndTime(), now);
    }

    /** 数据缺省时 IN_APP 按开启处理，保持无偏好行用户的旧行为。 */
    private boolean inAppChannelEnabled(NotificationPreference preference) {
        return preference.getChannelInApp() == null || preference.getChannelInApp();
    }

    private void validateOptionalTypes(Map<String, Boolean> optionalTypes, List<FieldErrorItem> errors) {
        if (optionalTypes == null) {
            return;
        }
        for (Map.Entry<String, Boolean> entry : optionalTypes.entrySet()) {
            if (!OPTIONAL_TYPES.contains(entry.getKey())) {
                errors.add(new FieldErrorItem("optionalTypes." + entry.getKey(), "该通知类型不可设置偏好"));
            } else if (entry.getValue() == null) {
                errors.add(new FieldErrorItem("optionalTypes." + entry.getKey(), "偏好值不能为空"));
            }
        }
    }

    private void validateChannels(Map<String, Boolean> channels, List<FieldErrorItem> errors) {
        if (channels == null) {
            return;
        }
        for (Map.Entry<String, Boolean> entry : channels.entrySet()) {
            if (!CHANNELS.contains(entry.getKey())) {
                errors.add(new FieldErrorItem("channels." + entry.getKey(), "该通知渠道不可设置"));
            } else if (entry.getValue() == null) {
                errors.add(new FieldErrorItem("channels." + entry.getKey(), "偏好值不能为空"));
            }
        }
    }

    private LocalTime parseDndTime(String value, String field, List<FieldErrorItem> errors) {
        if (value == null) {
            return null;
        }
        if (!DND_TIME_PATTERN.matcher(value).matches()) {
            errors.add(new FieldErrorItem(field, "时间格式必须为 HH:mm"));
            return null;
        }
        return LocalTime.parse(value, DND_TIME_FORMAT);
    }

    private String formatDndTime(LocalTime time) {
        return time == null ? null : time.format(DND_TIME_FORMAT);
    }

    private Boolean optionalValue(NotificationPreference preference, String type) {
        return switch (type) {
            case NotificationService.TYPE_REPORT_PUBLISHED -> preference.getReportPublished();
            case NotificationService.TYPE_EXEMPTION_REVIEWED -> preference.getExemptionReviewed();
            case NotificationService.TYPE_MAKEUP_CREATED -> preference.getMakeupCreated();
            case NotificationService.TYPE_SCORE_APPEAL_ACCEPTED -> preference.getScoreAppealAccepted();
            case NotificationService.TYPE_SCORE_APPEAL_REJECTED -> preference.getScoreAppealRejected();
            case NotificationService.TYPE_SCORE_APPEAL_CORRECTED -> preference.getScoreAppealCorrected();
            default -> true;
        };
    }

    private void setOptional(NotificationPreference preference, String type, boolean value) {
        switch (type) {
            case NotificationService.TYPE_REPORT_PUBLISHED -> preference.setReportPublished(value);
            case NotificationService.TYPE_EXEMPTION_REVIEWED -> preference.setExemptionReviewed(value);
            case NotificationService.TYPE_MAKEUP_CREATED -> preference.setMakeupCreated(value);
            case NotificationService.TYPE_SCORE_APPEAL_ACCEPTED -> preference.setScoreAppealAccepted(value);
            case NotificationService.TYPE_SCORE_APPEAL_REJECTED -> preference.setScoreAppealRejected(value);
            case NotificationService.TYPE_SCORE_APPEAL_CORRECTED -> preference.setScoreAppealCorrected(value);
            default -> {
                // validated before applying
            }
        }
    }

    private void setChannel(NotificationPreference preference, String channel, boolean value) {
        switch (channel) {
            case CHANNEL_IN_APP -> preference.setChannelInApp(value);
            case CHANNEL_EMAIL -> preference.setChannelEmail(value);
            case CHANNEL_SMS -> preference.setChannelSms(value);
            case CHANNEL_WECHAT -> preference.setChannelWechat(value);
            default -> {
                // validated before applying
            }
        }
    }
}
