package com.healthcheck.dto;

import java.util.List;

/** 班级名单批量导入结果：仅有效行加入班级，无效行跳过并保留逐行原因。 */
public record ClassMemberImportResultResponse(int added, int skipped, List<ClassMemberImportRow> rows) {
}
