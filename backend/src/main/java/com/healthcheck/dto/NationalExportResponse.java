package com.healthcheck.dto;

import java.util.List;

/** 上报样例导出响应：CSV 文本 + 校验告警 + 元数据；由前端触发 Blob 下载。 */
public record NationalExportResponse(
        String fileName,
        String csv,
        List<String> warnings,
        int rowCount,
        String ruleSetCode,
        Integer ruleSetVersion,
        String generatedAt,
        String scopeNote) {
}
