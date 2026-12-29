package com.healthcheck.mapper;

import com.healthcheck.domain.User;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface UserMapper {

    @Select("SELECT * FROM users WHERE login = #{login}")
    User findByLogin(String login);

    @Select("SELECT * FROM users WHERE id = #{id}")
    User findById(Long id);

    @Select("SELECT COUNT(*) FROM users WHERE login = #{login}")
    int countByLogin(String login);

    @Select("SELECT COUNT(*) FROM users WHERE email = #{email}")
    int countByEmail(String email);

    @Select("SELECT COUNT(*) FROM users WHERE phone = #{phone}")
    int countByPhone(String phone);

    /** 公开找回密码：支持用登录名、邮箱或手机号定位账号。 */
    @Select("SELECT * FROM users WHERE login = #{identifier} OR email = #{identifier} OR phone = #{identifier} LIMIT 1")
    User findByLoginOrEmailOrPhone(String identifier);

    @Insert("INSERT INTO users(login, password_hash, display_name, email, phone, sex, grade, role, enabled) " +
            "VALUES(#{login}, #{passwordHash}, #{displayName}, #{email}, #{phone}, #{sex}, #{grade}, #{role}, #{enabled})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(User user);

    @Update("UPDATE users SET sex = #{sex}, grade = #{grade} WHERE id = #{id}")
    int updateProfile(@Param("id") Long id, @Param("sex") String sex, @Param("grade") String grade);

    /** 个人中心：当前用户自行修改显示名。 */
    @Update("UPDATE users SET display_name = #{displayName} WHERE id = #{id}")
    int updateDisplayName(@Param("id") Long id, @Param("displayName") String displayName);

    /** 个人中心/强制首次改密：写入新 BCrypt 哈希、清除“必须改密”标记并递增凭据版本，使旧会话失效。 */
    @Update("UPDATE users SET password_hash = #{passwordHash}, credential_version = credential_version + 1, " +
            "must_change_password = 0 WHERE id = #{id}")
    int updatePasswordHash(@Param("id") Long id, @Param("passwordHash") String passwordHash);

    /** 管理员重置密码：写入一次性临时密码哈希、标记必须改密并递增凭据版本，使目标旧会话失效；仅启用账号可更新。 */
    @Update("UPDATE users SET password_hash = #{passwordHash}, credential_version = credential_version + 1, " +
            "must_change_password = 1 WHERE id = #{id} AND enabled = 1")
    int resetPassword(@Param("id") Long id, @Param("passwordHash") String passwordHash);

    @Update("UPDATE users SET enabled = #{enabled} WHERE id = #{id}")
    int updateEnabled(@Param("id") Long id, @Param("enabled") boolean enabled);

    /** 停用账号时递增凭据版本：使该账号此前签发的会话/小程序 Token 永久失效（重新启用后仍需重新登录）。 */
    @Update("UPDATE users SET credential_version = credential_version + 1 WHERE id = #{id}")
    int incrementCredentialVersion(Long id);

    /** 账号管理列表：服务端按角色/关键词筛选并分页，避免一次读取全表。 */
    @Select("""
            <script>
            SELECT COUNT(*) FROM users
            <where>
                <if test="role != null and role != ''">
                    AND role = #{role}
                </if>
                <if test="keyword != null and keyword != ''">
                    AND (LOCATE(LOWER(#{keyword}), LOWER(login)) &gt; 0
                        OR LOCATE(LOWER(#{keyword}), LOWER(display_name)) &gt; 0)
                </if>
            </where>
            </script>
            """)
    long countFiltered(@Param("role") String role, @Param("keyword") String keyword);

    @Select("""
            <script>
            SELECT * FROM users
            <where>
                <if test="role != null and role != ''">
                    AND role = #{role}
                </if>
                <if test="keyword != null and keyword != ''">
                    AND (LOCATE(LOWER(#{keyword}), LOWER(login)) &gt; 0
                        OR LOCATE(LOWER(#{keyword}), LOWER(display_name)) &gt; 0)
                </if>
            </where>
            ORDER BY FIELD(role, 'ADMIN', 'ACADEMIC_AFFAIRS', 'TEACHER', 'STUDENT', 'GENERAL_USER'), id
            LIMIT #{size} OFFSET #{offset}
            </script>
            """)
    List<User> findPage(@Param("role") String role, @Param("keyword") String keyword,
                        @Param("size") int size, @Param("offset") long offset);

    @Select("SELECT * FROM users WHERE role = #{role} AND enabled = 1 ORDER BY id")
    List<User> findEnabledByRole(String role);

    /** FR-08：账号归属统计需包含停用账号，enabled 原样返回。 */
    @Select("SELECT * FROM users WHERE role = #{role} ORDER BY id")
    List<User> findByRole(String role);

    @Select("SELECT COUNT(*) FROM users WHERE role = #{role}")
    long countByRole(String role);

    @Select("SELECT COUNT(*) FROM users")
    long countAll();

    /** 批量导入预检：一次取回候选登录名中已存在的，避免逐行 COUNT。 */
    @Select("""
            <script>
            SELECT login FROM users
            WHERE login IN
            <foreach collection="logins" item="l" open="(" separator="," close=")">
                #{l}
            </foreach>
            </script>
            """)
    List<String> findExistingLogins(@Param("logins") List<String> logins);

    /** 班级名单批量导入：按登录名一次取回用户（含角色/启用状态），避免逐行查询。 */
    @Select("""
            <script>
            SELECT * FROM users
            WHERE login IN
            <foreach collection="logins" item="l" open="(" separator="," close=")">
                #{l}
            </foreach>
            </script>
            """)
    List<User> findByLogins(@Param("logins") List<String> logins);
}
