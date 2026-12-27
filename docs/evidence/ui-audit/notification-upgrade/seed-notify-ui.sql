SET @uid = (SELECT id FROM users WHERE login = 'student_a');
DELETE FROM notifications WHERE user_id = @uid AND title LIKE '通知验收 %';
INSERT INTO notifications(user_id, type, title, content, link, read_at)
SELECT @uid, 'REPORT_PUBLISHED', '通知验收 01', '通知中心读侧升级验收数据 01', '/student/history', NULL
UNION ALL SELECT @uid, 'REPORT_PUBLISHED', '通知验收 02', '通知中心读侧升级验收数据 02', '/student/history', CURRENT_TIMESTAMP(3)
UNION ALL SELECT @uid, 'REPORT_PUBLISHED', '通知验收 03', '通知中心读侧升级验收数据 03', '/student/history', NULL
UNION ALL SELECT @uid, 'EXEMPTION_REVIEWED', '通知验收 04', '通知中心读侧升级验收数据 04', NULL, CURRENT_TIMESTAMP(3)
UNION ALL SELECT @uid, 'EXEMPTION_REVIEWED', '通知验收 05', '通知中心读侧升级验收数据 05', NULL, NULL
UNION ALL SELECT @uid, 'EXEMPTION_REVIEWED', '通知验收 06', '通知中心读侧升级验收数据 06', NULL, CURRENT_TIMESTAMP(3)
UNION ALL SELECT @uid, 'MAKEUP_CREATED', '通知验收 07', '通知中心读侧升级验收数据 07', NULL, NULL
UNION ALL SELECT @uid, 'MAKEUP_CREATED', '通知验收 08', '通知中心读侧升级验收数据 08', NULL, CURRENT_TIMESTAMP(3)
UNION ALL SELECT @uid, 'MAKEUP_CREATED', '通知验收 09', '通知中心读侧升级验收数据 09', NULL, NULL
UNION ALL SELECT @uid, 'SYSTEM', '通知验收 10', '通知中心读侧升级验收数据 10', NULL, CURRENT_TIMESTAMP(3)
UNION ALL SELECT @uid, 'SYSTEM', '通知验收 11', '通知中心读侧升级验收数据 11', NULL, NULL
UNION ALL SELECT @uid, 'SYSTEM', '通知验收 12', '通知中心读侧升级验收数据 12', NULL, CURRENT_TIMESTAMP(3);
