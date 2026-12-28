package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class User {
    private Long id;
    private String login;
    private String passwordHash;
    /** 凭据版本：密码变更后递增；登录时写入会话，后续请求据此判断旧会话是否失效。 */
    private Integer credentialVersion;
    /** 是否必须修改密码：管理员重置后为 true，改密成功后清零。 */
    private Boolean mustChangePassword;
    private String displayName;
    /** 性别：MALE / FEMALE（仅学生用于按国标分组）。 */
    private String sex;
    /** 年级：UG1~UG4（大学一至四年级，仅学生用于按国标分组）。 */
    private String grade;
    private String role;
    private Boolean enabled;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
