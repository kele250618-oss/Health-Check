package com.healthcheck.mapper;

import com.healthcheck.domain.RuleSet;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface RuleSetMapper {

    @Select("SELECT * FROM rule_sets WHERE id = #{id}")
    RuleSet findById(Long id);

    @Select("SELECT * FROM rule_sets ORDER BY id DESC")
    List<RuleSet> findAll();

    @Select("SELECT * FROM rule_sets WHERE status = 'ENABLED' ORDER BY is_demo DESC, id DESC")
    List<RuleSet> findEnabled();

    @Select("SELECT COALESCE(MAX(version), 0) FROM rule_sets WHERE code = #{code}")
    int findMaxVersion(String code);

    @Select("SELECT COUNT(*) FROM rule_sets")
    long countAll();

    @Select("SELECT COUNT(*) FROM rule_sets WHERE status = 'ENABLED'")
    long countEnabled();

    @Insert("INSERT INTO rule_sets(code, name, version, source, scope, rounding_mode, status, is_demo, formal_config, notes, created_by) " +
            "VALUES(#{code}, #{name}, #{version}, #{source}, #{scope}, #{roundingMode}, #{status}, #{isDemo}, #{formalConfig}, #{notes}, #{createdBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(RuleSet ruleSet);

    @Update("UPDATE rule_sets SET code = #{code}, name = #{name}, source = #{source}, scope = #{scope}, " +
            "rounding_mode = #{roundingMode}, is_demo = #{isDemo}, formal_config = #{formalConfig}, notes = #{notes} " +
            "WHERE id = #{id} AND status = 'DRAFT'")
    int updateDraft(RuleSet ruleSet);

    @Update("UPDATE rule_sets SET status = 'ENABLED', published_by = #{publishedBy}, published_at = NOW(3) " +
            "WHERE id = #{id} AND status = 'DRAFT'")
    int markEnabled(@Param("id") Long id, @Param("publishedBy") Long publishedBy);

    @Select("SELECT COUNT(*) FROM batches WHERE rule_set_id = #{ruleSetId}")
    int countBatchesByRuleSet(Long ruleSetId);
}
