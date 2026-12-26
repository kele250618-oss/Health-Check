package com.healthcheck.mapper;

import com.healthcheck.dto.AnalyticsBatchRef;
import com.healthcheck.dto.AnalyticsCount;
import com.healthcheck.dto.AnalyticsGradeCount;
import com.healthcheck.dto.AnalyticsGroupStat;
import com.healthcheck.dto.AnalyticsItemStat;
import com.healthcheck.dto.AnalyticsRuleSetCoverage;
import com.healthcheck.dto.AnalyticsScoreBucket;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.math.BigDecimal;
import java.util.List;

/**
 * 统计聚合查询。全部只读取当前已发布版本，分母在 SQL 中显式排除已批准免测学生。
 */
@Mapper
public interface AnalyticsMapper {

    List<AnalyticsGroupStat> findGroupStats(@Param("batchIds") List<Long> batchIds,
                                            @Param("dimension") String dimension,
                                            @Param("passMin") BigDecimal passMin,
                                            @Param("goodMin") BigDecimal goodMin,
                                            @Param("excellentMin") BigDecimal excellentMin);

    List<AnalyticsGradeCount> findGradeCounts(@Param("batchIds") List<Long> batchIds);

    List<AnalyticsScoreBucket> findScoreBuckets(@Param("batchIds") List<Long> batchIds);

    List<AnalyticsItemStat> findItemStats(@Param("batchIds") List<Long> batchIds);

    List<AnalyticsBatchRef> findLatestBatches(@Param("ruleSetId") Long ruleSetId,
                                              @Param("term") String term,
                                              @Param("classId") Long classId);

    List<AnalyticsRuleSetCoverage> findRuleSetCoverage();

    List<AnalyticsCount> findReportStatusCounts();

    List<AnalyticsCount> findAiEventCounts();
}
