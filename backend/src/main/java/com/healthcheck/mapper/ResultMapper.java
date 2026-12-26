package com.healthcheck.mapper;

import com.healthcheck.domain.ResultRecord;
import com.healthcheck.dto.ResultView;
import org.apache.ibatis.annotations.*;

import java.math.BigDecimal;
import java.util.List;

@Mapper
public interface ResultMapper {

    @Select("SELECT r.id, r.test_id, r.item_code, i.name AS item_name, r.value, r.unit, r.rule_id, " +
            "r.points, r.contribution, ru.range_lower, ru.range_upper, ru.weight, ru.unit AS rule_unit " +
            "FROM results r JOIN items i ON i.code = r.item_code LEFT JOIN rules ru ON ru.id = r.rule_id " +
            "WHERE r.test_id = #{testId} ORDER BY i.id, r.item_code")
    List<ResultView> findViewsByTestId(Long testId);

    @Select("SELECT r.* FROM results r JOIN items i ON i.code = r.item_code " +
            "WHERE r.test_id = #{testId} ORDER BY i.id, r.item_code")
    List<ResultRecord> findRawByTestId(Long testId);

    @Select("SELECT * FROM results WHERE test_id = #{testId} AND item_code = #{itemCode}")
    ResultRecord findByTestAndItem(@Param("testId") Long testId, @Param("itemCode") String itemCode);

    @Insert("INSERT INTO results(test_id, item_code, value, unit, rule_id, points, contribution) " +
            "VALUES(#{testId}, #{itemCode}, #{value}, #{unit}, #{ruleId}, #{points}, #{contribution})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ResultRecord result);

    @Update("UPDATE results SET value = #{value}, unit = #{unit}, rule_id = NULL, points = NULL, contribution = NULL " +
            "WHERE test_id = #{testId} AND item_code = #{itemCode}")
    int updateRaw(@Param("testId") Long testId, @Param("itemCode") String itemCode,
                  @Param("value") BigDecimal value, @Param("unit") String unit);

    @Delete("DELETE FROM results WHERE test_id = #{testId} AND item_code = #{itemCode}")
    int deleteByTestAndItem(@Param("testId") Long testId, @Param("itemCode") String itemCode);

    @Update("UPDATE results SET rule_id = #{ruleId}, points = #{points}, contribution = #{contribution} WHERE id = #{id}")
    int updateScore(@Param("id") Long id, @Param("ruleId") Long ruleId,
                    @Param("points") BigDecimal points, @Param("contribution") BigDecimal contribution);

    @Update("UPDATE results SET rule_id = NULL, points = NULL, contribution = NULL WHERE test_id = #{testId}")
    int resetScoringByTestId(Long testId);
}
