package com.healthcheck.dto;

import java.util.List;

/** 导入结果：成功创建数、跳过数（=无效行）与逐行明细。 */
public record UserImportResultResponse(int created, int skipped, List<UserImportRowResult> rows) {
}
