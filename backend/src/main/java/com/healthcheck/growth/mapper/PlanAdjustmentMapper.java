package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.PlanAdjustment;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface PlanAdjustmentMapper {

    @Select("SELECT * FROM plan_adjustments WHERE id = #{id}")
    PlanAdjustment findById(Long id);

    @Select("SELECT * FROM plan_adjustments WHERE id = #{id} FOR UPDATE")
    PlanAdjustment findByIdForUpdate(Long id);

    @Select("SELECT * FROM plan_adjustments WHERE plan_id = #{planId} ORDER BY id DESC")
    List<PlanAdjustment> findByPlanId(Long planId);

    @Select("SELECT * FROM plan_adjustments WHERE plan_id = #{planId} AND status = 'PENDING' ORDER BY id DESC")
    List<PlanAdjustment> findPendingByPlan(Long planId);

    @Select("SELECT a.* FROM plan_adjustments a JOIN members m ON m.user_id = a.student_id AND m.role_in_class = 'STUDENT' " +
            "WHERE m.class_id = #{classId} AND a.status = #{status} ORDER BY a.id")
    List<PlanAdjustment> findByClassAndStatus(@Param("classId") Long classId, @Param("status") String status);

    @Insert("INSERT INTO plan_adjustments(plan_id, student_id, session_id, type, reason_code, trigger_type, status, " +
            "from_template_code, to_template_code, old_snapshot, new_snapshot, note, requested_by, version) VALUES(" +
            "#{planId}, #{studentId}, #{sessionId}, #{type}, #{reasonCode}, #{triggerType}, #{status}, #{fromTemplateCode}, " +
            "#{toTemplateCode}, #{oldSnapshot}, #{newSnapshot}, #{note}, #{requestedBy}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(PlanAdjustment adjustment);

    @Update("UPDATE plan_adjustments SET status = #{status}, reviewed_by = #{reviewedBy}, review_comment = #{comment}, " +
            "reviewed_at = NOW(3), version = version + 1 WHERE id = #{id} AND status = 'PENDING' AND version = #{expectedVersion}")
    int review(@Param("id") Long id, @Param("status") String status, @Param("reviewedBy") Long reviewedBy,
               @Param("comment") String comment, @Param("expectedVersion") int expectedVersion);
}