package com.healthcheck.mapper;

import com.healthcheck.domain.ScoreAppeal;
import com.healthcheck.dto.ScoreAppealStaffView;
import com.healthcheck.dto.ScoreAppealView;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

@Mapper
public interface ScoreAppealMapper {

    ScoreAppeal findById(Long id);

    ScoreAppeal findByIdForUpdate(Long id);

    ScoreAppeal findByTestAndStudent(@Param("testId") Long testId, @Param("studentId") Long studentId);

    List<ScoreAppeal> findOpenByTestId(@Param("testId") Long testId);

    ScoreAppealView findViewById(Long id);

    List<ScoreAppealView> findViewsByStudent(@Param("studentId") Long studentId);

    List<ScoreAppealStaffView> findStaffViews(@Param("batchId") Long batchId,
                                              @Param("status") String status,
                                              @Param("keyword") String keyword);

    int insert(ScoreAppeal appeal);

    int withdraw(@Param("id") Long id, @Param("studentId") Long studentId);

    int reject(@Param("id") Long id, @Param("resolvedBy") Long resolvedBy, @Param("note") String note);

    int accept(@Param("id") Long id, @Param("revisionTestId") Long revisionTestId,
               @Param("resolvedBy") Long resolvedBy, @Param("note") String note);

    int markCorrected(@Param("id") Long id, @Param("revisionTestId") Long revisionTestId,
                      @Param("note") String note);
}
