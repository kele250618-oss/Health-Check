package com.healthcheck.mapper;

import com.healthcheck.domain.Notification;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface NotificationMapper {

    @Insert("INSERT INTO notifications(user_id, type, title, content, link) " +
            "VALUES(#{userId}, #{type}, #{title}, #{content}, #{link})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Notification notification);

    @Select("SELECT * FROM notifications WHERE user_id = #{userId} ORDER BY id DESC LIMIT #{limit}")
    List<Notification> findRecentByUser(@Param("userId") Long userId, @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM notifications WHERE user_id = #{userId} AND read_at IS NULL")
    int countUnread(@Param("userId") Long userId);

    @Select("SELECT * FROM notifications WHERE id = #{id}")
    Notification findById(Long id);

    /** 仅当属于本人且未读时置为已读，返回受影响行数（幂等：重复标记返回 0）。 */
    @Update("UPDATE notifications SET read_at = CURRENT_TIMESTAMP(3) " +
            "WHERE id = #{id} AND user_id = #{userId} AND read_at IS NULL")
    int markRead(@Param("id") Long id, @Param("userId") Long userId);

    @Update("UPDATE notifications SET read_at = CURRENT_TIMESTAMP(3) " +
            "WHERE user_id = #{userId} AND read_at IS NULL")
    int markAllRead(@Param("userId") Long userId);
}
