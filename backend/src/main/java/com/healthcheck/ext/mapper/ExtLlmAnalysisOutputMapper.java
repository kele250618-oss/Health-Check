package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtLlmAnalysisOutput;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ExtLlmAnalysisOutputMapper {

    @Insert("INSERT INTO ext_llm_analysis_output(test_record_id, biz_type, provider_code, actual_model_version, prompt_version, " +
            "is_fallback_switch, desensitized_input, output_json, status, disclaimer_text) VALUES(#{testRecordId}, #{bizType}, " +
            "#{providerCode}, #{actualModelVersion}, #{promptVersion}, #{isFallbackSwitch}, #{desensitizedInput}, #{outputJson}, " +
            "#{status}, #{disclaimerText})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExtLlmAnalysisOutput output);

    @Select("SELECT * FROM ext_llm_analysis_output WHERE id = #{id}")
    ExtLlmAnalysisOutput findById(Long id);

    @Select("SELECT * FROM ext_llm_analysis_output WHERE test_record_id = #{testId} AND biz_type = #{bizType} ORDER BY id DESC LIMIT 1")
    ExtLlmAnalysisOutput findLatest(@Param("testId") Long testId, @Param("bizType") String bizType);

    @Select("SELECT * FROM ext_llm_analysis_output WHERE test_record_id = #{testId} AND biz_type = #{bizType} ORDER BY id DESC LIMIT 20")
    List<ExtLlmAnalysisOutput> findRecent(@Param("testId") Long testId, @Param("bizType") String bizType);

    @Select("SELECT * FROM ext_llm_analysis_output WHERE test_record_id = #{testId} ORDER BY id DESC LIMIT 20")
    List<ExtLlmAnalysisOutput> findRecentByTest(Long testId);
}