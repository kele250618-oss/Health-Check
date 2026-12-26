package com.healthcheck.mapper;

import com.healthcheck.domain.AuditLog;
import com.healthcheck.dto.AuditLogView;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Select;

import java.util.List;

@Mapper
public interface AuditMapper {

    @Insert("INSERT INTO audit_logs(actor_id, action, target_type, target_id, reason) " +
            "VALUES(#{actorId}, #{action}, #{targetType}, #{targetId}, #{reason})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(AuditLog log);

    @Select("SELECT a.id, a.actor_id, u.login AS actor_login, u.display_name AS actor_name, a.action, " +
            "a.target_type, a.target_id, a.reason, a.created_at FROM audit_logs a " +
            "LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT #{limit}")
    List<AuditLogView> findRecent(int limit);
}
