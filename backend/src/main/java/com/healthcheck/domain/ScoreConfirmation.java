package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

/** 学生对本人当前已发布成绩的确认记录；每个成绩版本最多一条。 */
@Data
public class ScoreConfirmation {
    private Long id;
    private Long testId;
    private Long studentId;
    private LocalDateTime confirmedAt;
    private LocalDateTime createdAt;
}
