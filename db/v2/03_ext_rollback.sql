-- ============================================================================
-- 现有体质健康测试系统优化升级（V2.0）—— 一键回滚脚本
-- 仅删除 8 张 ext_ 增量表及其种子数据；绝不触碰既有 users/classes/tests/
-- results/reports 等核心表与历史实测数据。
-- 注意：执行后不可恢复，请先确认已完成备份；本脚本幂等，可重复执行。
-- ============================================================================

DROP TABLE IF EXISTS `ext_ai_audit_log`;
DROP TABLE IF EXISTS `ext_training_prescription`;
DROP TABLE IF EXISTS `ext_nutrition_advice`;
DROP TABLE IF EXISTS `ext_llm_analysis_output`;
DROP TABLE IF EXISTS `ext_llm_switch_log`;
DROP TABLE IF EXISTS `ext_llm_provider_cfg`;
DROP TABLE IF EXISTS `ext_venue_cache`;
DROP TABLE IF EXISTS `ext_venue_placeholder_cfg`;