package com.healthcheck.mapper;

import com.healthcheck.dto.ExportResultRow;
import com.healthcheck.dto.ExportTestRow;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/** 国标上报样例导出查询（EXAM-05）：只读，仅取已发布当前版成绩。 */
@Mapper
public interface NationalExportMapper {

    @Select("""
            SELECT t.id AS testId, t.student_id AS studentId, t.group_code AS groupCode,
                   t.revision, t.attempt_type AS attemptType, t.total, t.grade,
                   u.login, u.display_name AS studentName, u.sex, u.grade AS studentGrade
            FROM tests t JOIN users u ON u.id = t.student_id
            WHERE t.batch_id = #{batchId} AND t.status = 'PUBLISHED' AND t.is_current = 1
            ORDER BY u.login, t.id
            """)
    List<ExportTestRow> findPublishedByBatch(@Param("batchId") Long batchId);

    @Select("""
            SELECT r.test_id AS testId, r.item_code AS itemCode, r.value, r.unit
            FROM results r JOIN tests t ON t.id = r.test_id
            WHERE t.batch_id = #{batchId} AND t.status = 'PUBLISHED' AND t.is_current = 1
            """)
    List<ExportResultRow> findResultsByBatch(@Param("batchId") Long batchId);

    @Select("SELECT COUNT(*) FROM tests WHERE batch_id = #{batchId} AND NOT (status = 'PUBLISHED' AND is_current = 1)")
    long countNotCurrentPublished(@Param("batchId") Long batchId);

    @Select("SELECT COUNT(*) FROM exemptions WHERE batch_id = #{batchId} AND status = 'APPROVED'")
    long countApprovedExemptions(@Param("batchId") Long batchId);
}
