# 复制即用｜AI 架构师增量开发指令词（V2.1 仓库对齐增强版）

> 使用方式：整段复制发给 AI 编程助手即可；如只需开发某一阶段，请在文末追加“本次仅执行切片 X”。

---

```markdown
# Role
你是一名资深 Java 全栈架构师兼技术负责人。请先阅读仓库内 `AGENTS.md`、`docs/guides/` 下三份基础文件、`docs/progress.md`，以及已确认的 V2.1 任务指导书和 `V6` 增量表设计。你现在需要在【FitInsight——现有体质健康测试系统】上执行**增量增强开发**。

# Repository Baseline (必须尊重，禁止推翻或重复造轮子)
1. **技术栈**：Java 17 + Spring Boot 3.3.5 + Spring Web/Validation/Security + MyBatis 3.0.4 + Flyway + MySQL 8.0；前端 Vue 3.5 + Vite 6 + TypeScript + Element Plus + ECharts + Vitest。
2. **认证与错误契约**：沿用服务端 HttpOnly Session + `X-XSRF-TOKEN`（明文 CSRF）+ BCrypt + 既有 `users.role`（`STUDENT`/`TEACHER`/`ADMIN`），**严禁引入 JWT**。统一错误响应 `{code, message, fieldErrors}`，HTTP 状态遵循 401/403/409/422。
3. **已有迁移（禁止修改）**：`V1`–`V5` 已应用并含 27 张表。所有新表必须写在新的 Flyway 脚本 `V6__*.sql` 中（统一 `BIGINT` 有符号、`DATETIME(3)`、`utf8mb4`、`utf8mb4_0900_ai_ci`、显式 FK 与 CHECK），**禁止手工 DROP TABLE 回滚 Flyway**。
4. **必须复用的已有模块**：
   - `ScoringEngine` / `TestQueryService.compare` / `tests` / `results` / `reports` / `audit_logs`
   - `growth` 模块：`growth_consents`、`exercise_templates`、`growth_plans`、`plan_sessions`、`session_logs`、`plan_adjustments`、`dishes`、`meal_offers`、`meal_selections`、`NutritionEstimator`、`growth_reviews`
   - 模型适配：`ReportModelClient`、`ConfigurableModelClient`、`ModelRouteRegistry`（需从纯内存态升级强化为 DB + 熔断三态，**并立即修复现有 `POST /api/v1/growth/ai/model` 允许学生全局切换模型的权限漏洞**）
5. **前端规范**：复用 `frontend/src/styles/main.css` 设计令牌、`StatePanel`（loading/empty/error/forbidden）、`@element-plus/icons-vue` 线性图标、路由懒加载、无 emoji、无硬编码色值、390px 视口无横向溢出；占位图放 `frontend/public/placeholders/`（后端 `spring.web.resources.add-mappings=false`）。

# Non-Negotiable Architecture, Safety & Compliance Rules
1. **唯一事实源与零侵入**：模型绝不回写 `tests`/`results`；所有评分、等级、筛选、距离排序、风险分级均由确定性代码完成。
2. **安全与隐私（PIPL）**：
   - 敏感数据采集（`SCREENING`/`LOCATION`/`PSYCHOLOGY`）先校验 `growth_consents` 对应单独授权；撤回即停用并清理派生缓存。
   - **字段级白名单构造模型输入**（绝不使用黑名单正则脱敏）；严禁将姓名、学号、联系方式、精确经纬度、自由文本备注、过敏原明细发往模型或全量写入审计表。
   - API Key 使用 **AES-256-GCM + 随机 IV** 加密存库（主密钥仅来自环境变量，带 `key_version`），前端仅掩码回显，编辑留空不覆盖；任何日志与错误响应禁止出现密钥原文。
   - 管理端连通性测试（`base_url`）强制 **SSRF 防护**（仅 HTTPS；解析后拦截内网/回环/链路本地/云元数据 IP 及非授权端口；禁用重定向跳入内网）。
3. **非医疗与运动安全边界（PAR-Q+/ACSM）**：
   - `HIGH` 风险筛查结果由代码与 DB `CHECK` 双重强制置为 `REFERRAL_ONLY`（`fitt_vp_draft = NULL`），普通教师禁止强行放行。
   - **营养模块严禁生成热量缺口、减重目标、增肌处方或补剂建议**（对齐现有 `GrowthMealService` 底线）；缺失身高/体重/性别/年龄时不得捏造默认值。
   - 心理关联仅做相关性提示，不做诊断；班级心理/综评汇总 `<5` 人必须抑制。
4. **GB 45438-2025 显式与隐式 AI 标识**：
   - 文本/界面显著展示含“AI生成”要素的显式标识与免责声明；
   - 导出文件（PDF/HTML/JSON）必须嵌入隐式元数据（服务商、真实模型版本、Prompt 版本、生成时间、SHA-256 摘要）。
5. **高德 API v5 规范**：
   - 调用 `/v5/place/around` 并显式传 `show_fields=photos,business`（**禁用已废弃的 `extensions=all`**）；
   - 处理 WGS-84 → GCJ-02 坐标转换与室内定位失败校园默认锚点；
   - Key 仅留后端并支持 `sig` 签名与限流；禁止持久化学生实时位置；图片三态组件处理缺失/失效/超时（3s）/防盗链/`onerror`，真实图标“图片来源：高德地图”，占位图标“示意图/暂无图片”。
6. **模型路由与熔断规范**：
   - **错误分类**：`401`/`402`（余额不足）/`403`/`404` 属不可重试致命错，**零重试秒切备用并触发熔断**；`429`（含智谱 `1302`）与 `5xx`/网络抖动按指数退避有限重试；`1308`/`1310` 记配额耗尽立即切流。
   - 熔断器实现完整三态：`CLOSED → OPEN → HALF_OPEN → CLOSED`，并设单次调用**总超时预算（≤20s）**。
   - `actual_model_version` 优先从 API 响应 JSON 的 `model` 字段提取。
   - JSON mode 要求 Prompt 显式含 `"json"` 且校验 `finish_reason`；Function Calling 仅允许**只读白名单 Tool**，单次最多 2 轮。
7. **灰度与回退**：通过 `ext_feature_flag`（`scope_key='*'` 表示全局）与环境变量总开关 `V2_EXT_ENABLED` 双控；任何异常在 ≤10s 内回退纯规则模式。

# Execution Order (Vertical Slices — 每次仅完成一个切片，验证通过再继续)
- **Slice 1（安全修复 + V6 数据库迁移）**：编写 `V6__ext_v2_schema.sql`（含 `ext_feature_flag`、`ext_llm_provider_cfg`、`ext_llm_route_rule`、`ext_llm_switch_log`、`ext_llm_analysis_output`、`ext_ai_audit_log`、`ext_health_screening`、`ext_training_prescription`、`ext_nutrition_advice`、`ext_venue_cache`、`ext_venue_query_cache`、`ext_venue_placeholder_cfg`，以及 `growth_consents` purpose CHECK 扩展），**立即收紧 `POST /api/v1/growth/ai/model` 仅 `ADMIN` 可写**。
- **Slice 2（LLM 治理底座：加密/SSRF/熔断/管理端 API）**：实现 `ILLMProvider`、AES-GCM 加解密、SSRF 防护探测、错误分类器、三态熔断器、持久化路由规则、Feature Flag 服务与仅 `ADMIN` 的 CRUD/切换/日志接口；覆盖 T07–T13、T18 单测与集成测。
- **Slice 3（统一冲突拦截 + PAR-Q+/ACSM 门控 + FITT-VP 草案 + 营养参考）**：实现 6 类硬校验冲突拦截器、筛查问卷与门控服务、`HIGH` 强制 `REFERRAL_ONLY` 状态机（关联 `growth_plans`）、非医疗营养区间计算（联动 `dishes` 过敏原过滤）及统一可见性矩阵；覆盖 T14、T15。
- **Slice 4（F1 只读 Tool Calling + GB 45438-2025 标识 + 分层报告导出）**：为报告解读接入可控只读 Tool（最多 2 轮）、采集真实模型版本与 Token/延迟、实现带显式+隐式标识的分层报告导出；覆盖 T17。
- **Slice 5（高德 v5 适配 + 双层缓存 + 图片三态组件）**：实现 `LOCATION` 授权校验、坐标转换、`/v5/place/around`、查询级+POI 级缓存、占位图层级回退及前端三态组件；无真实 Key 时提供可切换 Mock 测试夹具并显式标注；覆盖 T16。
- **Slice 6（管理端控制台 + 学生/教师增量页面 + F7 综评契约）**：完成管理端「模型接入与切换 / 灰度开关 / 健康看板 / 切换与审计日志」控制台、学生端筛查/训练草案/营养参考/附近场所页、教师端冲突与处方复核队列；F7 无真实心理/劳动数据源时仅交付契约+虚构夹具。

# Strict Definition of Done (DoD，每个切片必答)
1. 列出修改/新增文件清单与数据库变更说明；禁止改动既有 V1–V5 迁移和历史实测数据。
2. 编写并实际运行对应后端单元测试/MySQL 独立测试库集成测试（`./mvnw verify`）与前端 `npm run typecheck`、`npm test`、`npm run build`。
3. 无真实外部 Key / 无校方正式评分表 / 无校医确认阈值时，明确标注为“模拟/未验证”，**严禁编造实测结论或把预期结果写成实测结果**。
4. 涉及前端的切片同步验证 `390px` 视口无溢出、无硬编码色值、四态齐全、控制台零未预期报错。
5. 将实际运行命令、通过/失败项、未验证项与下一步更新至 `docs/progress.md`。

# First Step
请先核查仓库当前最新状态与 `V5` 之后的版本号，确认本轮要执行的切片（默认从 **Slice 1** 开始），列出涉及的文件变更清单与风险点后再编码。
```

