package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.PlanSession;
import org.apache.ibatis.annotations.*;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

@Mapper
public interface PlanSessionMapper {

    @Select("SELECT * FROM plan_sessions WHERE id = #{id}")
    PlanSession findById(Long id);

    @Select("SELECT * FROM plan_sessions WHERE id = #{id} FOR UPDATE")
    PlanSession findByIdForUpdate(Long id);

    @Select("SELECT * FROM plan_sessions WHERE plan_id = #{planId} ORDER BY session_date, start_time, id")
    List<PlanSession> findByPlanId(Long planId);

    @Select("SELECT s.* FROM plan_sessions s JOIN growth_plans p ON p.id = s.plan_id " +
            "WHERE p.student_id = #{studentId} AND s.session_date BETWEEN #{from} AND #{to} ORDER BY s.session_date, s.start_time, s.id")
    List<PlanSession> findByStudentBetween(@Param("studentId") Long studentId, @Param("from") LocalDate from, @Param("to") LocalDate to);

    @Select("SELECT s.* FROM plan_sessions s JOIN growth_plans p ON p.id = s.plan_id " +
            "WHERE p.student_id = #{studentId} AND s.template_code = #{templateCode}")
    List<PlanSession> findByStudentAndTemplate(@Param("studentId") Long studentId, @Param("templateCode") String templateCode);

    @Select("SELECT s.* FROM plan_sessions s JOIN growth_plans p ON p.id = s.plan_id " +
            "WHERE p.student_id = #{studentId} AND s.session_date = #{date} ORDER BY s.start_time, s.id")
    List<PlanSession> findByStudentAndDate(@Param("studentId") Long studentId, @Param("date") LocalDate date);

    @Insert("INSERT INTO plan_sessions(plan_id, session_date, week_day, slot, start_time, template_id, template_code, " +
            "template_version, template_snapshot, duration_minutes, intensity_low, intensity_high, reason, status) VALUES(" +
            "#{planId}, #{sessionDate}, #{weekDay}, #{slot}, #{startTime}, #{templateId}, #{templateCode}, #{templateVersion}, " +
            "#{templateSnapshot}, #{durationMinutes}, #{intensityLow}, #{intensityHigh}, #{reason}, #{status})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(PlanSession session);

    @Update("UPDATE plan_sessions SET template_id = #{templateId}, template_code = #{templateCode}, template_version = #{templateVersion}, " +
            "template_snapshot = #{templateSnapshot}, duration_minutes = #{durationMinutes}, intensity_low = #{intensityLow}, " +
            "intensity_high = #{intensityHigh}, reason = #{reason}, version = version + 1 " +
            "WHERE id = #{id} AND version = #{expectedVersion}")
    int updateTemplate(@Param("id") Long id, @Param("templateId") Long templateId, @Param("templateCode") String templateCode,
                       @Param("templateVersion") Integer templateVersion, @Param("templateSnapshot") String templateSnapshot,
                       @Param("durationMinutes") Integer durationMinutes, @Param("intensityLow") Integer intensityLow,
                       @Param("intensityHigh") Integer intensityHigh, @Param("reason") String reason,
                       @Param("expectedVersion") int expectedVersion);

    @Update("UPDATE plan_sessions SET session_date = #{date}, week_day = #{weekDay}, slot = #{slot}, start_time = #{startTime}, " +
            "version = version + 1 WHERE id = #{id} AND version = #{expectedVersion}")
    int updateSchedule(@Param("id") Long id, @Param("date") LocalDate date, @Param("weekDay") Integer weekDay,
                       @Param("slot") String slot, @Param("startTime") LocalTime startTime,
                       @Param("expectedVersion") int expectedVersion);

    @Update("UPDATE plan_sessions SET status = #{status}, version = version + 1 WHERE id = #{id} AND version = #{expectedVersion}")
    int updateStatus(@Param("id") Long id, @Param("status") String status, @Param("expectedVersion") int expectedVersion);

    @Select("SELECT DISTINCT p.id FROM plan_sessions s JOIN growth_plans p ON p.id = s.plan_id " +
            "WHERE s.template_code = #{templateCode} AND s.status = 'SCHEDULED' AND p.status IN ('ACTIVE', 'PAUSED')")
    List<Long> findAffectedPlanIdsByTemplateCode(@Param("templateCode") String templateCode);
}