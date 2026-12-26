package com.healthcheck.dto;

import java.util.List;

/** 批量导入单行结果：valid=false 时 errors 给出该行全部问题（行号按非空行计数）。不含密码回显。 */
public record UserImportRowResult(
        int line,
        String login,
        String displayName,
        String role,
        String sex,
        String grade,
        boolean valid,
        List<String> errors) {
}
