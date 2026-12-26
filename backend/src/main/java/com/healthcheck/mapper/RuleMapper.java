package com.healthcheck.mapper;

import com.healthcheck.domain.Rule;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface RuleMapper {

    @Select("SELECT * FROM rules WHERE rule_set_id = #{ruleSetId} ORDER BY group_code, item_code, range_lower, id")
    List<Rule> findByRuleSetId(Long ruleSetId);

    @Select("SELECT * FROM rules WHERE rule_set_id = #{ruleSetId} AND group_code = #{groupCode} ORDER BY item_code, range_lower, id")
    List<Rule> findByGroup(@Param("ruleSetId") Long ruleSetId, @Param("groupCode") String groupCode);

    @Select("SELECT * FROM rules WHERE id = #{id}")
    Rule findById(Long id);

    @Delete("DELETE FROM rules WHERE rule_set_id = #{ruleSetId}")
    int deleteByRuleSetId(Long ruleSetId);

    @Insert("INSERT INTO rules(rule_set_id, group_code, item_code, unit, range_lower, range_upper, points, weight) " +
            "VALUES(#{ruleSetId}, #{groupCode}, #{itemCode}, #{unit}, #{rangeLower}, #{rangeUpper}, #{points}, #{weight})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Rule rule);
}
