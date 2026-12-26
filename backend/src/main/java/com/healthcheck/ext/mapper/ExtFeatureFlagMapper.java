package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtFeatureFlag;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ExtFeatureFlagMapper {

    @Select("SELECT * FROM ext_feature_flag WHERE flag_key = #{flagKey} AND scope_type = #{scopeType} AND scope_key = #{scopeKey} LIMIT 1")
    ExtFeatureFlag findOne(@Param("flagKey") String flagKey, @Param("scopeType") String scopeType,
                           @Param("scopeKey") String scopeKey);

    @Select("SELECT * FROM ext_feature_flag ORDER BY flag_key, scope_type, scope_key, id LIMIT 200")
    List<ExtFeatureFlag> findAll();

    @Select("SELECT * FROM ext_feature_flag WHERE flag_key = #{flagKey} ORDER BY id LIMIT 100")
    List<ExtFeatureFlag> findByFlagKey(String flagKey);

    @Insert("INSERT INTO ext_feature_flag(flag_key, scope_type, scope_key, enabled, description, updated_by, lock_version) " +
            "VALUES(#{flagKey}, #{scopeType}, #{scopeKey}, #{enabled}, #{description}, #{updatedBy}, 0) " +
            "ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), description = VALUES(description), " +
            "updated_by = VALUES(updated_by), lock_version = lock_version + 1")
    int upsert(ExtFeatureFlag flag);
}