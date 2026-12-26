package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class User {
    private Long id;
    private String login;
    private String passwordHash;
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
