package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.GrowthPlan;
import org.apache.ibatis.annotations.*;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface GrowthPlanMapper {

    @Select("SELECT * FROM growth_plans WHERE id = #{id}")
    GrowthPlan findById(Long id);

    @Select("SELECT * FROM growth_plans WHERE id = #{id} FOR UPDATE")
    GrowthPlan findByIdForUpdate(Long id);

    @Select("SELECT * FROM growth_plans WHERE student_id = #{studentId} AND week_start = #{weekStart} ORDER BY version DESC LIMIT 1")
    GrowthPlan findLatestByStudentAndWeek(@Param("studentId") Long studentId, @Param("weekStart") LocalDate weekStart);

    @Select("SELECT * FROM growth_plans WHERE student_id = #{studentId} ORDER BY week_start DESC, version DESC LIMIT 1")
    GrowthPlan findLatestByStudent(Long studentId);

    @Select("SELECT * FROM growth_plans WHERE student_id = #{studentId} ORDER BY week_start DESC, version DESC LIMIT 20")
    List<GrowthPlan> findByStudent(Long studentId);

    @Select("SELECT * FROM growth_plans WHERE student_id = #{studentId} AND status IN ('ACTIVE', 'PAUSED') " +
            "ORDER BY week_start DESC, version DESC LIMIT 1")
    GrowthPlan findEffectiveByStudent(Long studentId);

    @Select("SELECT * FROM growth_plans WHERE student_id = #{studentId} AND status IN ('ACTIVE', 'PAUSED')")
    List<GrowthPlan> findEffectiveByStudentAll(Long studentId);

    @Select("SELECT COALESCE(MAX(version), 0) FROM growth_plans WHERE student_id = #{studentId} AND week_start = #{weekStart}")
    int maxVersion(@Param("studentId") Long studentId, @Param("weekStart") LocalDate weekStart);

    @Select("SELECT * FROM growth_plans WHERE test_id = #{testId} AND status IN ('ACTIVE', 'PAUSED')")
    List<GrowthPlan> findEffectiveByTest(Long testId);

    @Select("SELECT * FROM growth_plans WHERE student_id = #{studentId} AND week_start BETWEEN #{from} AND #{to} ORDER BY week_start")
    List<GrowthPlan> findByStudentBetween(@Param("studentId") Long studentId, @Param("from") LocalDate from, @Param("to") LocalDate to);

    @Select("SELECT * FROM growth_plans WHERE week_start = #{weekStart} ORDER BY student_id, version DESC")
    List<GrowthPlan> findByWeek(@Param("weekStart") LocalDate weekStart);

    @Insert("INSERT INTO growth_plans(student_id, test_id, test_revision, batch_id, week_start, goal_item_code, goal_item_name, " +
            "status, strategy_version, source_revision, prescription_id, prescription_snapshot, version, lock_version, pause_reason, " +
            "pause_note, freeze_reason, confirmed_at) " +
            "VALUES(#{studentId}, #{testId}, #{testRevision}, #{batchId}, #{weekStart}, #{goalItemCode}, #{goalItemName}, #{status}, " +
            "#{strategyVersion}, #{sourceRevision}, #{prescriptionId}, #{prescriptionSnapshot}, #{version}, 0, #{pauseReason}, " +
            "#{pauseNote}, #{freezeReason}, #{confirmedAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(GrowthPlan plan);

    @Update("UPDATE growth_plans SET status = 'PAUSED', pause_reason = #{reason}, pause_note = #{note}, paused_at = #{at}, " +
            "lock_version = lock_version + 1 WHERE id = #{id} AND lock_version = #{expectedLock} AND status = 'ACTIVE'")
    int pause(@Param("id") Long id, @Param("reason") String reason, @Param("note") String note,
              @Param("at") LocalDateTime at, @Param("expectedLock") int expectedLock);

    @Update("UPDATE growth_plans SET status = 'ACTIVE', pause_reason = NULL, pause_note = NULL, paused_at = NULL, " +
            "lock_version = lock_version + 1 WHERE id = #{id} AND lock_version = #{expectedLock} AND status = 'PAUSED'")
    int resume(@Param("id") Long id, @Param("expectedLock") int expectedLock);

    @Update("UPDATE growth_plans SET status = 'FROZEN', freeze_reason = #{reason}, frozen_at = #{at}, " +
            "lock_version = lock_version + 1 WHERE id = #{id} AND status IN ('ACTIVE', 'PAUSED')")
    int freeze(@Param("id") Long id, @Param("reason") String reason, @Param("at") LocalDateTime at);

    @Update("UPDATE growth_plans SET status = 'COMPLETED', lock_version = lock_version + 1 " +
            "WHERE id = #{id} AND lock_version = #{expectedLock} AND status = 'ACTIVE'")
    int complete(@Param("id") Long id, @Param("expectedLock") int expectedLock);

    /**
     * 自动过期，满足任一条件即转为 EXPIRED：
     * 1. 计划周已结束（week_start + 6 < today）且之后不再有已排期待完成课次（跨周改期仍可执行）；
     * 2. 计划内所有课次日期都已过去，且每个课次均已打卡或已取消（没有可继续执行的课次）。
     */
    @Update("UPDATE growth_plans SET status = 'EXPIRED', lock_version = lock_version + 1 " +
            "WHERE student_id = #{studentId} AND status IN ('ACTIVE', 'PAUSED') " +
            "AND ((" +
            "  DATE_ADD(week_start, INTERVAL 6 DAY) < #{today} " +
            "  AND NOT EXISTS (SELECT 1 FROM plan_sessions s WHERE s.plan_id = growth_plans.id " +
            "      AND s.status = 'SCHEDULED' AND s.session_date >= #{today})" +
            ") OR (" +
            "  NOT EXISTS (SELECT 1 FROM plan_sessions s WHERE s.plan_id = growth_plans.id " +
            "      AND s.session_date >= #{today}) " +
            "  AND NOT EXISTS (SELECT 1 FROM plan_sessions s LEFT JOIN session_logs l ON l.session_id = s.id " +
            "      WHERE s.plan_id = growth_plans.id AND s.status = 'SCHEDULED' AND l.id IS NULL)" +
            "))")
    int expirePastByStudent(@Param("studentId") Long studentId, @Param("today") LocalDate today);

    @Update("UPDATE growth_plans SET status = 'EXPIRED', lock_version = lock_version + 1 " +
            "WHERE id = #{id} AND status IN ('ACTIVE', 'PAUSED')")
    int expire(@Param("id") Long id);
}