package com.healthcheck.mapper;

import com.healthcheck.domain.TestRecord;
import com.healthcheck.dto.MyTestSummary;
import com.healthcheck.dto.TestListRow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface TestMapper {

    TestRecord findById(Long id);

    TestRecord findByIdForUpdate(Long id);

    List<TestRecord> findByBatchAndStudentForUpdate(@Param("batchId") Long batchId, @Param("studentId") Long studentId);

    List<TestRecord> findByBatchAndStudent(@Param("batchId") Long batchId, @Param("studentId") Long studentId);

    TestRecord findCurrentPublished(@Param("batchId") Long batchId, @Param("studentId") Long studentId);

    List<TestRecord> findCurrentPublishedByBatch(Long batchId);

    TestRecord findPreviousCurrentForChange(@Param("batchId") Long batchId, @Param("studentId") Long studentId,
                                            @Param("excludeTestId") Long excludeTestId, @Param("ruleSetId") Long ruleSetId);

    int findMaxRevision(@Param("batchId") Long batchId, @Param("studentId") Long studentId);

    List<TestListRow> findLatestByBatch(@Param("batchId") Long batchId, @Param("status") String status,
                                        @Param("keyword") String keyword);

    List<MyTestSummary> findCurrentPublishedByStudent(Long studentId);

    int insert(TestRecord test);

    int resetToDraft(Long id);

    int updateScore(@Param("id") Long id, @Param("total") BigDecimal total,
                    @Param("bonusPoints") BigDecimal bonusPoints, @Param("grade") String grade);

    int updateReviewed(@Param("id") Long id, @Param("reviewerId") Long reviewerId, @Param("comment") String comment);

    int archive(@Param("id") Long id);

    int publish(@Param("id") Long id, @Param("publisherId") Long publisherId);

    int deleteDraft(Long id);

    long countByStatus(String status);

    long countAll();
}
