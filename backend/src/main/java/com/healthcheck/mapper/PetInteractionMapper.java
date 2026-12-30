package com.healthcheck.mapper;

import com.healthcheck.domain.PetInteractionLog;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.util.List;

/**
 * 小析桌宠交互流水（pet_interactions）；唯一键 (user_id, idempotency_key) 保证幂等。
 */
@Mapper
public interface PetInteractionMapper {

    @Insert("""
            INSERT INTO pet_interactions(
                user_id, type, idempotency_key, payload, intimacy_delta, intimacy_total, created_at
            ) VALUES(
                #{userId}, #{type}, #{idempotencyKey}, #{payload},
                #{intimacyDelta}, #{intimacyTotal}, #{createdAt}
            )
            """)
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(PetInteractionLog log);

    /** 幂等重放读取（当前读：并发重复提交时能看到已提交的原始记录）。 */
    @Select("SELECT * FROM pet_interactions WHERE user_id = #{userId} AND idempotency_key = #{idempotencyKey} FOR UPDATE")
    PetInteractionLog findByUserAndKeyForUpdate(@Param("userId") Long userId,
                                                @Param("idempotencyKey") String idempotencyKey);

    /** 并发兜底 / 事务外查询已有记录。 */
    @Select("SELECT * FROM pet_interactions WHERE user_id = #{userId} AND idempotency_key = #{idempotencyKey}")
    PetInteractionLog findByUserAndKey(@Param("userId") Long userId,
                                       @Param("idempotencyKey") String idempotencyKey);

    @Select("SELECT * FROM pet_interactions WHERE user_id = #{userId} ORDER BY created_at DESC, id DESC LIMIT #{limit}")
    List<PetInteractionLog> findRecent(@Param("userId") Long userId, @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM pet_interactions WHERE user_id = #{userId}")
    int countByUserId(Long userId);
}
