package com.healthcheck.app.mapper;

import com.healthcheck.app.domain.AppRefreshToken;
import org.apache.ibatis.annotations.*;

import java.time.LocalDateTime;
import java.util.List;

@Mapper
public interface AppRefreshTokenMapper {

    @Select("SELECT * FROM app_refresh_tokens WHERE token_hash = #{tokenHash}")
    AppRefreshToken findByTokenHash(String tokenHash);

    @Insert("INSERT INTO app_refresh_tokens(principal_type, principal_id, token_hash, client_type, device_id, " +
            "credential_version, expires_at, created_at) VALUES(#{principalType}, #{principalId}, #{tokenHash}, " +
            "#{clientType}, #{deviceId}, #{credentialVersion}, #{expiresAt}, #{createdAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(AppRefreshToken token);

    /** 仅当 Token 仍有效（未撤销）时撤销，用于轮换与退出的并发安全（返回 1 表示当前调用方撤销成功）。 */
    @Update("UPDATE app_refresh_tokens SET revoked_at = #{now}, last_used_at = #{now} " +
            "WHERE id = #{id} AND revoked_at IS NULL")
    int revokeIfActive(@Param("id") Long id, @Param("now") LocalDateTime now);

    /** 撤销某主体全部未撤销 Refresh Token（改密/管理员重置后调用）。 */
    @Update("UPDATE app_refresh_tokens SET revoked_at = #{now} " +
            "WHERE principal_type = #{principalType} AND principal_id = #{principalId} AND revoked_at IS NULL")
    int revokeAllForPrincipal(@Param("principalType") String principalType,
                              @Param("principalId") Long principalId,
                              @Param("now") LocalDateTime now);

    @Select("SELECT COUNT(*) FROM app_refresh_tokens WHERE principal_type = #{principalType} " +
            "AND principal_id = #{principalId} AND revoked_at IS NULL AND expires_at > #{now}")
    int countActive(@Param("principalType") String principalType,
                    @Param("principalId") Long principalId,
                    @Param("now") LocalDateTime now);

    @Select("SELECT * FROM app_refresh_tokens WHERE principal_type = #{principalType} " +
            "AND principal_id = #{principalId} AND revoked_at IS NULL AND expires_at > #{now} ORDER BY id")
    List<AppRefreshToken> findActive(@Param("principalType") String principalType,
                                     @Param("principalId") Long principalId,
                                     @Param("now") LocalDateTime now);

    /** 清理过期或已撤销的历史 Token（保留少量审计窗口即可，避免表无限增长）。 */
    @Delete("DELETE FROM app_refresh_tokens WHERE expires_at < #{before} OR (revoked_at IS NOT NULL AND revoked_at < #{before})")
    int deleteExpiredBefore(@Param("before") LocalDateTime before);
}
