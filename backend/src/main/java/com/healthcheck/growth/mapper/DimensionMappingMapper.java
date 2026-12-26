package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.DimensionMapping;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface DimensionMappingMapper {

    @Select("SELECT * FROM dimension_mappings WHERE enabled = 1 AND applicable_group IN ('*', #{groupCode}) " +
            "ORDER BY dimension_code, item_code")
    List<DimensionMapping> findEnabledForGroup(@Param("groupCode") String groupCode);
}