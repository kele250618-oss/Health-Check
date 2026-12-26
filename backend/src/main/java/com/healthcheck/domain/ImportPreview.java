package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class ImportPreview {
    private Long id;
    private String previewNo;
    private Long batchId;
    private Long teacherId;
    private String filename;
    private String fileDigest;
    private String status;
    private String parsedRows;
    private Integer errorCount;
    private String errors;
    private String resultJson;
    private LocalDateTime createdAt;
    private LocalDateTime expiresAt;
    private LocalDateTime committedAt;
}
