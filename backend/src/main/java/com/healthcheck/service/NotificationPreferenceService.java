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

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 本人通知偏好与免打扰：只过滤可选通知；SYSTEM、教师待办类通知始终投递。
 * 未保存过偏好的用户按全部开启、DND 关闭处理。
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
            NotificationService.TYPE_SCORE_APPEAL_SUBMITTED
    );

    private final NotificationPreferenceMapper preferenceMapper;
    private final AccessService accessService;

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
        if (request.optionalTypes() != null) {
            for (Map.Entry<String, Boolean> entry : request.optionalTypes().entrySet()) {
                if (!OPTIONAL_TYPES.contains(entry.getKey())) {
                    errors.add(new FieldErrorItem("optionalTypes." + entry.getKey(), "该通知类型不可设置偏好"));
                } else if (entry.getValue() == null) {
                    errors.add(new FieldErrorItem("optionalTypes." + entry.getKey(), "偏好值不能为空"));
                }
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请求参数校验失败", errors);
        }
        NotificationPreference preference = current(user.getId());
        if (request.dndEnabled() != null) {
            preference.setDndEnabled(request.dndEnabled());
        }
        if (request.optionalTypes() != null) {
            for (Map.Entry<String, Boolean> entry : request.optionalTypes().entrySet()) {
                setOptional(preference, entry.getKey(), entry.getValue());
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
            if (Boolean.TRUE.equals(preference.getDndEnabled())) {
                return false;
            }
            return Boolean.TRUE.equals(optionalValue(preference, type));
        } catch (Exception ex) {
            log.warn("读取通知偏好失败，按默认投递处理：userId={}, type={}, reason={}",
                    userId, type, ex.getMessage());
            return true;
        }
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
        return preference;
    }

    private NotificationPreferencesView view(NotificationPreference preference) {
        Map<String, Boolean> optional = new LinkedHashMap<>();
        for (String type : OPTIONAL_TYPES) {
            optional.put(type, Boolean.TRUE.equals(optionalValue(preference, type)));
        }
        return new NotificationPreferencesView(Boolean.TRUE.equals(preference.getDndEnabled()),
                optional, MANDATORY_TYPES);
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
}
