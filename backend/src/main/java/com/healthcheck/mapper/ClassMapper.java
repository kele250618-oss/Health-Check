package com.healthcheck.mapper;

import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.Member;
import com.healthcheck.dto.MemberView;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface ClassMapper {

    @Select("SELECT * FROM classes WHERE id = #{id}")
    ClassEntity findById(Long id);

    @Select("SELECT * FROM classes ORDER BY id")
    List<ClassEntity> findAll();

    @Select("SELECT COUNT(*) FROM classes")
    long countAll();

    @Select("SELECT * FROM classes c JOIN members m ON m.class_id = c.id " +
            "WHERE m.user_id = #{userId} AND m.role_in_class = #{roleInClass} ORDER BY c.id")
    List<ClassEntity> findByMember(@Param("userId") Long userId, @Param("roleInClass") String roleInClass);

    @Insert("INSERT INTO classes(name, academic_year, major, group_code) " +
            "VALUES(#{name}, #{academicYear}, #{major}, #{groupCode})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ClassEntity entity);

    @Update("UPDATE classes SET name = #{name}, academic_year = #{academicYear}, major = #{major}, " +
            "group_code = #{groupCode} WHERE id = #{id}")
    int update(ClassEntity entity);

    @Select("SELECT COUNT(*) FROM classes WHERE name = #{name} AND academic_year = #{academicYear} AND id <> #{excludeId}")
    int countDuplicate(@Param("name") String name, @Param("academicYear") String academicYear, @Param("excludeId") Long excludeId);

    @Select("SELECT m.id, m.class_id, m.user_id, m.role_in_class, m.created_at, u.login, u.display_name, u.role, " +
            "u.enabled AS user_enabled FROM members m JOIN users u ON u.id = m.user_id " +
            "WHERE m.class_id = #{classId} ORDER BY m.role_in_class, u.id")
    List<MemberView> findMemberViews(Long classId);

    @Select("SELECT * FROM members WHERE class_id = #{classId} AND user_id = #{userId}")
    Member findMember(@Param("classId") Long classId, @Param("userId") Long userId);

    @Insert("INSERT INTO members(class_id, user_id, role_in_class) VALUES(#{classId}, #{userId}, #{roleInClass})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insertMember(Member member);

    @Delete("DELETE FROM members WHERE class_id = #{classId} AND user_id = #{userId} AND role_in_class = #{roleInClass}")
    int deleteMember(@Param("classId") Long classId, @Param("userId") Long userId, @Param("roleInClass") String roleInClass);

    @Select("SELECT COUNT(*) FROM members WHERE class_id = #{classId} AND user_id = #{userId} AND role_in_class = #{roleInClass}")
    int countMemberRole(@Param("classId") Long classId, @Param("userId") Long userId, @Param("roleInClass") String roleInClass);

    @Select("SELECT COUNT(*) FROM members WHERE class_id = #{classId} AND role_in_class = 'STUDENT'")
    int countStudents(Long classId);

    @Select("SELECT COUNT(*) FROM members WHERE class_id = #{classId} AND role_in_class = 'TEACHER'")
    int countTeachers(Long classId);

    @Select("SELECT DISTINCT u.id FROM users u JOIN members m ON m.user_id = u.id " +
            "WHERE m.class_id = #{classId} AND m.role_in_class = 'TEACHER' AND u.enabled = 1 ORDER BY u.id")
    List<Long> findEnabledTeacherIds(Long classId);

    @Select("SELECT u.* FROM users u JOIN members m ON m.user_id = u.id " +
            "WHERE m.class_id = #{classId} AND m.role_in_class = 'STUDENT' ORDER BY u.id")
    List<com.healthcheck.domain.User> findStudents(Long classId);

    @Select("SELECT class_id FROM members WHERE user_id = #{userId} AND role_in_class = 'STUDENT' ORDER BY id LIMIT 1")
    Long findStudentClassId(Long userId);

    @Select("SELECT u.* FROM users u WHERE u.role = 'STUDENT' AND u.enabled = 1 " +
            "AND NOT EXISTS (SELECT 1 FROM members m WHERE m.user_id = u.id AND m.role_in_class = 'STUDENT') ORDER BY u.id")
    List<com.healthcheck.domain.User> findUnassignedStudents();

    /** 班级名单批量导入：一次取回目标学生的既有班级归属，避免逐行查询。 */
    @Select("""
            <script>
            SELECT * FROM members
            WHERE role_in_class = 'STUDENT' AND user_id IN
            <foreach collection="userIds" item="id" open="(" separator="," close=")">
                #{id}
            </foreach>
            </script>
            """)
    List<Member> findStudentMemberships(@Param("userIds") List<Long> userIds);

    @Select("SELECT u.* FROM users u WHERE u.role = 'TEACHER' AND u.enabled = 1 " +
            "AND NOT EXISTS (SELECT 1 FROM members m WHERE m.user_id = u.id AND m.class_id = #{classId} AND m.role_in_class = 'TEACHER') ORDER BY u.id")
    List<com.healthcheck.domain.User> findTeachersNotInClass(Long classId);
}
