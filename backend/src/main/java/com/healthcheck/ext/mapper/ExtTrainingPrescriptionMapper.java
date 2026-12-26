package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtTrainingPrescription;
import org.apache.ibatis.annotations.*;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface ExtTrainingPrescriptionMapper {

    @Insert("INSERT INTO ext_training_prescription(test_record_id, analysis_output_id, weakness_tags, screening_level, " +
            "fitt_vp_draft, referral_advice, state, reviewer_id, reviewer_name, review_comment, reviewed_at, lock_version) " +
            "VALUES(#{testRecordId}, #{analysisOutputId}, #{weaknessTags}, #{screeningLevel}, #{fittVpDraft}, #{referralAdvice}, " +
            "#{state}, #{reviewerId}, #{reviewerName}, #{reviewComment}, #{reviewedAt}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExtTrainingPrescription prescription);

    @Select("SELECT * FROM ext_training_prescription WHERE id = #{id}")
    ExtTrainingPrescription findById(Long id);

    @Select("SELECT * FROM ext_training_prescription WHERE id = #{id} FOR UPDATE")
    ExtTrainingPrescription findByIdForUpdate(Long id);

    @Select("SELECT p.* FROM ext_training_prescription p JOIN tests t ON t.id = p.test_record_id " +
            "WHERE t.student_id = #{studentId} ORDER BY p.id DESC LIMIT 50")
    List<ExtTrainingPrescription> findByStudent(Long studentId);

    @Select("SELECT * FROM ext_training_prescription WHERE state = #{state} ORDER BY id DESC LIMIT 200")
    List<ExtTrainingPrescription> findByState(String state);

    @Select("SELECT * FROM ext_training_prescription ORDER BY id DESC LIMIT 200")
    List<ExtTrainingPrescription> findRecentAll();

    @Select("SELECT * FROM ext_training_prescription WHERE test_record_id = #{testId} ORDER BY id DESC LIMIT 20")
    List<ExtTrainingPrescription> findByTest(Long testId);

    @Update("UPDATE ext_training_prescription SET state = #{state}, reviewer_id = #{reviewerId}, reviewer_name = #{reviewerName}, " +
            "review_comment = #{reviewComment}, reviewed_at = #{reviewedAt}, fitt_vp_draft = COALESCE(#{draft}, fitt_vp_draft), " +
            "lock_version = lock_version + 1 WHERE id = #{id} AND lock_version = #{expectedLock} AND state = #{expectedState}")
    int transition(@Param("id") Long id, @Param("expectedLock") int expectedLock, @Param("expectedState") String expectedState,
                   @Param("state") String state, @Param("reviewerId") Long reviewerId, @Param("reviewerName") String reviewerName,
                   @Param("reviewComment") String reviewComment, @Param("reviewedAt") LocalDateTime reviewedAt,
                   @Param("draft") String draft);

    @Update("UPDATE ext_training_prescription SET state = 'PENDING_REVIEW', lock_version = lock_version + 1 " +
            "WHERE id = #{id} AND lock_version = #{expectedLock} AND state = 'DRAFT'")
    int submit(@Param("id") Long id, @Param("expectedLock") int expectedLock);

    @Update("UPDATE ext_training_prescription p JOIN tests t ON t.id = p.test_record_id " +
            "SET p.state = 'REFERRAL_ONLY', p.fitt_vp_draft = NULL, p.referral_advice = #{advice}, " +
            "p.lock_version = p.lock_version + 1 " +
            "WHERE t.student_id = #{studentId} AND p.state IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED')")
    int revokeActiveByStudent(@Param("studentId") Long studentId, @Param("advice") String advice);
}