-- EXAM-03 成绩确认、公示与申诉。
-- 只新增表与通知类型 CHECK；不改 V1~V17 历史迁移，不改既有成绩/报告/免测/修订表结构。
CREATE TABLE score_confirmations (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    confirmed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_score_confirmations_test_student (test_id, student_id),
    KEY idx_score_confirmations_student (student_id, test_id),
    CONSTRAINT fk_score_confirmations_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_confirmations_student FOREIGN KEY (student_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE score_appeals (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_id BIGINT NOT NULL,
    batch_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    resolution_note VARCHAR(500) NULL,
    resolved_by BIGINT NULL,
    resolved_at DATETIME(3) NULL,
    revision_test_id BIGINT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_score_appeals_test_student (test_id, student_id),
    KEY idx_score_appeals_batch_status (batch_id, status, created_at),
    KEY idx_score_appeals_student (student_id, id),
    KEY idx_score_appeals_revision (revision_test_id),
    CONSTRAINT fk_score_appeals_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_appeals_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_appeals_student FOREIGN KEY (student_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_appeals_resolved_by FOREIGN KEY (resolved_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_score_appeals_revision FOREIGN KEY (revision_test_id) REFERENCES tests (id) ON DELETE SET NULL,
    CONSTRAINT chk_score_appeals_status CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'CORRECTED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

ALTER TABLE notifications DROP CHECK chk_notifications_type;
ALTER TABLE notifications ADD CONSTRAINT chk_notifications_type CHECK (
    type IN (
        'REPORT_PUBLISHED',
        'EXEMPTION_REVIEWED',
        'MAKEUP_CREATED',
        'SYSTEM',
        'EXEMPTION_SUBMITTED',
        'GROWTH_ADJUSTMENT_REQUESTED',
        'GROWTH_RESUME_REQUESTED',
        'SCORE_APPEAL_SUBMITTED',
        'SCORE_APPEAL_ACCEPTED',
        'SCORE_APPEAL_REJECTED',
        'SCORE_APPEAL_CORRECTED'
    )
);
