package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.MealOffer;
import org.apache.ibatis.annotations.*;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface MealOfferMapper {

    String JOIN_COLUMNS = "SELECT o.*, d.code AS dish_code, d.name AS dish_name, d.food_group, d.group_mapping, d.ingredients, " +
            "d.allergens, d.allergen_info_complete, d.cross_contact, d.serving_size_g, d.energy_kcal, d.protein_g, d.fat_g, " +
            "d.carb_g, d.sodium_mg, d.enabled AS dish_enabled " +
            "FROM meal_offers o JOIN dishes d ON d.id = o.dish_id ";

    @Select(JOIN_COLUMNS + "WHERE o.id = #{id}")
    MealOffer findById(Long id);

    @Select("SELECT * FROM meal_offers WHERE id = #{id} FOR UPDATE")
    MealOffer findRawByIdForUpdate(Long id);

    @Select(JOIN_COLUMNS + "WHERE o.offer_date = #{date} AND o.meal_type = #{mealType} ORDER BY o.id")
    List<MealOffer> findOffers(@Param("date") LocalDate date, @Param("mealType") String mealType);

    @Select("<script>SELECT * FROM meal_offers WHERE id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach></script>")
    List<MealOffer> findRawByIds(@Param("ids") List<Long> ids);

    /** 联表读取菜品名称/配料/编码（营养估算等只读场景，不校验日期与餐次）。 */
    @Select("<script>" + JOIN_COLUMNS + "WHERE o.id IN " +
            "<foreach collection='ids' item='id' open='(' separator=',' close=')'>#{id}</foreach> ORDER BY o.id</script>")
    List<MealOffer> findJoinedByIds(@Param("ids") List<Long> ids);

    @Select("SELECT * FROM meal_offers WHERE dish_id = #{dishId} AND offer_date = #{date} AND meal_type = #{mealType} AND stall = #{stall}")
    MealOffer findSlot(@Param("dishId") Long dishId, @Param("date") LocalDate date,
                       @Param("mealType") String mealType, @Param("stall") String stall);

    @Insert("INSERT INTO meal_offers(dish_id, offer_date, meal_type, stall, price_cents, status, verified_at, verified_by, lock_version) " +
            "VALUES(#{dishId}, #{offerDate}, #{mealType}, #{stall}, #{priceCents}, #{status}, #{verifiedAt}, #{verifiedBy}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(MealOffer offer);

    @Update("UPDATE meal_offers SET price_cents = #{priceCents}, status = #{status}, verified_at = #{verifiedAt}, " +
            "verified_by = #{verifiedBy}, lock_version = lock_version + 1 " +
            "WHERE id = #{id} AND lock_version = #{expectedLock}")
    int update(@Param("id") Long id, @Param("priceCents") Integer priceCents, @Param("status") String status,
               @Param("verifiedAt") LocalDateTime verifiedAt, @Param("verifiedBy") Long verifiedBy,
               @Param("expectedLock") int expectedLock);
}