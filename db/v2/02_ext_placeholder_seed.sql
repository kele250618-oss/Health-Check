-- ============================================================================
-- 现有体质健康测试系统优化升级（V2.0）—— 场所占位图初始种子
-- 幂等：INSERT IGNORE，重复执行不覆盖管理员后续修改。
-- 对应静态资源文件将在前端切片（第 5 步）放入前端 public 目录。
-- ============================================================================

INSERT IGNORE INTO `ext_venue_placeholder_cfg`
  (`poi_type_code`, `poi_type_name`, `local_image_path`, `label_text`, `is_enabled`)
VALUES
  ('080100', '体育场馆/运动中心', '/static/placeholders/sports_center.png', '示意图/暂无图片', 1),
  ('080101', '游泳馆', '/static/placeholders/swimming_pool.png', '示意图/暂无图片', 1),
  ('080104', '篮球场', '/static/placeholders/basketball.png', '示意图/暂无图片', 1),
  ('080111', '健身中心', '/static/placeholders/gym.png', '示意图/暂无图片', 1),
  ('110101', '公园/跑步步道', '/static/placeholders/park_track.png', '示意图/暂无图片', 1),
  ('DEFAULT', '默认运动场所', '/static/placeholders/default_venue.png', '示意图/暂无图片', 1);