# 体质健康测试系统 V2.0 三份指令文档｜功能需求调研与缺陷审查报告

- **审查对象**（用户提供的三份 AI 指令词，对应仓库内已有同名文件）：
  1. 任务指导书：[v2_0.md](file:///c:/Users/ASUS/Desktop/Health%20Check/docs/v2_0.md)
  2. AI 架构师提示词：[ai.md](file:///c:/Users/ASUS/Desktop/Health%20Check/docs/ai.md)
  3. 增量建表 SQL：[8_mysql.md](file:///c:/Users/ASUS/Desktop/Health%20Check/docs/8_mysql.md)
- **对照基线**：当前仓库真实代码、`V1`–`V5` Flyway 迁移（共 27 张表）、[progress.md](file:///c:/Users/ASUS/Desktop/Health%20Check/docs/progress.md)、[03_综合提升平台任务指导书.md](file:///c:/Users/ASUS/Desktop/Health%20Check/docs/03_综合提升平台任务指导书.md) 及 2025–2026 现行外部接口/法规标准。
- **审查日期**：2026-12-25
- **范围声明**：本报告仅做需求调研、缺口审查与规范强化，未改动任何业务代码或原始三份文档。

---

## 一、核心结论（一句话总结）

这三份文档作为“从零外接 AI 改造的通用模板”思路完整（分层、脱敏、门控、熔断、占位图都想到了），但**存在三大致命硬伤**：
1. **严重脱离当前仓库现状**：仓库已建成 V1–V5 共 27 张表、完整 `growth` 综合提升模块及 DeepSeek→智谱模型路由/内存热切换；照着三份文档直接开发会**造出两套并行的训练/营养/审计/模型状态机**，并破坏 Flyway 体系。
2. **多处依赖字段、法规与外部 API 规范已过时或缺失**：高德 v5 已废弃 `extensions=all`、缺 GCJ-02 坐标转换与定位授权；熔断条件漏掉仓库已实测的 **HTTP 402（欠费）** 和智谱 **1302 限流**；未对齐 **GB 45438-2025**（2025-09-01 施行）AI 显隐式标识；缺 PAR-Q+/ACSM 科学筛查门控；缺 `schools`/`SUPER_ADMIN`/体脂/身高体重/心理/劳动等前置数据源。
3. **DDL 脚本含 14 项实打实的 SQL/架构 Bug**（与 V1/V3 类型和排序规则不兼容、缺外键与 CHECK、无单一默认模型唯一约束、缺灰度开关/路由规则/筛查/查询缓存表、静态占位图路径与 Vite+Spring 配置冲突等）。

> [!CAUTION]
> **审查中顺带发现的现网安全隐患**：仓库现有 [GrowthCommonController.java](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/java/com/healthcheck/growth/controller/GrowthCommonController.java#L60-L83) 中 `POST /api/v1/growth/ai/model` 仅校验了 `SecurityUtils.requireUser()`（**任何已登录学生都可全局切换所有人的模型**），且状态仅存内存、无落库审计。V2.1 增强版已将其列为 P0 必改项（收紧至 `ADMIN` 写权限并持久化路由与审计）。

---

## 二、仓库现状对照矩阵（避免重复造轮子）

| V2.0 模块 | 仓库真实状态 | 复用/缺口判定 | 关键证据 |
| --- | --- | --- | --- |
| 基础体测/规则/报告/审计 | **已实现**（V1+V2 14 表；Spring Security 会话+CSRF；`ScoringEngine`；`ReportGenerator`；`audit_logs`） | **直接复用**，禁建平行体系 | [V1__core_schema.sql](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/resources/db/migration/V1__core_schema.sql) |
| **F1** 大模型参考分析 | **部分实现**（已有 `ReportGenerator` + `ReportOutputValidator` + 事实/建议白名单 + 模板回退；仅单轮 JSON，无 Function Calling） | **增量强化**（补只读 Tool 白名单、GB 45438-2025 标识、真实模型版本落库） | [ReportGenerator.java](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/java/com/healthcheck/report/ReportGenerator.java) |
| **F2** 训练指南与 FITT-VP 处方 | **部分实现但命名与边界不同**（已有 `exercise_templates`、`growth_plans`、`plan_sessions`、`session_logs`、`plan_adjustments`） | **融合增强**，缺 PAR-Q+/ACSM 健康筛查表与高风险转诊状态机 | [V3__growth_schema.sql](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/resources/db/migration/V3__growth_schema.sql) |
| **F3** 食物营养搭配 | **存在需求冲突！** 现有 `dishes`/`meal_offers`/`meal_selections` + `NutritionEstimator`（仅估蛋白质/脂肪），且**代码明文禁止热量缺口/减重建议** | **必须重定边界**（对齐现有食堂菜品与过敏原硬过滤；非医疗能量参考区间不得变减重处方） | [GrowthMealService.java](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/java/com/healthcheck/growth/service/GrowthMealService.java#L524) |
| **F4** 附近训练场所（高德） | **完全未实现**（无高德适配层、无 Key 配置、无缓存表、无定位授权） | **新建模块**（按高德 v5 API + GCJ-02 + `LOCATION` 授权实现） | 全仓检索无命中 |
| **F5** 场所图片三态与占位 | **完全未实现**（注意后端已禁用静态资源映射 `add-mappings: false`） | **新建模块**（占位图应放 `frontend/public/placeholders/`，非 `/static/`） | [application.yml](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/resources/application.yml#L51-L53) |
| **F6** 报告分层与导出 | **部分实现**（前端已分层展示“实测/规则/模板或模型解读”；**无 PDF/Word 导出依赖与接口**；无隐式标识） | **增量强化**（补导出格式选型、元数据隐式标识、审计扩展） | [pom.xml](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/pom.xml) |
| **F7** 综合素质评价对接 | **完全未实现**（仅 `session_logs` 可作锻炼打卡来源；**无心理自评表、无劳动实践表、无校外接口契约**） | **降级/分期**（缺数据源时仅定义契约+演示夹具，不得伪造心理诊断） | 全仓检索无命中 |
| **F8** 冲突处理机制 | **部分实现**（`ReportOutputValidator` / `GrowthReviewGenerator` / `NutritionEstimator` 已有各自校验并回退） | **统一强化**（抽象冲突检测规则引擎 + 冲突事件落库 + 教师复核队列） | [GrowthReviewGenerator.java](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/java/com/healthcheck/growth/service/GrowthReviewGenerator.java) |
| **F9** 管理端模型接入管理 | **未实现持久化与后台 UI**（当前仅靠 `.env`/OS 环境变量注入） | **新建模块**（DB 加密托管 + 掩码回显 + SSRF 防护连通测试 + 仅 `ADMIN`） | [AppProperties.java](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/java/com/healthcheck/config/AppProperties.java) |
| **F10** 热切换与手动切换 | **已有雏形**（`ConfigurableModelClient` + `ModelRouteRegistry` 已实现主备自动切换与内存态手动切换；**无熔断器、无持久化、学生可调用**） | **重构强化**（补滑动窗口熔断三态、HTTP 402/401/403/429/1302 分类、DB 路由规则与权限收紧） | [ConfigurableModelClient.java](file:///c:/Users/ASUS/Desktop/Health%20Check/backend/src/main/java/com/healthcheck/report/ConfigurableModelClient.java) |

---

## 三、外部规范与法规调研结论

1. **高德 Web 服务 API（搜索 POI 2.0）**：
   - 官方已将周边搜索升级为 **v5**（`GET https://restapi.amap.com/v5/place/around`），**v5 已废弃 v3 的 `extensions=all`**，必须改用 `show_fields=photos`（需营业时间/评分时用 `show_fields=photos,business`）。
   - 所有坐标均为 **GCJ-02（火星坐标系）**，浏览器定位的 **WGS-84** 直接传入会偏移数百米，须先调坐标转换接口（或在校园内默认校园锚点兜底）。
   - `sortrule=distance` 对关键词/范围有使用限制，应按 POI 类型+半径检索并在服务端做 Haversine 二次校验与排序。
   - 图片数组 `photos[].url` 存在缺失、失效、HTTP 混合内容与防盗链问题，且涉及第三方版权/合规署名（“图片来源：高德地图”）；缓存期限与商用/教学配额需遵守高德服务条款。
2. **DeepSeek 与智谱开放平台 API**：
   - **DeepSeek**：支持 `response_format={"type":"json_object"}` 与 Function Calling；使用 JSON mode 时 **Prompt 必须含 `"json"` 字样**，且官方说明非法 JSON 可能被替换为空格（需同时校验 `finish_reason` 与 `max_tokens`）。模型别名如 `deepseek-flash` 实际对应版本化权重（如 `DeepSeek-V4.1-Flash-1214`），`deepseek-v4-pro` 对应 `DeepSeek-V4-Pro-0813`，应从响应 JSON 的 `model` 字段采集真实版本。**当前仓库实测该账户余额不足会返回 HTTP 402 `insufficient_balance_error`。**
   - **智谱（`open.bigmodel.cn/api/paas/v4`）**：并发超限返回 **HTTP 429 / 业务码 `1302`**（携带 `tools` 时单次耗时更长，易触发并发槽位耗尽），另有配额上限码 `1308`/`1310`；需结合指数退避重试与并发限流。
3. **运动前筛查与处方规范（PAR-Q+ / ACSM）**：
   - 现代 ACSM 筛查算法不再简单“数 CVD 危险因素”过度转诊，而是依据**①当前规律运动习惯（近 3 个月 ≥3 天/周 × ≥30 分钟/天）× ②已知心血管/代谢/肾脏疾病或主要症状 × ③期望运动强度**决定是否需要医疗许可。
   - FITT-VP 六要素必须结构化：频率（F）、强度（I，结合 RPE 0–10/谈话测试/HRR）、时间（T）、类型（T）、总量（V）、进阶（P，初始阶段通常每周增幅 ≤10%）。
   - **法律边界**：高校系统若使用“运动处方”一词易触及医疗行为边界，应定位为“体能训练参考方案/处方草案”，**严禁普通教师强行审批通过高风险（HIGH）个体处方**。
4. **我国现行合规要求（截至 2026-12）**：
   - **《人工智能生成合成内容标识办法》+ 强制性国标 GB 45438-2025（2025-09-01 施行）**：文本类需在起始/末尾或交互界面显著标明含“AI”+“生成/合成”要素的**显式标识**；导出文件（PDF/JSON/HTML 等）需写入元数据/校验摘要等**隐式标识**，不得擅自剥离。
   - **《个人信息保护法》（PIPL）**：体质指标、健康筛查症状、心理自评、实时位置信息均属敏感个人信息，须具备**分用途单独同意、撤回即停用/清理、最小化收集、明确保留期限（TTL）**及未成年人（如大一新生未满 18 岁）保护说明。

---

## 四、缺陷清单（按严重度分级）

### P0｜阻断开发 / 导致架构冲突或安全事故（必须先修）

| 编号 | 缺陷摘要 | 所属文件 | 强化方案 |
| --- | --- | --- | --- |
| P0-1 | 未基于现有 27 张表及 `growth` 模块设计，会建成双套平行系统 | 三份文档全部 | 明确复用 V1–V5 既有表与服务，仅用 `V6` 增补缺失能力 |
| P0-2 | 现有 `POST /api/v1/growth/ai/model` 无角色限制（学生可全局切模型） | 仓库现网+F10 | 收紧为仅 `ADMIN` 可写，学生端只读当前状态（或独立沙箱开关） |
| P0-3 | 前置数据源缺失却被当成已知条件（`schools` 表、`SUPER_ADMIN`、身高/体重/BMI/体脂、性别年龄、PAR-Q+、心理、劳动、百分位常模） | `v2_0.md` F2/F3/F7、第 2 节 | 用零侵入方案补齐 `ext_health_screening`、`ext_feature_flag`、`ext_school`/范围键；无来源模块降级为“契约+演示夹具” |
| P0-4 | 营养目标区间需求与现有 `GrowthMealService` “禁热量缺口/减重”底线直接冲突 | `v2_0.md` F3 vs 仓库 | 重定边界：只算一般维持/活动参考区间，禁减重缺口/增肌处方/补剂，并与食堂菜品过敏原硬过滤打通 |
| P0-5 | 熔断漏掉 `HTTP 402`（欠费）、`401/403`（鉴权失败）、`404`（模型下线）及智谱 `1302/1308/1310`；缺少退避/总超时预算，最坏挂死 90 秒 | `v2_0.md` F10 | 区分**不可重试致命错（零重试秒切+熔断）**与**可重试瞬时错（429/5xx 指数退避）**；设单请求总超时预算（如 ≤20s） |
| P0-6 | `base_url` 连通性测试缺 **SSRF 防护**，且 API Key 加密未定义算法、主密钥来源与轮换机制 | `v2_0.md` F9 | 强制 HTTPS、禁用内网/回环/元数据 IP、DNS 二次校验；AES-256-GCM + 随机 IV + 环境变量主密钥 + `key_version` |
| P0-7 | 脱敏仅靠口号，且 `ext_llm_analysis_output.desensitized_input` 全量落库违背“禁记自由文本/饮食限制/整份载荷”约定 | `ai.md`、`8_mysql.md` | 改用**字段级白名单 DTO 构造载荷**（而非黑名单正则）；不存自由文本/位置明细；加 `expires_at` 留存策略与撤回清理 |
| P0-8 | 高德接口混用 v3/v5 参数，缺 GCJ-02 转换、定位隐私授权（`LOCATION`）、Key 签名/限流与防盗链策略 | `v2_0.md` F4/F5 | 统一高德 v5（`show_fields=photos`），补坐标转换、校园默认点、后端代理/回退、定位单独同意与不落库原则 |
| P0-9 | 承诺“按学校/班级灰度与 1 分钟一键回退”，但 8 张表里**没有 Feature Flag 表与路由规则持久化表** | `v2_0.md`、`8_mysql.md` | 新增 `ext_feature_flag` 与 `ext_llm_route_rule`，用 `scope_key='*'` 防 NULL 唯一索引失效 |
| P0-10 | `8_mysql.md` **14 项 DDL Bug**（见第五节）与 Flyway 体系冲突（手动 `DROP TABLE` 会破坏迁移历史） | `8_mysql.md` | 改写为 Flyway `V6` 规范，统一 `BIGINT`、`DATETIME(3)`、`utf8mb4_0900_ai_ci`、FK、CHECK、生成列唯一约束 |

### P1｜影响正确性、合规性与验收（强烈建议补齐）

| 编号 | 缺陷摘要 | 强化方案 |
| --- | --- | --- |
| P1-1 | 未遵循 **GB 45438-2025**（2025-09-01 施行）显式/隐式 AI 标识规范 | 界面显式标明“AI 生成参考建议（模型名/时间）”；导出文件嵌入元数据与校验哈希（隐式标识） |
| P1-2 | 报告/处方/营养/综评的“复核前是否可见”规则前后矛盾 | 制定四类业务**统一可见性门控矩阵**（见 V2.1 指导书第 3.3 节） |
| P1-3 | Function Calling 无 Tool 清单、只读限制、最大轮次与 Token 预算 | 限定仅 3–4 个只读确定性 Tool，最多 2 轮，禁任何写库 Tool，防死循环烧钱 |
| P1-4 | 熔断器缺 `HALF_OPEN` 半开探活、冷却时间、防抖回切规则 | 定义 `CLOSED → OPEN → HALF_OPEN → CLOSED` 完整参数与状态转换 |
| P1-5 | F8 冲突处理缺具体可编程校验清单与 SLA | 拆解为 6 类硬校验（数值/强弱/事实/违禁词与状态/营养与过敏原/Schema） |
| P1-6 | F2 处方状态机缺转移矩阵、乐观锁、`HIGH` 风险 DB 级兜底与成绩更正自动冻结联动 | 增 `CHECK` 兜底、完整转移矩阵、`lock_version`、成绩更正/撤回授权/新增红旗症状自动挂起 |
| P1-7 | F6 导出格式与依赖未定（前后端均无 PDF/DOCX 库） | 明确 V2.1 MVP 用浏览器打印规范 `@media print` 或服务端 OpenPDF/FreeMarker 导出（二选一立项确认），防剥离声明层 |
| P1-8 | 缺少 Token/成本计量与单用户/单班级限流配额 | 输出表增加 `prompt_tokens`/`completion_tokens`/`latency_ms`/`http_status`/`error_code`/`trace_id` 及限流策略 |
| P1-9 | `v2_0.md` 未定义 `actual_model_version` 采集方式（仅靠配置名） | 明确优先取 API 响应 JSON 的 `model` 字段并记录 `config_model_name` 对照 |
| P1-10 | `ai.md` 未锁定仓库既有约束（Session+CSRF、`{code,message,fieldErrors}`、设计令牌、懒加载、390px） | 在 V2.1 提示词中全部固化，禁止 AI 私自引入 JWT/JPA/独立前端风格 |

### P2｜工程效率、估算与体验完善

| 编号 | 缺陷摘要 | 强化方案 |
| --- | --- | --- |
| P2-1 | 工作量 95 人天 / 8 周假设至少 2.4 人全职，与实际仓库完成度及个人/小组规模不符；管理端前端 3 人天严重低估，调研 6 人天偏高 | 按“增量复用”重算：**MVP 28 人天**、**全量 52 人天**（含前后端/测试/文档） |
| P2-2 | 无可量化 NFR（延迟、并发、切换时间、缓存命中率、RTO、备份、移动适配） | V2.1 新增 NFR 指标表 |
| P2-3 | 验收用例缺具体输入与预期输出（只写原则性指标） | 新增 `T07`–`T18` 可执行验收用例（含 402/1302、SSRF、HIGH 风险兜底、高德图片失效、权限越权） |
| P2-4 | 缺“校内无高德 POI 或室内定位失败”降级流程、无障碍文本与键盘导航 | 默认校园坐标锚点 + 手动选择校区/关键字搜索 + 占位图清晰 `alt` |

---

## 五、`8_mysql.md` 14 项具体 SQL 缺陷逐条定位

1. **字符集排序规则不匹配**：`utf8mb4_unicode_ci` ≠ 仓库 `utf8mb4_0900_ai_ci`（跨表 JOIN 风险）。
2. **时间精度降级**：`DATETIME` ≠ 仓库 `DATETIME(3)`（并发审计乱序）。
3. **主键/外键类型不兼容**：`BIGINT UNSIGNED` ≠ 仓库 `BIGINT`（建外键必报 MySQL Error 3780）。
4. **零外键 + 零 CHECK 约束**：枚举、数值范围、状态合法性无数据库兜底。
5. **无单一默认模型唯一约束**：并发“设为默认”会产生多个 `is_default=1`。
6. **若用 CHECK 强绑 `is_default=1 → health_status='HEALTHY'`**（潜在误区）：会导致健康检查将默认模型标为 `UNHEALTHY` 时 UPDATE 失败（应在应用层控制“晋升默认”校验）。
7. **缺路由规则持久化表**：`ext_llm_switch_log` 有 `scope_type/scope_value`，却无表存储当前生效路由。
8. **缺灰度开关表**：承诺“按学校/班级灰度”，无 `ext_feature_flag` 表。
9. **缺健康筛查表**：F2 依赖筛查结果，无 `ext_health_screening` 表。
10. **缺高德查询级缓存表 & 空间/坐标字段不全**：`ext_venue_cache` 缺 `coord_system`、`city_code`、`photos_json`、`photo_source`、`photo_fail_reason`、`business_hours`、`tel`、`rating`、`idx_geo`，且缺 `ext_venue_query_cache`（距离随请求人坐标变化，不应塞进静态 POI 表）。
11. **`ext_llm_analysis_output` 字段不足且不可为空约束过僵**：缺 `test_revision`/`rule_set_id`/`subject_user_id`/`latency_ms`/`tokens`/`http_status`/`error_code`/`trace_id`/`source_type`/`is_current`/`expires_at`；纯规则回退时强制 `desensitized_input NOT NULL` 不合理。
12. **`ext_training_prescription` 缺高风险数据库级兜底约束**、缺 `lock_version`、`test_revision`、`screening_id`、`linked_plan_id`（对接 `growth_plans`）、`reviewed_role`、`valid_until`。
13. **`ext_venue_placeholder_cfg` 静态路径错误**：`/static/placeholders/*.png` 与仓库配置 `spring.web.resources.add-mappings: false` 冲突，应改为前端 `/placeholders/*.png`。
14. **回滚策略违背 Flyway**：注释中 `DROP TABLE` 手工执行会破坏 `flyway_schema_history`；应以 Feature Flag 秒级回退为主。

---

## 六、分期建议（避免过度设计）

| 阶段 | 建议范围 | 对应功能 | 建议人天（基于现有仓库增量） |
| --- | --- | --- | :---: |
| **Phase A（安全与底座 MVP）** | 修复 `/ai/model` 权限漏洞；`V6` 建表（Flag/Provider/RouteRule/SwitchLog/Output/Audit）；AES-GCM 加密托管；SSRF 校验；熔断三态（含 402/1302）；管理端模型控制台；GB 45438-2025 显隐式标识 | F9、F10、F6（基础）、F1/F8 增强 | 14 |
| **Phase B（业务安全增强）** | PAR-Q+/ACSM 筛查表与门控；FITT-VP 结构化草案对接 `growth_plans`；高风险 `REFERRAL_ONLY` 状态机；非医疗营养参考区间对接 `dishes/meal_offers`；分层报告导出 | F2、F3、F6（导出） | 14 |
| **Phase C（周边场所与体验）** | `LOCATION` 授权；高德 v5 适配层 + GCJ-02 转换 + 缓存表；前端图片三态组件与本地占位图 | F4、F5 | 10 |
| **Phase D（多源综评与联调）** | 心理/劳动接口契约与演示夹具（**确认真实数据源后再接生产**）；`T07`–`T18` 全量测试、灰度与纯规则回退演练、文档培训 | F7、全量回归与上线 | 14 |
| **合计（增量全量）** | — | F1–F10 + F11–F12 | **52** |

---

## 七、配套强化产物索引

- [02_任务指导书_V2.1增强版.md](file:///C:/Users/ASUS/.gemini/antigravity/brain/a10b5b9e-8c65-405b-baf0-09f9288d1ffd/02_任务指导书_V2.1增强版.md)
- [03_AI架构师开发指令词_V2.1增强版.md](file:///C:/Users/ASUS/.gemini/antigravity/brain/a10b5b9e-8c65-405b-baf0-09f9288d1ffd/03_AI架构师开发指令词_V2.1增强版.md)
- [04_增量数据库设计_V6增强版.md](file:///C:/Users/ASUS/.gemini/antigravity/brain/a10b5b9e-8c65-405b-baf0-09f9288d1ffd/04_增量数据库设计_V6增强版.md)
