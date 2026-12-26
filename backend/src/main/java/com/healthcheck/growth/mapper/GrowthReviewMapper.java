package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.GrowthReview;
import org.apache.ibatis.annotations.*;

import java.time.LocalDate;
import java.util.List;

@Mapper
public interface GrowthReviewMapper {

    @Select("SELECT * FROM growth_reviews WHERE id = #{id}")
    GrowthReview findById(Long id);

    @Select("SELECT * FROM growth_reviews WHERE id = #{id} FOR UPDATE")
    GrowthReview findByIdForUpdate(Long id);

    @Select("SELECT * FROM growth_reviews WHERE student_id = #{studentId} AND week_start = #{weekStart} " +
            "AND source_version = #{sourceVersion}")
    GrowthReview findBySource(@Param("studentId") Long studentId, @Param("weekStart") LocalDate weekStart,
                              @Param("sourceVersion") String sourceVersion);

    @Select("SELECT * FROM growth_reviews WHERE student_id = #{studentId} ORDER BY week_start DESC, id DESC LIMIT 30")
    List<GrowthReview> findByStudent(Long studentId);

    @Select("SELECT * FROM growth_reviews WHERE student_id = #{studentId} AND week_start = #{weekStart} ORDER BY id DESC LIMIT 1")
    GrowthReview findLatestByStudentWeek(@Param("studentId") Long studentId, @Param("weekStart") LocalDate weekStart);

    @Select("SELECT a.* FROM growth_reviews a JOIN members m ON m.user_id = a.student_id AND m.role_in_class = 'STUDENT' " +
            "WHERE m.class_id = #{classId} AND a.status = #{status} ORDER BY a.id")
    List<GrowthReview> findByClassAndStatus(@Param("classId") Long classId, @Param("status") String status);

    @Insert("INSERT INTO growth_reviews(student_id, week_start, source_version, status, content, model_name, model_source, " +
            "fallback_reason, prompt_version, duration_ms, requested_by) VALUES(#{studentId}, #{weekStart}, #{sourceVersion}, #{status}, " +
            "#{content}, #{modelName}, #{modelSource}, #{fallbackReason}, #{promptVersion}, #{durationMs}, #{requestedBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(GrowthReview review);

    @Update("UPDATE growth_reviews SET status = #{status}, reviewed_by = #{reviewedBy}, reviewed_at = NOW(3), " +
            "review_comment = #{comment} WHERE id = #{id} AND status = 'PENDING_REVIEW'")
    int review(@Param("id") Long id, @Param("status") String status, @Param("reviewedBy") Long reviewedBy,
               @Param("comment") String comment);

    @Update("UPDATE growth_reviews SET status = 'REVOKED' WHERE student_id = #{studentId} AND status = 'PENDING_REVIEW'")
    int revokePending(Long studentId);

    @Update("UPDATE growth_reviews SET status = 'REVOKED' WHERE id = #{id} AND status IN ('PENDING_REVIEW', 'APPROVED')")
    int revokeById(Long id);
}