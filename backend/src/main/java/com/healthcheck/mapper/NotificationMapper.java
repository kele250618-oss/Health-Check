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

    @Select("SELECT * FROM notifications WHERE user_id = #{userId} AND deleted_at IS NULL " +
            "ORDER BY id DESC LIMIT #{limit}")
    List<Notification> findRecentByUser(@Param("userId") Long userId, @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM notifications WHERE user_id = #{userId} " +
            "AND read_at IS NULL AND deleted_at IS NULL")
    int countUnread(@Param("userId") Long userId);

    @Select("""
            <script>
            SELECT COUNT(*) FROM notifications
            WHERE user_id = #{userId} AND deleted_at IS NULL
            <if test="type != null"> AND type = #{type}</if>
            <if test="unreadOnly"> AND read_at IS NULL</if>
            </script>
            """)
    int countByUser(@Param("userId") Long userId, @Param("type") String type,
                    @Param("unreadOnly") boolean unreadOnly);

    @Select("""
            <script>
            SELECT * FROM notifications
            WHERE user_id = #{userId} AND deleted_at IS NULL
            <if test="type != null"> AND type = #{type}</if>
            <if test="unreadOnly"> AND read_at IS NULL</if>
            ORDER BY id DESC
            LIMIT #{offset}, #{size}
            </script>
            """)
    List<Notification> findPageByUser(@Param("userId") Long userId, @Param("type") String type,
                                      @Param("unreadOnly") boolean unreadOnly,
                                      @Param("offset") long offset, @Param("size") int size);

    @Select("SELECT * FROM notifications WHERE id = #{id} AND deleted_at IS NULL")
    Notification findById(Long id);

    /** 仅当属于本人且未读时置为已读，返回受影响行数（幂等：重复标记返回 0）。 */
    @Update("UPDATE notifications SET read_at = CURRENT_TIMESTAMP(3) " +
            "WHERE id = #{id} AND user_id = #{userId} AND read_at IS NULL AND deleted_at IS NULL")
    int markRead(@Param("id") Long id, @Param("userId") Long userId);

    /** 仅当属于本人且已读时置为未读，返回受影响行数（幂等：重复标记返回 0）。 */
    @Update("UPDATE notifications SET read_at = NULL " +
            "WHERE id = #{id} AND user_id = #{userId} AND read_at IS NOT NULL AND deleted_at IS NULL")
    int markUnread(@Param("id") Long id, @Param("userId") Long userId);

    @Update("UPDATE notifications SET read_at = CURRENT_TIMESTAMP(3) " +
            "WHERE user_id = #{userId} AND read_at IS NULL AND deleted_at IS NULL")
    int markAllRead(@Param("userId") Long userId);

    /** 仅本人、未删除时软删除单条通知；不物理删除，便于公告接收记录与后续审计保留。 */
    @Update("UPDATE notifications SET deleted_at = CURRENT_TIMESTAMP(3) " +
            "WHERE id = #{id} AND user_id = #{userId} AND deleted_at IS NULL")
    int softDelete(@Param("id") Long id, @Param("userId") Long userId);

    /** 发布系统公告：按发布时所有启用账号（含管理员）各生成一条 SYSTEM 通知。 */
    @Insert("""
            INSERT INTO notifications(user_id, type, title, content, link, announcement_id)
            SELECT id, 'SYSTEM', #{title}, #{content}, #{link}, #{announcementId}
            FROM users WHERE enabled = 1
            """)
    int insertAnnouncementForAll(@Param("announcementId") Long announcementId, @Param("title") String title,
                                 @Param("content") String content, @Param("link") String link);

    /** 编辑已发布公告时，同步修改所有尚未删除的投递副本，保留用户已读状态。 */
    @Update("""
            UPDATE notifications SET title = #{title}, content = #{content}, link = #{link}
            WHERE announcement_id = #{announcementId} AND deleted_at IS NULL
            """)
    int updateAnnouncementForAll(@Param("announcementId") Long announcementId, @Param("title") String title,
                                 @Param("content") String content, @Param("link") String link);

    /** 撤回已发布公告：软删除该公告的投递副本，保留数据与接收记录。 */
    @Update("UPDATE notifications SET deleted_at = CURRENT_TIMESTAMP(3) " +
            "WHERE announcement_id = #{announcementId} AND deleted_at IS NULL")
    int archiveAnnouncementForAll(@Param("announcementId") Long announcementId);
}
