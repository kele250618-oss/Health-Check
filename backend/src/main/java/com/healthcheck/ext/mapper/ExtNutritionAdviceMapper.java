package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtNutritionAdvice;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ExtNutritionAdviceMapper {

    @Insert("INSERT INTO ext_nutrition_advice(test_record_id, analysis_output_id, calc_algo_version, calc_target_range, " +
            "food_combos_json, disclaimer_version, disclaimer_text) VALUES(#{testRecordId}, #{analysisOutputId}, #{calcAlgoVersion}, " +
            "#{calcTargetRange}, #{foodCombosJson}, #{disclaimerVersion}, #{disclaimerText})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExtNutritionAdvice advice);

    @Select("SELECT * FROM ext_nutrition_advice WHERE id = #{id}")
    ExtNutritionAdvice findById(Long id);

    @Select("SELECT * FROM ext_nutrition_advice WHERE test_record_id = #{testId} ORDER BY id DESC LIMIT 20")
    List<ExtNutritionAdvice> findByTest(Long testId);

    @Select("SELECT * FROM ext_nutrition_advice WHERE test_record_id = #{testId} ORDER BY id DESC LIMIT 1")
    ExtNutritionAdvice findLatest(Long testId);
}