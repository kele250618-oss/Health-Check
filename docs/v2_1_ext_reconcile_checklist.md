# 并发写入冲突整合清单（`com.healthcheck.ext` vs `V6__ext_v2_schema.sql`）

- 生成时间：2026-12-25 13:19（本地）
- 背景：本会话执行 V2.1 Slice 1 期间，另一外部会话仍在实时向 `backend/src/main/java/com/healthcheck/ext/**` 写入旧版 V2.0 代码（最近写入时间戳 `2026-12-25 13:18:23 ExtTrainingService.java`）。为避免并发覆盖导致源码损坏，本会话未改动 `com.healthcheck.ext/**`、`V7__ext_v2_placeholder_seed.sql`、`HealthCheckApplication.java`、`AppProperties.java` 及 `application.yml`。

## 一、待停机后统一对齐的不兼容清单

| 文件 / 表 | 外部会话 `com.healthcheck.ext` 当前写法（旧 V2.0） | 仓库已迁移 `V6__ext_v2_schema.sql`（V2.1） | 对齐修复动作 |
| --- | --- | --- | --- |
| `ExtConflictDetector.java:154,158` | `c.put("points", r.getPoints() == null ? 0 : r.getPoints())`（`int` 与 `BigDecimal` 混用编译报错） | — | 改为 `BigDecimal.ZERO` |
| `ExtLlmProviderCfgMapper` / `ext_llm_provider_cfg` | 读写 `cb_cooldown_seconds`、`last_check_message`；缺 `NOT NULL` 字段 `api_key_mask` | `cb_open_seconds`、`last_error_msg`、`api_key_mask NOT NULL` | 对齐 Mapper/Entity 字段并补齐掩码生成 |
| `ExtLlmSwitchLogMapper` / `ext_llm_switch_log` | 读写 `scope_value`、`operator_name` | `scope_key`（GLOBAL=`'*'`）、`operator_label` | 对齐列名并禁止 `NULL` 范围键 |
| `ExtLlmAnalysisOutputMapper` / `ext_llm_analysis_output` | 缺 `NOT NULL` 字段 `trace_id`、`source_type` | `trace_id NOT NULL`、`source_type NOT NULL` | 对齐并写入响应体真实 `model`、token、耗时 |
| `ExtAiAuditLogMapper` / `ext_ai_audit_log` | 写 `prompt_version`、`desensitized_input`、`reviewer_name` | 已按 PIPL 最小化移除审计表内载荷与实名，改用 `reviewer_role` | 移除敏感载荷与实名写入 |
| `ExtTrainingPrescriptionMapper` / `ext_training_prescription` | 缺 `NOT NULL` 字段 `test_revision`、`student_id`、`screening_id`；写 `reviewer_name` | 强制绑定修订/学生/PAR-Q+ 筛查记录与 `reviewer_role`，`HIGH` 由 `chk_ext_rx_high_guard` 兜底 | 补齐筛查前置与字段映射 |
| `ExtNutritionAdviceMapper` / `ext_nutrition_advice` | 写 `calc_algo_version`；缺 `test_revision`、`student_id`、`calc_formula_version`、`input_metrics_snapshot` | 按 V2.1 强制记录公式版本与计算快照（禁热量缺口/减重） | 对齐字段与红线校验 |
| `ExtVenueCacheMapper` / `ext_venue_cache` | 写 `poi_type_name`、`distance_m` | 动态距离已拆入 `ext_venue_query_cache`；固定 `coord_system='GCJ02'` | 改为静态 POI + 查询级双表缓存 |
| `V7__ext_v2_placeholder_seed.sql` | `/static/placeholders/*.png` | `V6` 已写入 `/placeholders/*.png`（因后端 `add-mappings: false`） | 删除或改写冗余 `V7`（新库下 `V6` 已先行插入） |
| `application.yml` (`app.ext-v2.amap.base-url`) | `https://restapi.amap.com/v3/place/around` | 高德 v5 `/v5/place/around` + `show_fields=photos,business` | 升级为 v5 并处理 WGS-84 → GCJ-02 |

## 二、安全与合规复核项（停机后必查）
1. 复核 `ExtAdminService` / `ExtLlmRouterService` / `OpenAiCompatibleProvider`：是否包含 **SSRF 防护**、**HTTP 401/402/403/404 零重试秒切**、**智谱 `1302/1308/1310` 分类**、`HALF_OPEN` 半开探活及日志密钥零泄露。
2. 复核 `ExtDesensitizationGateway`：是否严格使用字段级白名单 DTO 构造载荷，不透传自由文本/PII/过敏原明细。
3. 停掉并发会话并完成上述对齐后，依次执行：
   - `backend`: `./mvnw.cmd -B test`（期望含 `a7_mealApi`、`a8_modelRouteHotSwitch`、`v6_schemaAndSecurityGuards` 全量通过）
   - 停旧进程（PID `36856`）→ `./mvnw.cmd -B -DskipTests package` → 按 `.env` 重启 `18080`
   - `frontend`: `npm run typecheck` / `npm test` / `npm run build`
   - `node tests/e2e/growth_flow.mjs`
