package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.PlanPreview;
import org.apache.ibatis.annotations.*;

@Mapper
public interface PlanPreviewMapper {

    @Select("SELECT * FROM plan_previews WHERE preview_no = #{previewNo}")
    PlanPreview findByPreviewNo(String previewNo);

    @Select("SELECT * FROM plan_previews WHERE preview_no = #{previewNo} FOR UPDATE")
    PlanPreview findByPreviewNoForUpdate(String previewNo);

    @Select("SELECT * FROM plan_previews WHERE student_id = #{studentId} AND idempotency_key = #{key}")
    PlanPreview findByIdempotencyKey(@Param("studentId") Long studentId, @Param("key") String key);

    @Insert("INSERT INTO plan_previews(preview_no, student_id, test_id, test_revision, week_start, request_digest, request_json, " +
            "result_json, prescription_id, prescription_snapshot, feasible, status, expires_at) VALUES(#{previewNo}, #{studentId}, " +
            "#{testId}, #{testRevision}, #{weekStart}, #{requestDigest}, #{requestJson}, #{resultJson}, #{prescriptionId}, " +
            "#{prescriptionSnapshot}, #{feasible}, #{status}, #{expiresAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(PlanPreview preview);

    @Update("UPDATE plan_previews SET status = 'CONFIRMED', idempotency_key = #{key}, plan_id = #{planId}, confirmed_at = NOW(3) " +
            "WHERE id = #{id} AND status = 'PREVIEW'")
    int markConfirmed(@Param("id") Long id, @Param("key") String key, @Param("planId") Long planId);
}