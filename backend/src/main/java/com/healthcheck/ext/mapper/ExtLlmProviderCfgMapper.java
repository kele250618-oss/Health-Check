package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtLlmProviderCfg;
import org.apache.ibatis.annotations.*;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface ExtLlmProviderCfgMapper {

    @Select("SELECT * FROM ext_llm_provider_cfg ORDER BY priority, id")
    List<ExtLlmProviderCfg> findAll();

    @Select("SELECT * FROM ext_llm_provider_cfg WHERE id = #{id}")
    ExtLlmProviderCfg findById(Long id);

    @Select("SELECT * FROM ext_llm_provider_cfg WHERE provider_code = #{providerCode} AND model_name = #{modelName}")
    ExtLlmProviderCfg findByProviderAndModel(@Param("providerCode") String providerCode, @Param("modelName") String modelName);

    @Select("SELECT * FROM ext_llm_provider_cfg WHERE is_enabled = 1 ORDER BY priority, id")
    List<ExtLlmProviderCfg> findEnabled();

    @Select("SELECT * FROM ext_llm_provider_cfg WHERE is_default = 1 AND is_enabled = 1 LIMIT 1")
    ExtLlmProviderCfg findDefault();

    @Insert("INSERT INTO ext_llm_provider_cfg(provider_code, provider_name, base_url, model_name, api_key_cipher, priority, " +
            "timeout_ms, max_retries, cb_error_threshold, cb_window_seconds, cb_cooldown_seconds, is_default, is_enabled, " +
            "health_status, last_check_time, last_check_message, created_by, updated_by) VALUES(#{providerCode}, #{providerName}, " +
            "#{baseUrl}, #{modelName}, #{apiKeyCipher}, #{priority}, #{timeoutMs}, #{maxRetries}, #{cbErrorThreshold}, " +
            "#{cbWindowSeconds}, #{cbCooldownSeconds}, #{isDefault}, #{isEnabled}, #{healthStatus}, #{lastCheckTime}, " +
            "#{lastCheckMessage}, #{createdBy}, #{updatedBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExtLlmProviderCfg cfg);

    @Update("UPDATE ext_llm_provider_cfg SET provider_name = #{providerName}, base_url = #{baseUrl}, model_name = #{modelName}, " +
            "api_key_cipher = #{apiKeyCipher}, priority = #{priority}, timeout_ms = #{timeoutMs}, max_retries = #{maxRetries}, " +
            "cb_error_threshold = #{cbErrorThreshold}, cb_window_seconds = #{cbWindowSeconds}, cb_cooldown_seconds = #{cbCooldownSeconds}, " +
            "is_enabled = #{isEnabled}, health_status = #{healthStatus}, last_check_time = #{lastCheckTime}, " +
            "last_check_message = #{lastCheckMessage}, updated_by = #{updatedBy} WHERE id = #{id}")
    int update(ExtLlmProviderCfg cfg);

    @Update("UPDATE ext_llm_provider_cfg SET is_default = 0 WHERE is_default = 1 AND id <> #{keepId}")
    int clearDefaultExcept(@Param("keepId") Long keepId);

    @Update("UPDATE ext_llm_provider_cfg SET is_default = #{isDefault}, updated_by = #{updatedBy} WHERE id = #{id}")
    int setDefault(@Param("id") Long id, @Param("isDefault") int isDefault, @Param("updatedBy") Long updatedBy);

    @Update("UPDATE ext_llm_provider_cfg SET health_status = #{status}, last_check_time = #{checkedAt}, " +
            "last_check_message = #{message}, is_default = CASE WHEN #{clearDefault} = 1 THEN 0 ELSE is_default END WHERE id = #{id}")
    int updateHealth(@Param("id") Long id, @Param("status") String status, @Param("message") String message,
                     @Param("checkedAt") LocalDateTime checkedAt, @Param("clearDefault") int clearDefault);
}