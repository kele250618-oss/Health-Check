package com.healthcheck.service;

import com.healthcheck.domain.AuditLog;
import com.healthcheck.mapper.AuditMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuditService {

    private final AuditMapper auditMapper;

    public void log(Long actorId, String action, String targetType, Long targetId, String reason) {
        AuditLog log = new AuditLog();
        log.setActorId(actorId);
        log.setAction(action);
        log.setTargetType(targetType);
        log.setTargetId(targetId);
        log.setReason(reason == null ? null : (reason.length() > 500 ? reason.substring(0, 500) : reason));
        auditMapper.insert(log);
    }
}
