package com.healthcheck.dto;

import java.util.List;

/** 班级名单导入逐行结果：不回显密码，不返回 userId 等内部标识。 */
public record ClassMemberImportRow(int line, String login, String displayName,
                                   boolean valid, List<String> errors) {
}
