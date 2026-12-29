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
    /** 找回密码/通知联系邮箱；公开注册时至少填写邮箱或手机号之一。 */
    private String email;
    /** 找回密码/通知联系手机号；公开注册时至少填写邮箱或手机号之一。 */
    private String phone;
    /** 性别：MALE / FEMALE（仅学生用于按国标分组）。 */
    private String sex;
    /** 年级：UG1~UG4（大学一至四年级，仅学生用于按国标分组）。 */
    private String grade;
    private String role;
    private Boolean enabled;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
