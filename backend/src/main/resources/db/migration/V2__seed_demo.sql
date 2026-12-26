-- =====================================================================
-- V2 开发环境虚构账号、演示班级、DEMO 评分规则、演示批次与建议白名单
-- 所有姓名、账号、成绩与规则均为虚构演示数据；DEMO 规则不可作为正式标准。
-- 演示账号统一密码：Demo@1234（BCrypt 哈希，仅用于本地开发演示）
-- =====================================================================

INSERT INTO users (id, login, password_hash, display_name, role, enabled) VALUES
    (1, 'admin', '$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y', '系统管理员', 'ADMIN', 1),
    (2, 'teacher1', '$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y', '王老师', 'TEACHER', 1),
    (3, 'teacher2', '$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y', '李老师（未授权演示）', 'TEACHER', 1),
    (4, 'student_a', '$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y', '学生甲', 'STUDENT', 1),
    (5, 'student_b', '$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y', '学生乙', 'STUDENT', 1),
    (6, 'student_c', '$2a$10$TNhU4d9ct7zdGAtoP4lQyuxTPiEfhGRiSouLtk4arP7bmgXO/97/y', '学生丙', 'STUDENT', 1);

INSERT INTO classes (id, name, academic_year, major, group_code) VALUES
    (1, '2024级 社会体育指导与管理 1 班', '2024-2025', '社会体育指导与管理', 'DEMO');

INSERT INTO members (class_id, user_id, role_in_class) VALUES
    (1, 2, 'TEACHER'),
    (1, 4, 'STUDENT'),
    (1, 5, 'STUDENT'),
    (1, 6, 'STUDENT');

INSERT INTO items (id, code, name, unit, category, description, enabled) VALUES
    (1, 'run50', '50 米跑', 's', '速度', '计时项目，按秒录入，保留两位小数，须大于零。', 1),
    (2, 'jump', '立定跳远', 'cm', '爆发力', '距离项目，按厘米录入，保留两位小数，须大于零。', 1);

INSERT INTO rule_sets (id, code, name, version, source, scope, rounding_mode, status, is_demo, formal_config, notes, created_by, published_by, published_at) VALUES
    (1, 'DEMO_2024', '演示规则（程序联调模拟数据）', 1, '任务实现文件 DEMO 示例规则', '高校体质健康测试演示 · 第 1 组（DEMO）', 'SUM_HALF_UP_1', 'ENABLED', 1, NULL,
     '模拟数据，仅用于程序联调，不能作为正式评分标准。', 1, 1, CURRENT_TIMESTAMP(3));

INSERT INTO rules (rule_set_id, group_code, item_code, unit, range_lower, range_upper, points, weight) VALUES
    (1, 'DEMO', 'run50', 's', 0.00, 8.00, 90.00, 0.4000),
    (1, 'DEMO', 'run50', 's', 8.00, 9.00, 80.00, 0.4000),
    (1, 'DEMO', 'run50', 's', 9.00, NULL, 70.00, 0.4000),
    (1, 'DEMO', 'jump', 'cm', 0.00, 180.00, 70.00, 0.6000),
    (1, 'DEMO', 'jump', 'cm', 180.00, 200.00, 80.00, 0.6000),
    (1, 'DEMO', 'jump', 'cm', 200.00, NULL, 90.00, 0.6000);

INSERT INTO batches (id, class_id, name, term, rule_set_id, mode, status, created_by) VALUES
    (1, 1, '2026 年秋季学期模拟体测', '2026-2027 学年第一学期', 1, 'DEMO', 'OPEN', 2);

INSERT INTO report_tips (code, item_code, title, content, approved, version) VALUES
    ('T01', 'run50', '短跑专项练习', '可采用 30 米加速跑与短距离间歇跑，每周安排 2 至 3 次，重点体会起跑反应和途中跑节奏。', 1, 'v1'),
    ('T02', 'run50', '起跑与摆臂练习', '练习听信号起跑和稳定摆臂，每次 4 至 6 组，组间充分走动恢复，避免动作变形。', 1, 'v1'),
    ('T03', 'jump', '下肢力量基础', '可安排深蹲、台阶走和提踵练习，每周 2 次，动作缓慢可控，逐步增加次数。', 1, 'v1'),
    ('T04', 'jump', '跳跃技术练习', '练习摆臂与蹬地协调发力，落地时屈膝缓冲，每次练习以动作质量优先而非次数。', 1, 'v1'),
    ('T05', NULL, '规律运动与恢复', '保持每周规律的中等强度运动，并保证充足睡眠，训练与恢复同样重要。', 1, 'v1'),
    ('T06', NULL, '测试前热身与安全', '测试前完成 8 至 10 分钟动态热身，如出现不适请立即停止并告知现场教师。', 1, 'v1');
