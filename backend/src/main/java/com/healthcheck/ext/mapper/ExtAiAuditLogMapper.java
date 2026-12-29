package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtAiAuditLog;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ExtAiAuditLogMapper {

    @Insert("INSERT INTO ext_ai_audit_log(analysis_output_id, event_type, provider_code, actual_model_version, prompt_version, " +
            "desensitized_input, conflict_detail, reviewer_id, reviewer_name, review_action, review_comment) VALUES(" +
            "#{analysisOutputId}, #{eventType}, #{providerCode}, #{actualModelVersion}, #{promptVersion}, #{desensitizedInput}, " +
            "#{conflictDetail}, #{reviewerId}, #{reviewerName}, #{reviewAction}, #{reviewComment})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExtAiAuditLog log);

    @Select("SELECT * FROM ext_ai_audit_log ORDER BY id DESC LIMIT #{limit}")
    List<ExtAiAuditLog> findRecent(int limit);

    @Select("SELECT * FROM ext_ai_audit_log WHERE analysis_output_id = #{outputId} ORDER BY id")
    List<ExtAiAuditLog> findByOutput(Long outputId);

    /**
     * 按处方 ID 聚合审批时间轴。历史复核日志的 conflict_detail 已含 prescriptionId，
     * 新增的提交/转诊日志同样写入该字段；JSON 为空或非对象时自然不命中。
     */
    @Select("SELECT * FROM ext_ai_audit_log WHERE JSON_UNQUOTE(JSON_EXTRACT(conflict_detail, '$.prescriptionId')) " +
            "= CAST(#{prescriptionId} AS CHAR) ORDER BY id")
    List<ExtAiAuditLog> findByPrescriptionId(@Param("prescriptionId") Long prescriptionId);
}