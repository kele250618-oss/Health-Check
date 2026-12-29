package com.healthcheck.ext.mapper;

import com.healthcheck.growth.domain.MealSelection;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.time.LocalDate;
import java.util.List;

/**
 * 桌面 AI 小助手只读聚合查询：仅按当前登录学生读取近 3 天饮食记录。
 */
@Mapper
public interface ExtAssistantMapper {

    @Select("SELECT * FROM meal_selections WHERE student_id = #{studentId} " +
            "AND offer_date BETWEEN #{from} AND #{to} ORDER BY offer_date, id")
    List<MealSelection> findMealSelectionsBetween(@Param("studentId") Long studentId,
                                                  @Param("from") LocalDate from,
                                                  @Param("to") LocalDate to);
}