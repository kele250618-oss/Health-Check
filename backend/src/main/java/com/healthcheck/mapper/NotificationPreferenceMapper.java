package com.healthcheck.mapper;

import com.healthcheck.domain.NotificationPreference;
import org.apache.ibatis.annotations.*;

@Mapper
public interface NotificationPreferenceMapper {

    @Select("SELECT * FROM notification_preferences WHERE user_id = #{userId}")
    NotificationPreference findByUserId(Long userId);

    @Insert("""
            INSERT INTO notification_preferences(
                user_id, report_published, exemption_reviewed, makeup_created,
                score_appeal_accepted, score_appeal_rejected, score_appeal_corrected, dnd_enabled,
                dnd_start_time, dnd_end_time,
                channel_in_app, channel_email, channel_sms, channel_wechat
            ) VALUES(
                #{userId}, #{reportPublished}, #{exemptionReviewed}, #{makeupCreated},
                #{scoreAppealAccepted}, #{scoreAppealRejected}, #{scoreAppealCorrected}, #{dndEnabled},
                #{dndStartTime}, #{dndEndTime},
                #{channelInApp}, #{channelEmail}, #{channelSms}, #{channelWechat}
            )
            ON DUPLICATE KEY UPDATE
                report_published = VALUES(report_published),
                exemption_reviewed = VALUES(exemption_reviewed),
                makeup_created = VALUES(makeup_created),
                score_appeal_accepted = VALUES(score_appeal_accepted),
                score_appeal_rejected = VALUES(score_appeal_rejected),
                score_appeal_corrected = VALUES(score_appeal_corrected),
                dnd_enabled = VALUES(dnd_enabled),
                dnd_start_time = VALUES(dnd_start_time),
                dnd_end_time = VALUES(dnd_end_time),
                channel_in_app = VALUES(channel_in_app),
                channel_email = VALUES(channel_email),
                channel_sms = VALUES(channel_sms),
                channel_wechat = VALUES(channel_wechat)
            """)
    int upsert(NotificationPreference preference);
}
