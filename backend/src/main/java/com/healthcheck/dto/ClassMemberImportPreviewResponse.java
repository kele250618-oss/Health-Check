package com.healthcheck.dto;

import java.util.List;

/** 班级名单批量导入预检结果；预检不写 members 表。 */
public record ClassMemberImportPreviewResponse(List<ClassMemberImportRow> rows,
                                               int total, int validCount, int invalidCount) {
}
