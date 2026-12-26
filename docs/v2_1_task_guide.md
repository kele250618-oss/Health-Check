# 现有体质健康测试系统优化升级任务指导书（V2.1 仓库对齐增强版）

- **项目定位**：基于现有已交付系统（FitInsight V1–V5 + `growth` 综合提升模块）的**增量增强**（严禁推翻重构、严禁造平行轮子）
- **技术基线**：Java 17 / Spring Boot 3.3.5 / Spring Security（服务端会话 + HttpOnly Cookie + `X-XSRF-TOKEN`）/ MyBatis 3.0.4 / Flyway / MySQL 8.0（`utf8mb4_0900_ai_ci`、`DATETIME(3)`、`BIGINT`）/ Vue 3.5 + Vite 6 + TypeScript + Element Plus + ECharts
- **预估增量工作量**：**MVP 28 人天 / 全量 52 人天**（以单人到双人协作测算，建议周期 6–10 周；原 V2.0 的 95 人天未扣除仓库已完成部分）
- **主备模型**：DeepSeek API（主用，`deepseek-flash` / `deepseek-v4-pro`） / 智谱开放平台 API（备选，`glm-5.3-flash`）；均支持 OpenAI 兼容协议动态扩展
- **版本说明**：本文件强化并替代原 [v2_0.md](file:///c:/Users/ASUS/Desktop/Health%20Check/docs/v2_0.md)，全部条款已对齐仓库代码与 2025–2026 外部 API/法规标准。

---

## 1. 背景、定位与不可突破底线

系统目前已完成核心体测采集、CSV 预检幂等导入、国标/DEMO 可配置规则引擎、报告模板回退与 `growth` 综合提升模块（分用途授权、画像与目标模拟、课表排练、打卡调整、食堂菜品搭配、蛋白质/脂肪估算、周报复核、主备模型自动路由与内存热切换雏形）。本次 V2.1 升级目标是补齐**模型治理与持久化熔断、科学健康筛查门控、FITT-VP 训练参考方案、非医疗营养参考区间、高德 v5 周边场所与图片三态兜底、合规标识与报告导出、冲突统一拦截及多源综评契约**。

### 八项强制底线（原有 7 项 + 合规第 8 项）
1. **唯一事实源**：`tests`、`results` 实测数据不可被任何模型输出回写或修改；所有增量通过 `V6` Flyway 迁移与独立服务接入，**不修改已应用的 V1–V5 脚本**。
2. **规则定级边界**：评分、等级、加分、封顶、风险筛查等级、安全阈值、距离排序 **100% 由确定性规则引擎/代码计算**。注意：当前仓库无常模样本表，**百分位功能须在导入经校方确认的常模表后启用，严禁模型估算百分位**。
3. **显式 + 隐式 AI 标识（对齐 GB 45438-2025 与《人工智能生成合成内容标识办法》）**：文本/报告界面须显著标明含“AI 生成/合成”要素的显式标识（如“AI生成 · 参考建议，不替代实测与规则计算”）；导出文件（PDF/HTML/JSON）须嵌入隐式元数据（服务商、真实模型版本、Prompt 版本、生成时间、内容 SHA-256 摘要），禁止导出或转发环节剥离标识。
4. **安全门控（对齐 PAR-Q+ 与 ACSM 现代筛查算法）**：运动方案生成前须经健康筛查门控；出现已知心血管/代谢/肾脏疾病、警示症状（胸痛、晕厥、不明原因呼吸困难等）或拟开展高强度活动且未获许可的高风险（`HIGH`）个体，**数据库与代码双重硬约束仅输出转诊建议（`REFERRAL_ONLY`），严禁生成可执行处方，严禁普通教师强行审批通过**。
5. **非医疗与非诊断边界（对齐现有 `GrowthMealService` 底线）**：营养模块严禁生成**热量缺口、极端减重目标、增肌处方或补剂建议**；统一标注“参考建议，特殊健康状况以医嘱为准”。心理关联仅做相关性提示，不做疾病诊断。
6. **隐私、敏感信息与密钥安全（对齐 PIPL）**：
   - 体质指标、筛查症状、心理自评、位置信息均属敏感个人信息，须经 `growth_consents` **分用途单独同意**（扩展支持 `SCREENING` / `LOCATION` / `PSYCHOLOGY`）；撤回立即停用并清理派生缓存。
   - 外部模型载荷使用**字段级白名单 DTO 构造**（禁止传姓名、学号、联系方式、班级名、自由文本备注、精确经纬度、过敏原明细）；禁止将整份敏感自由文本写入审计表。
   - 模型 API Key 使用 **AES-256-GCM + 随机 IV** 加密存库（主密钥仅来自环境变量/KMS，带 `key_version` 支持轮换），管理端掩码回显；高德 Key 仅在后端托管并开启数字签名（`sig`）/限流；管理端连通性测试强制 **SSRF 防护**。
7. **权限收紧与向后兼容**：立即修复现有 `POST /api/v1/growth/ai/model` 权限漏洞（仅 `ADMIN` 可写，学生仅只读当前模式状态或禁用入口）；所有旧记录与关闭扩展开关时 100% 正常输出纯规则报告。
8. **可灰度与可秒级回退**：所有新能力受数据库级 `ext_feature_flag`（全局/校区/班级/业务）+ 环境变量总开关双重控制，异常时 10 秒内切换为纯规则模式，**禁止通过手动 `DROP TABLE` 回滚 Flyway 迁移**。

---

## 2. 现有系统复用映射（严禁重复造轮子）

| 能力域 | 必须复用的既有资产 | 本次 V2.1 新增部分 |
| --- | --- | --- |
| 认证/RBAC/会话 | `SecurityConfig`（HttpOnly Session + `X-XSRF-TOKEN`）、`users.role`（`STUDENT`/`TEACHER`/`ADMIN`）、`AccessService` | 收紧 `/api/v1/growth/ai/model` 为 `ADMIN`；新增路由/开关管理接口仅 `ADMIN`（如未来引入多校区多租户再扩展 `SUPER_ADMIN` 与学校绑定表） |
| 评分与历史对比 | `ScoringEngine`、`RuleValidationService`、`TestQueryService.compare`、`tests`/`results` | 不改动既有逻辑；仅通过只读适配器取当前已发布修订 |
| 报告与建议白名单 | `ReportGenerator`、`ReportOutputValidator`、`report_tips`、`reports` | 新增只读 Tool 调用编排、统一冲突拦截器、导出服务与 GB 45438-2025 标识 |
| 训练与打卡 | `exercise_templates`、`growth_plans`、`plan_sessions`、`session_logs`、`plan_adjustments` | 新增 `ext_health_screening`（PAR-Q+/ACSM）与 `ext_training_prescription`（FITT-VP 草案与转诊状态机，`linked_plan_id` 关联 `growth_plans`） |
| 食堂与营养 | `dishes`、`meal_offers`、`meal_selections`、`NutritionEstimator` | 新增 `ext_nutrition_advice`（非医疗一般参考区间 + 过敏原硬过滤后的可替换食物组合） |
| 模型适配器与路由 | `ReportModelClient`、`ConfigurableModelClient`、`ModelRouteRegistry` | 升级为 DB 持久化配置 + 滑动窗口熔断器（三态）+ 错误分类重试 + 路由规则表 + 切换审计日志 |
| 前端规范 | `main.css` 令牌、`StatePanel`、`@element-plus/icons-vue`、懒加载路由、390px 适配 | 延续既有“去 AI 味”视觉体系，不引入第二套 UI 库或图标库 |

---

## 3. 优化功能清单与严格边界（F1–F12 全量）

### 3.1 功能列表

| 编号 | 模块名称 | 核心建设内容 | 严格边界与新增约束 |
| :--- | :--- | :--- | :--- |
| **F1** | 大模型参考分析 | 基于白名单脱敏实测事实生成短板归因、报告解读、发展性参考描述；支持 `response_format=json_object` 与**受控只读 Function Calling**。 | Prompt 须含 `"json"` 且校验 `finish_reason`；仅允许只读 Tool（`getRuleThreshold`/`getComparableHistory`/`queryApprovedTips`），单次最多 2 轮，禁写库 Tool；显式+隐式 AI 标识。 |
| **F2** | 训练指南与 FITT-VP 草案 | 对接 PAR-Q+/ACSM 筛查门控，生成结构化 FITT-VP 处方草案（频率/强度/时间/类型/总量/进阶 ≤10%）；与 `growth_plans` 衔接。 | 需经 `ext_health_screening`；`HIGH` 风险由代码+DB `CHECK` 强制置 `REFERRAL_ONLY`（`fitt_vp_draft=NULL`），普通教师禁止强行放行；仅在 `APPROVED` 后才允许学生执行或导入 `growth_plans`。 |
| **F3** | 食物营养参考搭配 | 计算层依据身高、体重、BMI、年龄、性别、活动水平（体脂率可选）计算**一般维持/活动能量与宏量营养素参考区间**；生成层在区间内结合食堂菜品库输出可替换组合。 | **严禁热量缺口/减重/增肌处方/补剂**；缺失身高体重时提示补录或降级为食物组建议（禁止臆造默认值）；严格继承 `dishes` 过敏原硬过滤与信息不全排除策略。 |
| **F4** | 附近训练场所（高德 v5） | 后端调用高德 **Web 服务 API v5 `/v5/place/around`**，`show_fields=photos,business`；接入 WGS-84→GCJ-02 坐标转换与查询级/POI 级双层缓存。 | 距离与筛选 100% 由接口/Haversine 代码完成，不经模型；需 `LOCATION` 授权，**不落库学生实时位置**；室内定位失败支持校园默认锚点与手动选区；Key 仅存后端并配 `sig`/限流。 |
| **F5** | 场所图片三态与占位 | 按 POI 类型层级配置本地占位图（放 `frontend/public/placeholders/*.png`）；前端三态组件（骨架加载态/真实图态/占位图态），支持图片超时、跨域、`onerror`、HTTP 混合内容与防盗链回退。 | 真实图标注“图片来源：高德地图”；占位图标注“示意图/暂无图片”；不伪装实景、不改变距离排序；支持 `alt` 无障碍文本。 |
| **F6** | 报告分层、标识与导出 | 界面与导出严格区分“实测结果”“规则计算结果”“AI生成参考建议”三层；记录厂商、**响应体实际模型版本**、Prompt 版本、Schema 版本、Token、耗时、冲突与复核记录。 | 审计 Append-Only（可选哈希链防篡改）；**明确导出方案**（首选后端 FreeMarker+OpenPDF 或前端专用 `@media print` 受控 PDF）；导出必含显式声明与元数据隐式标识/校验哈希。 |
| **F7** | 综合素质评价对接 | 关联体测数据与**锻炼打卡（复用 `session_logs`）**、心理自评/劳动实践（**外部契约+可选演示夹具**）生成“发展性参考描述”。 | 须独立 `PSYCHOLOGY` 授权；未接入真实数据源时标“模拟/未接入”；教师仅看 ≥5 人聚合统计（小样本抑制）；禁诊断、禁负面标签、禁直接作为评奖评优结论。 |
| **F8** | 统一冲突处理与拦截机制 | 抽离 6 类可编程硬校验器（数值零误差、强弱排序、事实归属、违禁词与状态、营养区间与过敏原、严格 JSON Schema）；冲突自动落库并进入复核队列。 | 界面绝对以实测与规则为准；冲突建议不得进入执行态；支持“一次结构化纠错重试 → 仍失败则模板回退”可控开关。 |
| **F9** | 管理端模型接入管理 | DB 持久化多模型配置（DeepSeek/智谱等）、协议类型、Endpoint、模型名、能力开关（JSON/Tool）、`max_tokens`、超时/重试/熔断阈值、QPM/日 Token 配额、AES-256-GCM 加密托管与掩码回显、连通性测试。 | 仅 `ADMIN` RBAC + CSRF；**连通性测试强制 SSRF 防护**；编辑时留空密钥保持原值；未通过连通性测试禁止晋升为默认生效（应用层校验，不锁死后台健康探测写 `UNHEALTHY`）。 |
| **F10** | 熔断热切换与路由控制台 | 持久化路由规则表（`GLOBAL`/`SCHOOL`/`CLASS`/`BIZ`）；滑动窗口熔断三态（`CLOSED`/`OPEN`/`HALF_OPEN`）+ 错误分类（402/401/403/404 零重试秒切；429/1302/5xx 指数退避重试）+ 主模型恢复自动探活回切。 | 单次调用设**总超时预算（默认 ≤20s）**；切换不中断体测；全部切换写入 `ext_llm_switch_log`；主备全熔断时毫秒级回退纯规则模板；**替换原内存态 `ModelRouteRegistry` 无权限写接口**。 |
| **F11** | 灰度开关与回退中心（新增） | 基于 `ext_feature_flag` 管理各子功能灰度范围（全球/校区/班级/业务）及一键回退纯规则模式。 | 与环境变量总开关 `V2_EXT_ENABLED` 形成双保险；仅 `ADMIN` 可操作并留审计。 |
| **F12** | 健康筛查前置模块（新增） | 基于 PAR-Q+ 与 ACSM 逻辑的电子筛查问卷（含版本、有效期、红旗症状、规律运动史），输出 `LOW`/`MEDIUM`/`HIGH` 门控结论。 | 须 `SCREENING` 授权；学生中途上报红旗症状或 `session_logs` 上报不适时，自动触发关联活跃方案冻结/转 `REFERRAL_ONLY`。 |

### 3.2 四类业务“复核前可见性”统一门控矩阵（消除原文档矛盾）

| 业务类型 | 常规无冲突（已通过规则校验） | 触发冲突（`CONFLICT`） | `HIGH` 风险 |
| --- | --- | --- | --- |
| **报告解读**（`REPORT_EXPLAIN`） | 沿用现有机制：教师复核后学生可见（复核前仅见实测+规则分） | 拦截，学生仅见纯规则模板；教师复核队列处理 | 正常显示实测/规则与非医疗解读 |
| **FITT-VP 训练方案草案**（`PRESCRIPTION`） | `PENDING_REVIEW` 期间学生可见“待复核草案（不可执行）”；`APPROVED` 后可执行 | 拦截，不可激活；教师驳回或修订 | 立即终态 `REFERRAL_ONLY`，无处方内容，仅显示转诊/校医咨询建议 |
| **食物营养参考**（`NUTRITION`） | 校验通过后学生即时可见（含免责声明与过敏原提示）；不可越界 | 拦截并回退为食堂确定性食物组搭配 | 仅显示免责声明+一般膳食原则，不做能量计算 |
| **综合素质发展描述**（`QUALITY_EVAL`） | 教师/辅导员复核后发布，仅做相关性参考 | 拦截并回退模板，禁推送评价端 | 仅提示关注身心休息与线下支持资源 |

### 3.3 FITT-VP 处方状态机转移规则

- **允许转移**：
  - `DRAFT → PENDING_REVIEW`（规则校验通过且风险 ∈ `{LOW, MEDIUM}`）
  - `DRAFT → REFERRAL_ONLY`（`screening_level = HIGH`，系统强制终态，不可再转 `APPROVED`）
  - `PENDING_REVIEW → APPROVED`（教师/具有资质人员复核通过，乐观锁校验 `lock_version`）
  - `PENDING_REVIEW → REJECTED`（驳回并必填原因）
  - `PENDING_REVIEW → REFERRAL_ONLY`（复核人发现风险升级）
  - `APPROVED → FROZEN`（关联成绩修订发布、撤回授权、模板下架或筛查新增红旗症状）
  - `REJECTED` 如需重开，须基于新版本新建记录，**禁止原地改回 `APPROVED`**。

---

## 4. 技术架构与关键非功能指标（NFR）

### 4.1 四大适配层 + 两大基础治理层
- **LLM Router & Circuit Breaker Adapter**：统一 `ILLMProvider`（`invokeStructured`、`invokeWithTools`、`healthCheck`），内置**错误分类器**（`FATAL_NO_RETRY`: 401/402/403/404；`RETRYABLE`: 429/1302/5xx/连接超时；`QUOTA_EXCEEDED`: 1308/1310）、**滑动窗口熔断器**（`CLOSED`/`OPEN`/`HALF_OPEN`）、**总超时预算**、**白名单脱敏构造器**与**Token/并发限流器**。
- **Unified Conflict & Schema Validator**：统一执行 6 类硬校验并落库 `ext_ai_audit_log`。
- **Calc & Gate Adapter**：PAR-Q+/ACSM 门控判定、FITT-VP 规则边界校验、确定性营养参考区间计算（明确公式版本，如 Mifflin-St Jeor，缺失身高/体重/性别/年龄时拒绝编造）。
- **AMap v5 Adapter**：坐标转换（WGS-84→GCJ-02）、`/v5/place/around` 调用（`show_fields=photos,business`）、后端签名与限流、查询级+POI 级双缓存、图片探测与降级状态标记。
- **Feature Flag & Governance Service**：`ext_feature_flag` 动态读取（短 TTL 本地缓存 10s 内生效）+ `ext_llm_route_rule` 持久化路由。

### 4.2 非功能指标（NFR，可量化验收）

| 维度 | 目标指标 |
| --- | --- |
| 核心体测回归延迟 | P95 ≤ 300ms（零受外部模型/高德影响） |
| 熔断与热切换 | 主模型触发熔断后切流决策 ≤ 50ms；**402/401 致命错零重试**立即切备用 |
| 单次 AI 请求总预算 | 主 + 重试 + 备 ≤ 20s（异步报告任务走线程池，与 Tomcat 业务线程隔离） |
| 一键回退纯规则模式 | 切换 `ext_feature_flag` 后 ≤ 10s 全节点生效（无需重启） |
| 附近场所查询 | 缓存命中 P95 ≤ 200ms；高德实时请求超时 3s，失败降级最近缓存或空态提示 |
| 数据安全 | 外部载荷 PII 泄漏 = 0；日志中 API Key 原文命中 = 0；SSRF 测试用例拦截率 = 100% |
| 可用性与移动适配 | 页面覆盖 loading/empty/error/forbidden 四态；390px 视口无横向溢出；图片加载失败 100% 回退占位图（超时阈值 3s） |
| 限流与成本 | 默认单用户每日 AI 调用 ≤ 30 次、全校日 Token 配额可配置（超限平滑回退模板） |

---

## 5. 工作量估算（基于仓库增量重算）

| 阶段 | 核心任务 | 增量人天 |
| --- | --- | :---: |
| Phase A：底座与安全（MVP） | 修复 `/ai/model` 权限；`V6` 迁移；AES-GCM + SSRF；熔断三态与 402/1302 分类；管理端模型/开关/路由/日志页；GB 45438-2025 标识 | 14 |
| Phase B：筛查/处方/营养/导出 | `ext_health_screening`（PAR-Q+/ACSM）；FITT-VP 草案与状态机对接 `growth_plans`；营养参考区间对接食堂过敏原；统一冲突校验与复核台；分层报告导出 | 14 |
| Phase C：高德 v5 与三态图 | `LOCATION` 授权；高德 v5 + GCJ-02 适配与双层缓存；前端场所列表、图片三态组件与占位图资源 | 10 |
| Phase D：综评契约/测试/演练 | F7 契约与演示夹具；`T01`–`T18` 回归与专项测试；主备热切换/402/回退双演练；文档更新 | 14 |
| **合计（增量全量）** | *注：若仅先交付 Phase A + Phase B 为 **28 人天*** | **52** |

---

## 6. 必交交付物与扩展验收用例（T07–T18）

> 原 `T01`–`T06`（基础评分/缺项/幂等/越权/报告回退/并发发布）继续保持 100% 回归必过。

| 用例编号 | 测试场景 | 预期可观察结果 |
| --- | --- | --- |
| **T07** | 学生账号直接调用 `POST /api/v1/growth/ai/model` 或管理端模型配置/切换接口 | 一律返回 `403 FORBIDDEN`，路由与配置无变化 |
| **T08** | 主模型返回 **HTTP 402**（欠费）或 **401** | 零重试立即热切至智谱备用，`ext_llm_switch_log` 记录 `HOT_SWAP`；响应标记 `is_fallback_switch=1` 且 `actual_model_version` 为真实返回版本 |
| **T09** | 主模型模拟智谱 **HTTP 429 / 1302** 与 `503` 达到熔断阈值 | 指数退避重试后打开熔断器（`OPEN`），后续请求直走备用；冷却期满进入 `HALF_OPEN` 探活，成功达标记录 `RECOVER` |
| **T10** | 双模型均故障或关闭 `ext_feature_flag` | ≤ 10s 回退纯规则模板，核心体测 P95 不恶化，报告无 500 错误 |
| **T11** | 管理端连通性测试填入 `http://127.0.0.1:8080` / `http://169.254.169.254` / `file://` | 全部被 SSRF 校验拒绝（`422`），不发起真实网络请求 |
| **T12** | 管理端新建模型配置，未通过连通测试即勾选设为默认 | 应用层拒绝（`422`）；已默认模型后续被探测为 `UNHEALTHY` 时允许更新状态且不报错 |
| **T13** | 并发将模型 A 与 B 设为默认 | 生成列唯一索引保证库内有且仅有一个 `is_default=1`（另一次 `409` 或事务串行覆盖） |
| **T14** | `screening_level = HIGH`（如勾胸痛/晕厥）尝试生成处方，或教师强行调用 `APPROVE` | 强置 `REFERRAL_ONLY`、`fitt_vp_draft=NULL`；直接 SQL 尝试插 `HIGH + APPROVED` 被 CHECK 约束拒绝；教师放行返回 `409/422` |
| **T15** | 营养模型输出包含学生声明的过敏原、超能量区间 10% 或含“减重/热量缺口”词 | 被冲突拦截器拦截，落库 `ext_ai_audit_log`，回退食堂确定性食物组推荐 |
| **T16** | 学生未授 `LOCATION` 访问周边场所 / 授权后高德返回无图、403 防盗链、超时图片 | 未授权 `403 CONSENT_REQUIRED`；授权后图片 100% 回退对应 POI 本地占位图并标“示意图/暂无图片”；距离排序不变；库中无学生实时经纬度 |
| **T17** | 报告导出与页面检验（GB 45438-2025） | 含三层区分及显著“AI 生成”显式标识；导出产物含模型/Prompt/时间/SHA-256 隐式元数据 |
| **T18** | 脱敏与密钥泄露扫描 | 抓取外部模型 HTTP 请求体不含姓名/学号/身份证/自由文本；日志与接口响应中 API Key 原文命中为 0 |

---

## 7. 待校方/业务方确认清单（未确认前禁编造正式规则）

1. **正式体测标准与常模**：是否导入《国家学生体质健康标准（2014 修订）》及补充规则？是否有百分位常模？
2. **身体形态与性别/年龄数据源**：是否新增身高/体重/体脂率/性别/出生年月测试项或档案表？
3. **学校维度需求**：本系统仅单校多班部署，还是需要跨校多租户隔离（影响是否建 `ext_school` 与 `SUPER_ADMIN`）？
4. **处方复核资质**：学校是否允许普通体育教师复核 `MEDIUM` 草案，还是需指定校医/运动处方师角色？
5. **报告导出格式**：采用前端 `@media print` 浏览器导出 PDF，还是后端引入 OpenPDF 生成带数字摘要的 PDF 文件？
6. **高德 Key 与数据合规**：是否已有企业/个人认证高德 Web 服务 Key（注意 QPS 与配额）？校内场馆是否需要手动补充自建 POI？
7. **综合素质评价数据源**：心理自评与劳动实践系统是否提供真实接口？无接口时是否仅做契约与虚构演示？

---

## 8. 当前已落地基线与下一阶段指挥清单（2026-12-25 更新）

### 8.1 已完成基线（AI 编码前请勿重复开发）
- **数据库**：`V1`–`V5`（核心 + `growth` 模块）及 `V6__ext_v2_schema.sql` / `V7__ext_v2_placeholder_seed.sql`（现行 **8 张 `ext_` 表**，Flyway 版本 `v7`）。
- **后端 `com.healthcheck.ext`**：
  - 8 个实体与 Mapper、`ILLMProvider`（DeepSeek/智谱/通用 OpenAI 兼容）、AES-256-GCM 密钥托管、滑动窗口熔断器、`ExtLlmRouterService`（GLOBAL/CLASS/BIZ 路由与 `HOT_SWAP`/`RECOVER` 日志）、`ExtAdminService` / `ExtAdminController`（仅 `ADMIN` 超管白名单）；
  - `ExtEndpointGuard`（生产默认强制 HTTPS、禁内网/回环/云元数据 `169.254.169.254`、禁重定向）与智谱 `1308`/`1310` `QUOTA_EXCEEDED` 零重试分类；
  - `GrowthCommonController` 中 `POST /api/v1/growth/ai/model` 已收紧为仅 `ADMIN` 可写并记审计；
  - `ExtDesensitizationGateway`、`ExtConflictDetector`、`ExtFittVpValidator`、`ExtTrainingService`、`ExtNutritionService`、`ExtAnalysisService`、`AmapClient`、`AmapVenueService`。
- **前端**：6 个扩展页（`StudentExtReport` / `StudentExtTraining` / `StudentExtNutrition` / `StudentExtVenues` / `TeacherExtPrescriptions` / `AdminExtModelConsole`）、`VenueImage.vue`（3 秒超时回退、“图片来源：高德地图”、“示意图/暂无图片”）、`StudentExtReport.vue` 打印/导出 PDF 按钮。
- **验证基线**：后端 `mvnw.cmd -B test` **113/113 通过**；前端 `typecheck` / `vitest` **27/27** / `build` 通过；实时 HTTP 冒烟（`403`/`422`）通过。

### 8.2 剩余待实现清单（供下一位 AI 编码助手按序推进）
1. **Task A（高德 v5 与坐标隐私强化）**：将 `AmapClient` 迁至高德 **v5 `/v5/place/around`**（`show_fields=photos,business`），补 WGS-84 → GCJ-02 坐标转换与 `LOCATION` 授权门控；无真实 `AMAP_WEB_KEY` 时保留可切换 Mock 演示并显式标注。
2. **Task B（GB 45438-2025 导出隐式元数据 + 打印样式收口）**：在 `StudentExtReport.vue` 补 `@media print` 隐藏 `.no-print` 元素并确保打印页脚含模型名、Prompt 版本、生成时间与校验摘要；在 CSV/报告导出响应头或尾部写入隐式元数据。
3. **Task C（PAR-Q+/ACSM 独立筛查与红旗联动）**：评估在现有 `ext_training_prescription` 旁增补独立 `V8` 迁移（`ext_health_screening` + `ext_feature_flag` 动态灰度表），支持筛查有效期与中途不适自动冻结活跃方案。
4. **Task D（干净演示库 E2E 全量验收）**：重建/初始化干净演示库 `health_check`，完整跑通 `tests/e2e/growth_flow.mjs` 与新增扩展页冒烟，将真实结果写入 `docs/progress.md`。
