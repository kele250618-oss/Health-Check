package com.healthcheck.mapper;

import com.healthcheck.domain.AuthVerificationCode;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.LocalDateTime;

@Mapper
public interface AuthVerificationCodeMapper {

    @Insert("INSERT INTO auth_verification_codes(user_id, purpose, channel, target, code_hash, expires_at) " +
            "VALUES(#{userId}, #{purpose}, #{channel}, #{target}, #{codeHash}, #{expiresAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(AuthVerificationCode code);

    @Select("SELECT * FROM auth_verification_codes WHERE user_id = #{userId} AND purpose = #{purpose} " +
            "AND channel = #{channel} ORDER BY id DESC LIMIT 1")
    AuthVerificationCode findLatest(@Param("userId") Long userId, @Param("purpose") String purpose,
                                    @Param("channel") String channel);

    @Select("SELECT * FROM auth_verification_codes WHERE user_id = #{userId} AND purpose = #{purpose} " +
            "AND channel = #{channel} AND used_at IS NULL AND expires_at > #{now} ORDER BY id DESC LIMIT 1")
    AuthVerificationCode findLatestActive(@Param("userId") Long userId, @Param("purpose") String purpose,
                                          @Param("channel") String channel, @Param("now") LocalDateTime now);

    @Update("UPDATE auth_verification_codes SET attempts = attempts + 1 WHERE id = #{id}")
    int incrementAttempts(Long id);

    @Update("UPDATE auth_verification_codes SET used_at = #{usedAt} WHERE id = #{id} AND used_at IS NULL")
    int markUsed(@Param("id") Long id, @Param("usedAt") LocalDateTime usedAt);

    @Update("UPDATE auth_verification_codes SET used_at = #{usedAt} WHERE user_id = #{userId} " +
            "AND purpose = #{purpose} AND used_at IS NULL")
    int markAllUsed(@Param("userId") Long userId, @Param("purpose") String purpose,
                    @Param("usedAt") LocalDateTime usedAt);
}