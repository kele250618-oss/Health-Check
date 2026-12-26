package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.FoodLibraryItem;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

@Mapper
public interface FoodLibraryMapper {

    @Select("<script>" +
            "SELECT * FROM food_library " +
            "<where>" +
            "<if test='keyword != null and keyword != \"\"'> AND (name LIKE CONCAT('%', #{keyword}, '%') OR aliases LIKE CONCAT('%', #{keyword}, '%'))</if>" +
            "<if test='category != null and category != \"\"'> AND category = #{category}</if>" +
            "<if test='enabled != null'> AND enabled = #{enabled}</if>" +
            "</where>" +
            " ORDER BY enabled DESC, id ASC" +
            "</script>")
    List<FoodLibraryItem> search(@Param("keyword") String keyword, @Param("category") String category,
                                 @Param("enabled") Boolean enabled);

    @Select("SELECT * FROM food_library WHERE enabled = 1 ORDER BY id ASC")
    List<FoodLibraryItem> listEnabled();

    @Select("SELECT * FROM food_library WHERE id = #{id}")
    FoodLibraryItem findById(Long id);

    @Select("SELECT * FROM food_library WHERE name = #{name}")
    FoodLibraryItem findByName(String name);

    @Insert("INSERT INTO food_library(name, aliases, category, energy_kcal_100g, protein_g_100g, fat_g_100g, carb_g_100g, " +
            "sodium_mg_100g, default_serving_g, serving_label, servings_json, allergens, allergen_info_complete, " +
            "source, model_name, enabled, lock_version, created_at, updated_at) " +
            "VALUES(#{name}, #{aliases}, #{category}, #{energyKcal100g}, #{proteinG100g}, #{fatG100g}, #{carbG100g}, " +
            "#{sodiumMg100g}, #{defaultServingG}, #{servingLabel}, #{servingsJson}, #{allergens}, #{allergenInfoComplete}, " +
            "#{source}, #{modelName}, #{enabled}, 0, #{createdAt}, #{updatedAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(FoodLibraryItem item);

    @Update("UPDATE food_library SET name = #{item.name}, aliases = #{item.aliases}, category = #{item.category}, " +
            "energy_kcal_100g = #{item.energyKcal100g}, protein_g_100g = #{item.proteinG100g}, fat_g_100g = #{item.fatG100g}, " +
            "carb_g_100g = #{item.carbG100g}, sodium_mg_100g = #{item.sodiumMg100g}, default_serving_g = #{item.defaultServingG}, " +
            "serving_label = #{item.servingLabel}, servings_json = #{item.servingsJson}, allergens = #{item.allergens}, " +
            "allergen_info_complete = #{item.allergenInfoComplete}, enabled = #{item.enabled}, " +
            "lock_version = lock_version + 1, updated_at = #{item.updatedAt} " +
            "WHERE id = #{item.id} AND lock_version = #{expectedLock}")
    int update(@Param("item") FoodLibraryItem item, @Param("expectedLock") int expectedLock);
}