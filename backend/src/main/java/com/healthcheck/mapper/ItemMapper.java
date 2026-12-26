package com.healthcheck.mapper;

import com.healthcheck.domain.Item;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ItemMapper {

    @Select("SELECT * FROM items ORDER BY display_order, id")
    List<Item> findAll();

    @Select("SELECT * FROM items WHERE enabled = 1 ORDER BY display_order, id")
    List<Item> findEnabled();

    @Select("SELECT * FROM items WHERE code = #{code}")
    Item findByCode(String code);

    @Select("SELECT * FROM items WHERE id = #{id}")
    Item findById(Long id);

    @Select("SELECT COUNT(*) FROM items")
    long countAll();

    @Insert("INSERT INTO items(code, name, unit, category, description, value_type, decimal_places, direction, " +
            "sex_scope, stage_scope, standard_source, display_order, enabled) " +
            "VALUES(#{code}, #{name}, #{unit}, #{category}, #{description}, #{valueType}, #{decimalPlaces}, #{direction}, " +
            "#{sexScope}, #{stageScope}, #{standardSource}, #{displayOrder}, #{enabled})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Item item);

    @Update("UPDATE items SET name = #{name}, unit = #{unit}, category = #{category}, description = #{description}, " +
            "value_type = #{valueType}, decimal_places = #{decimalPlaces}, direction = #{direction}, " +
            "sex_scope = #{sexScope}, stage_scope = #{stageScope}, standard_source = #{standardSource}, " +
            "display_order = #{displayOrder}, enabled = #{enabled} WHERE id = #{id}")
    int update(Item item);

    @Select("SELECT COUNT(*) FROM rules WHERE item_code = #{itemCode}")
    int countRulesByItemCode(String itemCode);

    @Select("SELECT COUNT(*) FROM results WHERE item_code = #{itemCode}")
    int countResultsByItemCode(String itemCode);
}
