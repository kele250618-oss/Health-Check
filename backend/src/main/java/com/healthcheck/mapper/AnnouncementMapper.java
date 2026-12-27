package com.healthcheck.mapper;

import com.healthcheck.domain.Announcement;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface AnnouncementMapper {

    @Insert("INSERT INTO announcements(title, content, link, status, created_by) " +
            "VALUES(#{title}, #{content}, #{link}, #{status}, #{createdBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Announcement announcement);

    @Select("SELECT a.*, (SELECT COUNT(*) FROM notifications n WHERE n.announcement_id = a.id) AS recipient_count " +
            "FROM announcements a WHERE a.id = #{id}")
    Announcement findById(Long id);

    @Select("SELECT a.*, (SELECT COUNT(*) FROM notifications n WHERE n.announcement_id = a.id) AS recipient_count " +
            "FROM announcements a ORDER BY a.id DESC")
    List<Announcement> findAllWithRecipientCount();

    @Update("UPDATE announcements SET title = #{title}, content = #{content}, link = #{link}, " +
            "updated_at = CURRENT_TIMESTAMP(3) WHERE id = #{id}")
    int updateContent(@Param("id") Long id, @Param("title") String title,
                      @Param("content") String content, @Param("link") String link);

    @Update("UPDATE announcements SET status = 'PUBLISHED', published_at = CURRENT_TIMESTAMP(3), " +
            "updated_at = CURRENT_TIMESTAMP(3) WHERE id = #{id} AND status = 'DRAFT'")
    int publish(Long id);

    @Update("UPDATE announcements SET status = 'REVOKED', revoked_at = CURRENT_TIMESTAMP(3), " +
            "updated_at = CURRENT_TIMESTAMP(3) WHERE id = #{id} AND status = 'PUBLISHED'")
    int revoke(Long id);
}
