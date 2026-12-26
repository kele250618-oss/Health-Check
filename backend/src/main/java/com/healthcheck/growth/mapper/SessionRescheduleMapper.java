package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.SessionReschedule;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface SessionRescheduleMapper {

    @Select("SELECT * FROM session_reschedules WHERE session_id = #{sessionId} ORDER BY id")
    List<SessionReschedule> findBySessionId(Long sessionId);

    @Insert("INSERT INTO session_reschedules(session_id, plan_id, student_id, from_date, from_slot, to_date, to_slot, changed_by) " +
            "VALUES(#{sessionId}, #{planId}, #{studentId}, #{fromDate}, #{fromSlot}, #{toDate}, #{toSlot}, #{changedBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(SessionReschedule reschedule);
}