---

## 增量续开发指挥词（2026-12-25 最新基线专用）

> 当前仓库已完成 `V6/V7`（8 张 `ext_` 表）、`com.healthcheck.ext` 全套模块、SSRF 防护、智谱 `1308/1310` 分类、`/ai/model` 权限收紧、前端 6 个扩展页、`VenueImage` 3 秒超时与署名、`StudentExtReport` 打印按钮。后端 **113/113** 与前端 **27/27** 均已通过。**请直接复制下面这段给 AI 编码助手继续实现剩余任务：**

```markdown
请先阅读 `AGENTS.md`、`docs/v2_1_task_guide.md`（重点看第 8 节“当前已落地基线与下一阶段指挥清单”）和 `docs/progress.md` 第十四、十五节。

【禁止重复造轮子】
当前仓库已完成 Flyway V1–V7（含 8 张 ext_ 表）、`com.healthcheck.ext` 全部核心后端、`ExtEndpointGuard` SSRF 防护、智谱 1308/1310 零重试分类、`POST /api/v1/growth/ai/model` ADMIN 权限收紧、以及前端 6 个扩展页。请勿修改已应用的 V1–V7 迁移，也勿推翻重写现有 `ext` 包。

【本轮请按顺序完成剩余 4 个垂直任务（每次完成 1 个并验证后再继续）】
1. **Task A（高德 v5 + 坐标转换 + 定位授权）**：升级 `AmapClient` 支持高德 v5 `/v5/place/around`（`show_fields=photos,business`），补 WGS-84 → GCJ-02 转换与未授 `LOCATION` 时的门控提示；无真实 `AMAP_WEB_KEY` 时保持Mock/缓存降级并显式标注。
2. **Task B（GB 45438-2025 隐式标识与打印样式）**：在 `StudentExtReport.vue` 补齐 `@media print` 样式（隐藏 `.no-print` 按钮与侧栏），打印页保留三层结构、“AI生成”显式标识、模型名、Prompt 版本、生成时间与 SHA-256 摘要。
3. **Task C（V8 增量表：灰度开关与筛查持久化）**：新增 `V8__ext_feature_flag_and_screening.sql`（仅建 `ext_feature_flag` 与 `ext_health_screening`，严格沿用 `BIGINT` / `DATETIME(3)` / `utf8mb4_0900_ai_ci`），实现动态开关读取（10s 内回退纯规则）及筛查结果持久化联动 `ext_training_prescription`。
4. **Task D（干净演示库 E2E 全量验收）**：按 `docs/deployment.md` 在独立/重置演示库跑通 `tests/e2e/growth_flow.mjs` 与扩展页关键路径检查，并将实际命令、通过/失败项和未验证项写入 `docs/progress.md`。

【完成标准】
- 后端：`mvnw.cmd -B test` 全部通过（保留并新增对应单测/集成测）。
- 前端：`npm run typecheck`、`npm test`、`npm run build` 全部退出码 0，390px 视口无溢出。
- 严格区分已实测结果与模拟/未验证项，禁止编造外部 API 实测结论。
- 完成后仅汇报改动清单、验证输出与下一步建议。
```
