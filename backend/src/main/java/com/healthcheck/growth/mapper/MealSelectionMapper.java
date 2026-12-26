package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.MealSelection;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;

@Mapper
public interface MealSelectionMapper {

    @Insert("INSERT INTO meal_selections(student_id, offer_date, meal_type, offer_ids) VALUES(#{studentId}, #{offerDate}, #{mealType}, #{offerIds})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(MealSelection selection);

    @Select("SELECT offer_ids FROM meal_selections WHERE student_id = #{studentId} AND offer_date >= #{fromDate}")
    List<String> findRecentOfferIdStrings(@Param("studentId") Long studentId, @Param("fromDate") LocalDate fromDate);
}