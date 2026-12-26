package com.healthcheck.mapper;

import com.healthcheck.domain.Exemption;
import com.healthcheck.dto.ExemptionView;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

@Mapper
public interface ExemptionMapper {

    Exemption findById(Long id);

    Exemption findByBatchAndStudent(@Param("batchId") Long batchId, @Param("studentId") Long studentId);

    List<ExemptionView> findViewsByBatch(@Param("batchId") Long batchId, @Param("status") String status);

    List<ExemptionView> findViewsByStudent(Long studentId);

    List<ExemptionView> findAllViews(@Param("status") String status);

    ExemptionView findViewByBatchAndStudent(@Param("batchId") Long batchId, @Param("studentId") Long studentId);

    int insert(Exemption exemption);

    int reapply(@Param("id") Long id, @Param("reason") String reason, @Param("appliedBy") Long appliedBy);

    int updateReview(@Param("id") Long id, @Param("status") String status,
                     @Param("reviewedBy") Long reviewedBy, @Param("comment") String comment);

    long countByBatchAndStatus(@Param("batchId") Long batchId, @Param("status") String status);
}
