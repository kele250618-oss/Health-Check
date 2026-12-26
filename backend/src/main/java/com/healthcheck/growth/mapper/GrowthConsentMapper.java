package com.healthcheck.growth.mapper;

import com.healthcheck.growth.domain.GrowthConsent;
import org.apache.ibatis.annotations.*;

import java.util.List;

@Mapper
public interface GrowthConsentMapper {

    @Select("SELECT * FROM growth_consents WHERE student_id = #{studentId} ORDER BY purpose")
    List<GrowthConsent> findByStudent(Long studentId);

    @Select("SELECT * FROM growth_consents WHERE student_id = #{studentId} AND purpose = #{purpose}")
    GrowthConsent findByStudentAndPurpose(@Param("studentId") Long studentId, @Param("purpose") String purpose);

    @Insert("INSERT INTO growth_consents(student_id, purpose, version, status, granted_at) " +
            "VALUES(#{studentId}, #{purpose}, #{version}, #{status}, #{grantedAt})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(GrowthConsent consent);

    @Update("UPDATE growth_consents SET status = 'ACTIVE', version = #{version}, granted_at = #{grantedAt}, withdrawn_at = NULL WHERE id = #{id}")
    int updateGrant(@Param("id") Long id, @Param("version") String version, @Param("grantedAt") java.time.LocalDateTime grantedAt);

    @Update("UPDATE growth_consents SET status = 'WITHDRAWN', withdrawn_at = #{withdrawnAt} WHERE id = #{id}")
    int updateWithdraw(@Param("id") Long id, @Param("withdrawnAt") java.time.LocalDateTime withdrawnAt);
}