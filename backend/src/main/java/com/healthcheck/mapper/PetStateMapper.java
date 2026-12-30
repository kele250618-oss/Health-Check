package com.healthcheck.mapper;

import com.healthcheck.domain.PetState;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.LocalDateTime;

/**
 * 小析桌宠状态快照（pet_states，每个用户一行）。
 */
@Mapper
public interface PetStateMapper {

    @Select("SELECT * FROM pet_states WHERE user_id = #{userId}")
    PetState findByUserId(Long userId);

    /** 交互结算时锁定该用户状态行，串行化同一用户的并发交互。 */
    @Select("SELECT * FROM pet_states WHERE user_id = #{userId} FOR UPDATE")
    PetState findByUserIdForUpdate(Long userId);

    /**
     * 按 user_id upsert 状态快照。
     * 冲突时覆盖 x/y/state/facing/sleeping/scale 与 updated_at；intimacy、last_interaction_at 与 created_at 不动；
     * blanket 仅在本次请求携带（blanketProvided=true）时覆盖，否则保留已有值。
     */
    @Insert("""
            INSERT INTO pet_states(
                user_id, x, y, state, facing, sleeping, scale,
                blanket_x, blanket_y, blanket_unlocked, blanket_visible,
                intimacy, created_at, updated_at
            ) VALUES(
                #{userId}, #{x}, #{y}, #{state}, #{facing}, #{sleeping}, #{scale},
                #{blanketX}, #{blanketY}, #{blanketUnlocked}, #{blanketVisible},
                0, #{createdAt}, #{updatedAt}
            )
            ON DUPLICATE KEY UPDATE
                x = VALUES(x),
                y = VALUES(y),
                state = VALUES(state),
                facing = VALUES(facing),
                sleeping = VALUES(sleeping),
                scale = VALUES(scale),
                blanket_x = IF(#{blanketProvided}, VALUES(blanket_x), blanket_x),
                blanket_y = IF(#{blanketProvided}, VALUES(blanket_y), blanket_y),
                blanket_unlocked = IF(#{blanketProvided}, VALUES(blanket_unlocked), blanket_unlocked),
                blanket_visible = IF(#{blanketProvided}, VALUES(blanket_visible), blanket_visible),
                updated_at = VALUES(updated_at)
            """)
    int upsert(PetState state);

    /**
     * 交互结算前确保状态行存在：不存在则以默认快照创建；已存在时不做任何修改（也不触发 updated_at）。
     */
    @Insert("""
            INSERT INTO pet_states(
                user_id, x, y, state, facing, sleeping, scale,
                blanket_x, blanket_y, blanket_unlocked, blanket_visible,
                intimacy, created_at, updated_at
            ) VALUES(
                #{userId}, 1120, 620, 'idle', 'right', 0, 1.00,
                1040, 620, 1, 1,
                0, #{now}, #{now}
            )
            ON DUPLICATE KEY UPDATE user_id = user_id
            """)
    int ensureDefaultRow(@Param("userId") Long userId, @Param("now") LocalDateTime now);

    /** 在持有状态行锁的前提下写入新的亲密度累计与最近交互时间。 */
    @Update("""
            UPDATE pet_states
            SET intimacy = #{intimacy},
                last_interaction_at = #{now},
                updated_at = #{now}
            WHERE user_id = #{userId}
            """)
    int updateIntimacy(@Param("userId") Long userId, @Param("intimacy") int intimacy,
                       @Param("now") LocalDateTime now);
}
