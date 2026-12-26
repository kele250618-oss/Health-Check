package com.healthcheck.mapper;

import com.healthcheck.domain.Batch;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface BatchMapper {

    @Select("SELECT * FROM batches WHERE id = #{id}")
    Batch findById(Long id);

    @Select("SELECT * FROM batches ORDER BY id DESC")
    List<Batch> findAll();

    @Select("SELECT COUNT(*) FROM batches")
    long countAll();

    @Select("SELECT * FROM batches WHERE class_id = #{classId} ORDER BY id DESC")
    List<Batch> findByClassId(Long classId);

    @Select("SELECT b.* FROM batches b JOIN members m ON m.class_id = b.class_id " +
            "WHERE m.user_id = #{userId} AND m.role_in_class = 'TEACHER' ORDER BY b.id DESC")
    List<Batch> findByTeacher(Long userId);

    @Select("SELECT b.* FROM batches b JOIN members m ON m.class_id = b.class_id " +
            "WHERE m.user_id = #{userId} AND m.role_in_class = 'STUDENT' ORDER BY b.id DESC")
    List<Batch> findByStudent(Long userId);

    @Insert("INSERT INTO batches(class_id, name, term, rule_set_id, mode, status, created_by) " +
            "VALUES(#{classId}, #{name}, #{term}, #{ruleSetId}, #{mode}, #{status}, #{createdBy})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Batch batch);

    @Update("UPDATE batches SET status = #{status}, closed_at = #{closedAt} WHERE id = #{id}")
    int updateStatus(@Param("id") Long id, @Param("status") String status, @Param("closedAt") java.time.LocalDateTime closedAt);
}
