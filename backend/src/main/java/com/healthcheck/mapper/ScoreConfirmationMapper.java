package com.healthcheck.mapper;

import com.healthcheck.domain.ScoreConfirmation;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface ScoreConfirmationMapper {

    @Select("SELECT * FROM score_confirmations WHERE test_id = #{testId} AND student_id = #{studentId} LIMIT 1")
    ScoreConfirmation findByTestAndStudent(@Param("testId") Long testId, @Param("studentId") Long studentId);

    @Select("SELECT * FROM score_confirmations WHERE student_id = #{studentId} ORDER BY id DESC")
    List<ScoreConfirmation> findByStudentId(@Param("studentId") Long studentId);

    /** 唯一键保证幂等：并发确认时 INSERT IGNORE 返回 0，不抛异常也不产生重复记录。 */
    @Insert("INSERT IGNORE INTO score_confirmations(test_id, student_id) VALUES(#{testId}, #{studentId})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ScoreConfirmation confirmation);
}
