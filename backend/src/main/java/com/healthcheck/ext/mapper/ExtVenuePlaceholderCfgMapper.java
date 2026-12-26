package com.healthcheck.ext.mapper;

import com.healthcheck.ext.domain.ExtVenuePlaceholderCfg;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ExtVenuePlaceholderCfgMapper {

    @Select("SELECT * FROM ext_venue_placeholder_cfg ORDER BY id")
    List<ExtVenuePlaceholderCfg> findAll();

    @Select("SELECT * FROM ext_venue_placeholder_cfg WHERE is_enabled = 1 ORDER BY id")
    List<ExtVenuePlaceholderCfg> findEnabled();

    @Select("SELECT * FROM ext_venue_placeholder_cfg WHERE poi_type_code = #{code} AND is_enabled = 1 LIMIT 1")
    ExtVenuePlaceholderCfg findEnabledByType(String code);

    @Update("UPDATE ext_venue_placeholder_cfg SET poi_type_name = #{poiTypeName}, local_image_path = #{localImagePath}, " +
            "label_text = #{labelText}, is_enabled = #{isEnabled} WHERE poi_type_code = #{poiTypeCode}")
    int updateByType(ExtVenuePlaceholderCfg cfg);
}