package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtHealthScreening;
import org.apache.ibatis.annotations.*;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface ExtHealthScreeningMapper {

    @Insert("INSERT INTO ext_health_screening(student_id, questionnaire_version, is_regularly_active, has_cmr_disease, " +
            "has_warning_symptoms, desired_intensity, answers_json, screening_level, clearance_required, status, valid_until) " +
            "VALUES(#{studentId}, #{questionnaireVersion}, #{isRegularlyActive}, #{hasCmrDisease}, #{hasWarningSymptoms}, " +
            "#{desiredIntensity}, #{answersJson}, #{screeningLevel}, #{clearanceRequired}, #{status}, #{validUntil})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExtHealthScreening screening);

    @Select("SELECT * FROM ext_health_screening WHERE id = #{id}")
    ExtHealthScreening findById(Long id);

    @Select("SELECT * FROM ext_health_screening WHERE student_id = #{studentId} ORDER BY id DESC LIMIT 20")
    List<ExtHealthScreening> findByStudent(Long studentId);

    @Select("SELECT * FROM ext_health_screening WHERE student_id = #{studentId} " +
            "AND status = 'ACTIVE' AND valid_until > #{now} ORDER BY id DESC LIMIT 1")
    ExtHealthScreening findLatestActive(@Param("studentId") Long studentId, @Param("now") LocalDateTime now);

    @Update("UPDATE ext_health_screening SET status = 'EXPIRED' WHERE student_id = #{studentId} " +
            "AND status = 'ACTIVE' AND valid_until <= #{now}")
    int expireStale(@Param("studentId") Long studentId, @Param("now") LocalDateTime now);
}