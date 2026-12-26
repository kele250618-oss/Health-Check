package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.ext.domain.ExtAiAuditLog;
import com.healthcheck.ext.mapper.ExtAiAuditLogMapper;
import com.healthcheck.security.SecurityUser;
import org.springframework.stereotype.Service;

/**
 * AI 审计日志：Append-Only，仅插入、不更新/删除。
 * 注意 desensitized_input / conflict_detail 为 MySQL JSON 列，写入前确保是合法 JSON 文本。
 */
@Service
public class ExtAuditService {

    private final ExtAiAuditLogMapper auditMapper;
    private final ObjectMapper objectMapper;

    public ExtAuditService(ExtAiAuditLogMapper auditMapper, ObjectMapper objectMapper) {
        this.auditMapper = auditMapper;
        this.objectMapper = objectMapper;
    }

    public void logCall(Long outputId, String provider, String model, String promptVersion, String desensitizedInput) {
        ExtAiAuditLog log = base(outputId, "LLM_CALL", provider, model, promptVersion, desensitizedInput);
        auditMapper.insert(log);
    }

    public void logConflict(Long outputId, String provider, String model, String promptVersion, String conflictDetailJson) {
        ExtAiAuditLog log = base(outputId, "CONFLICT_DETECTED", provider, model, promptVersion, null);
        log.setConflictDetail(toJsonValue(conflictDetailJson));
        auditMapper.insert(log);
    }

    public void logFallbackRule(Long outputId, String promptVersion, String desensitizedInput, String reason) {
        ExtAiAuditLog log = base(outputId, "FALLBACK_RULE", null, null, promptVersion, desensitizedInput);
        log.setConflictDetail(toJsonValue(reason == null ? "纯规则回退" : reason));
        auditMapper.insert(log);
    }

    public void logManualReview(Long outputId, String promptVersion, SecurityUser reviewer, String action,
                                String comment, String conflictOrContext) {
        ExtAiAuditLog log = base(outputId, "MANUAL_REVIEW", null, null, promptVersion, null);
        log.setReviewerId(reviewer == null ? null : reviewer.getId());
        log.setReviewerName(reviewer == null ? null : (reviewer.getDisplayName() == null ? reviewer.getLogin() : reviewer.getDisplayName()));
        log.setReviewAction(action);
        log.setReviewComment(truncateText(comment, 500));
        log.setConflictDetail(conflictOrContext == null ? null : toJsonValue(conflictOrContext));
        auditMapper.insert(log);
    }

    private ExtAiAuditLog base(Long outputId, String eventType, String provider, String model,
                               String promptVersion, String desensitizedInput) {
        ExtAiAuditLog log = new ExtAiAuditLog();
        log.setAnalysisOutputId(outputId);
        log.setEventType(eventType);
        log.setProviderCode(provider);
        log.setActualModelVersion(model);
        log.setPromptVersion(promptVersion);
        log.setDesensitizedInput(toJsonValue(desensitizedInput));
        return log;
    }

    private String toJsonValue(String raw) {
        if (raw == null) {
            return null;
        }
        String text = raw.length() > 15000 ? raw.substring(0, 15000) : raw;
        try {
            objectMapper.readTree(text);
            return text;
        } catch (Exception ex) {
            try {
                return objectMapper.writeValueAsString(truncateText(text, 2000));
            } catch (Exception e) {
                return "\"审计内容序列化失败\"";
            }
        }
    }

    private static String truncateText(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() > max ? value.substring(0, max) : value;
    }
}