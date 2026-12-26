package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtLlmSwitchLog;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ExtLlmSwitchLogMapper {

    @Insert("INSERT INTO ext_llm_switch_log(switch_type, scope_type, scope_value, from_provider, from_model, to_provider, " +
            "to_model, trigger_reason, operator_id, operator_name) VALUES(#{switchType}, #{scopeType}, #{scopeValue}, " +
            "#{fromProvider}, #{fromModel}, #{toProvider}, #{toModel}, #{triggerReason}, #{operatorId}, #{operatorName})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ExtLlmSwitchLog log);

    @Select("SELECT * FROM ext_llm_switch_log ORDER BY id DESC LIMIT #{limit}")
    List<ExtLlmSwitchLog> findRecent(int limit);

    @Select("SELECT * FROM ext_llm_switch_log WHERE scope_type = #{scopeType} AND scope_value <=> #{scopeValue} ORDER BY id DESC LIMIT 1")
    ExtLlmSwitchLog findLatestByScope(@Param("scopeType") String scopeType, @Param("scopeValue") String scopeValue);

    @Select("SELECT * FROM ext_llm_switch_log ORDER BY id DESC LIMIT #{limit}")
    List<ExtLlmSwitchLog> findLatestForRebuild(int limit);
}