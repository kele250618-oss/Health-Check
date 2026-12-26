package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.Dish;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface DishMapper {

    @Select("SELECT * FROM dishes WHERE id = #{id}")
    Dish findById(Long id);

    @Select("SELECT * FROM dishes WHERE id = #{id} FOR UPDATE")
    Dish findByIdForUpdate(Long id);

    @Select("SELECT * FROM dishes WHERE code = #{code}")
    Dish findByCode(String code);

    @Select("SELECT * FROM dishes ORDER BY id")
    List<Dish> listAll();

    @Insert("INSERT INTO dishes(code, name, stall, food_group, group_mapping, ingredients, allergens, allergen_info_complete, " +
            "cross_contact, serving_size_g, energy_kcal, protein_g, fat_g, carb_g, sodium_mg, enabled, lock_version) " +
            "VALUES(#{code}, #{name}, #{stall}, #{foodGroup}, #{groupMapping}, #{ingredients}, " +
            "#{allergens}, #{allergenInfoComplete}, #{crossContact}, #{servingSizeG}, #{energyKcal}, #{proteinG}, #{fatG}, " +
            "#{carbG}, #{sodiumMg}, #{enabled}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Dish dish);

    @Update("UPDATE dishes SET name = #{dish.name}, stall = #{dish.stall}, food_group = #{dish.foodGroup}, group_mapping = #{dish.groupMapping}, " +
            "ingredients = #{dish.ingredients}, allergens = #{dish.allergens}, allergen_info_complete = #{dish.allergenInfoComplete}, " +
            "cross_contact = #{dish.crossContact}, serving_size_g = #{dish.servingSizeG}, energy_kcal = #{dish.energyKcal}, " +
            "protein_g = #{dish.proteinG}, fat_g = #{dish.fatG}, carb_g = #{dish.carbG}, sodium_mg = #{dish.sodiumMg}, " +
            "enabled = #{dish.enabled}, lock_version = lock_version + 1 " +
            "WHERE id = #{dish.id} AND lock_version = #{expectedLock}")
    int update(@Param("dish") Dish dish, @Param("expectedLock") int expectedLock);
}