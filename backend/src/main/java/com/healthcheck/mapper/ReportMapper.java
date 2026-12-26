package com.healthcheck.mapper;

import com.healthcheck.domain.Report;
import org.apache.ibatis.annotations.*;

@Mapper
public interface ReportMapper {

    @Select("SELECT * FROM reports WHERE id = #{id}")
    Report findById(Long id);

    @Select("SELECT * FROM reports WHERE test_id = #{testId} AND status <> 'SUPERSEDED' ORDER BY id DESC LIMIT 1")
    Report findLatestByTestId(Long testId);

    @Select("SELECT * FROM reports WHERE test_id = #{testId} AND status IN ('COMPLETED', 'FALLBACK') AND status <> 'SUPERSEDED' ORDER BY id DESC LIMIT 1")
    Report findLatestFinishedByTestId(Long testId);

    @Select("SELECT * FROM reports WHERE test_id = #{testId} AND status = 'PENDING' ORDER BY id DESC LIMIT 1")
    Report findPendingByTestId(Long testId);

    @Update("UPDATE reports SET status = 'SUPERSEDED' WHERE test_id = #{testId} AND status <> 'SUPERSEDED'")
    int supersedeActiveByTestId(Long testId);

    @Insert("INSERT INTO reports(test_id, model_name, prompt_version, status, created_by) " +
            "VALUES(#{testId}, #{modelName}, #{promptVersion}, #{status}, #{createdBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Report report);

    @Update("UPDATE reports SET status = #{status}, model_name = #{modelName}, content = #{content}, " +
            "fallback_reason = #{fallbackReason}, error_detail = #{errorDetail} " +
            "WHERE id = #{id} AND status = 'PENDING'")
    int finish(@Param("id") Long id, @Param("status") String status, @Param("modelName") String modelName,
               @Param("content") String content, @Param("fallbackReason") String fallbackReason,
               @Param("errorDetail") String errorDetail);

    @Update("UPDATE reports SET reviewed_by = #{reviewerId}, reviewed_at = NOW(3) " +
            "WHERE id = #{id} AND status IN ('COMPLETED', 'FALLBACK')")
    int markReviewed(@Param("id") Long id, @Param("reviewerId") Long reviewerId);
}
