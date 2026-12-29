package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.SessionLog;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface SessionLogMapper {

    @Select("SELECT * FROM session_logs WHERE session_id = #{sessionId}")
    SessionLog findBySessionId(Long sessionId);

    @Select("SELECT * FROM session_logs WHERE id = #{id}")
    SessionLog findById(Long id);

    @Select("SELECT * FROM session_logs WHERE plan_id = #{planId} ORDER BY id")
    List<SessionLog> findByPlanId(Long planId);

    @Select("SELECT l.* FROM session_logs l JOIN plan_sessions s ON s.id = l.session_id " +
            "WHERE l.student_id = #{studentId} AND s.session_date BETWEEN #{from} AND #{to} ORDER BY s.session_date, s.start_time")
    List<SessionLog> findByStudentBetween(@Param("studentId") Long studentId,
                                          @Param("from") java.time.LocalDate from,
                                          @Param("to") java.time.LocalDate to);

    /** APP-01 一期：本人全部打卡记录，按课次日期倒序（打卡记录页只读展示）。 */
    @Select("SELECT l.* FROM session_logs l JOIN plan_sessions s ON s.id = l.session_id " +
            "WHERE l.student_id = #{studentId} ORDER BY s.session_date DESC, s.start_time DESC, l.id DESC")
    List<SessionLog> findByStudent(Long studentId);

    @Insert("INSERT INTO session_logs(session_id, plan_id, student_id, outcome, actual_minutes, rpe, discomfort, reason_code, version) " +
            "VALUES(#{sessionId}, #{planId}, #{studentId}, #{outcome}, #{actualMinutes}, #{rpe}, #{discomfort}, #{reasonCode}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(SessionLog log);

    @Update("UPDATE session_logs SET outcome = #{log.outcome}, actual_minutes = #{log.actualMinutes}, rpe = #{log.rpe}, " +
            "discomfort = #{log.discomfort}, reason_code = #{log.reasonCode}, version = version + 1 " +
            "WHERE id = #{log.id} AND version = #{expectedVersion}")
    int update(@Param("log") SessionLog log, @Param("expectedVersion") int expectedVersion);
}