package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.ExerciseTemplate;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ExerciseTemplateMapper {

    @Select("SELECT * FROM exercise_templates WHERE id = #{id}")
    ExerciseTemplate findById(Long id);

    @Select("SELECT * FROM exercise_templates WHERE id = #{id} FOR UPDATE")
    ExerciseTemplate findByIdForUpdate(Long id);

    @Select("SELECT * FROM exercise_templates WHERE code = #{code} ORDER BY version DESC LIMIT 1")
    ExerciseTemplate findLatestByCode(String code);

    @Select("<script>SELECT * FROM exercise_templates " +
            "<where>" +
            "<if test='status != null and status != \"\"'>status = #{status}</if>" +
            "</where> ORDER BY target_item_code IS NULL, target_item_code, id</script>")
    List<ExerciseTemplate> list(@Param("status") String status);

    @Select("SELECT * FROM exercise_templates WHERE status = 'ENABLED' AND target_item_code = #{itemCode} ORDER BY id")
    List<ExerciseTemplate> findEnabledByItem(String itemCode);

    @Select("SELECT * FROM exercise_templates WHERE status = 'ENABLED' AND code = #{code} ORDER BY version DESC LIMIT 1")
    ExerciseTemplate findEnabledByCode(String code);

    @Select("SELECT COALESCE(MAX(version), 0) FROM exercise_templates WHERE code = #{code}")
    int maxVersion(String code);

    @Insert("INSERT INTO exercise_templates(code, version, name, category, target_item_code, target_dimension, venue, equipment, " +
            "difficulty, description, instructions, warmup, cooldown, duration_minutes, intensity_low, intensity_high, " +
            "recovery_hours, alternatives, stop_tips, source, status, created_by) VALUES(#{code}, #{version}, #{name}, " +
            "#{category}, #{targetItemCode}, #{targetDimension}, #{venue}, #{equipment}, #{difficulty}, #{description}, " +
            "#{instructions}, #{warmup}, #{cooldown}, #{durationMinutes}, #{intensityLow}, #{intensityHigh}, #{recoveryHours}, " +
            "#{alternatives}, #{stopTips}, #{source}, #{status}, #{createdBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExerciseTemplate template);

    @Update("UPDATE exercise_templates SET name = #{template.name}, category = #{template.category}, target_item_code = #{template.targetItemCode}, " +
            "target_dimension = #{template.targetDimension}, venue = #{template.venue}, equipment = #{template.equipment}, difficulty = #{template.difficulty}, " +
            "description = #{template.description}, instructions = #{template.instructions}, warmup = #{template.warmup}, cooldown = #{template.cooldown}, " +
            "duration_minutes = #{template.durationMinutes}, intensity_low = #{template.intensityLow}, intensity_high = #{template.intensityHigh}, " +
            "recovery_hours = #{template.recoveryHours}, alternatives = #{template.alternatives}, stop_tips = #{template.stopTips}, source = #{template.source}, " +
            "lock_version = lock_version + 1 WHERE id = #{template.id} AND lock_version = #{expectedLock} AND status IN ('DRAFT', 'REJECTED')")
    int updateEditable(@Param("template") ExerciseTemplate template, @Param("expectedLock") int expectedLock);

    @Update("UPDATE exercise_templates SET status = 'PENDING', lock_version = lock_version + 1 " +
            "WHERE id = #{id} AND status IN ('DRAFT', 'REJECTED') AND lock_version = #{expectedLock}")
    int submit(@Param("id") Long id, @Param("expectedLock") int expectedLock);

    @Update("UPDATE exercise_templates SET status = #{newStatus}, reviewed_by = #{reviewedBy}, reviewed_at = NOW(3), " +
            "review_comment = #{comment}, lock_version = lock_version + 1 " +
            "WHERE id = #{id} AND status = 'PENDING' AND lock_version = #{expectedLock}")
    int review(@Param("id") Long id, @Param("newStatus") String newStatus, @Param("reviewedBy") Long reviewedBy,
               @Param("comment") String comment, @Param("expectedLock") int expectedLock);

    @Update("UPDATE exercise_templates SET status = 'DISABLED', lock_version = lock_version + 1 " +
            "WHERE id = #{id} AND status = 'ENABLED' AND lock_version = #{expectedLock}")
    int disable(@Param("id") Long id, @Param("expectedLock") int expectedLock);

    @Update("UPDATE exercise_templates SET status = 'DISABLED', lock_version = lock_version + 1 " +
            "WHERE code = #{code} AND status = 'ENABLED' AND id <> #{exceptId}")
    int disableEnabledByCodeExcept(@Param("code") String code, @Param("exceptId") Long exceptId);
}