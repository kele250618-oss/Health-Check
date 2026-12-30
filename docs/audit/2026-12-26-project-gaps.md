# 项目级未完成功能盘点：G1–G20 对照当前仓库

> **历史审计快照（2026-12-27 H-03 注）**：本文为 2026-12-26 只读审计记录，其中 147/83、V13/38 等为当时基线；冻结时点 `bcbde21`（2026-12-27 02:18:06；非最终工作区冻结，post-freeze 待 H-04c（H-04c 审计：post-freeze 工作区前端 32/138、品牌 FitInsight、H-02 证据为更名前旧品牌截图/日志、性能 469.009 ms 含并行负载，不作冻结基线））基线见 `docs/需求实现文档.md` §1（V14/39 表、17 类 155 项、29 文件 124 项、`browser_flow` 25/25、00:53 独立日志 p95 398.5 ms；329.9 历史）。
>
> 审计日期：2026-12-26  
> 性质：只读核查，供 lead 整合 `项目未完成功能与需求实现总览`；不修改业务代码、迁移、演示数据或既有文档。  
> 基准：当前仓库 `README`、`docs/progress.md` 第 24/30/31/32 节、`docs/FR-06_未完成功能需求与验收.md`、`docs/论文图形集.md`、`docs/可行性研究与同类系统功能差距分析.md`、V1–V13 迁移与当前 Java/Vue 代码。  
> 说明：测试数字引用仓库最近记录（后端 147、前端 20 文件/83 项），本轮未重跑；测试类数量为静态清点。

---

## 0. 当前基线（先校正旧数字）

| 项目 | 当前值 | 证据 |
| --- | --- | --- |
| 迁移/表 | V1–V13，38 张表 | [论文图形集](论文图形集.md#L37)、[FR-06](FR-06_未完成功能需求与验收.md#L60) |
| 国标规则 | `GB_2014 v1`：8 个分组（UG1~UG4 × 男/女）、1004 条规则；每组 7 类计分项；同时保留 2 项 DEMO | [V11](../backend/src/main/resources/db/migration/V11__national_standard_rule_set.sql#L1-L33)、[progress](progress.md#L769-L799)、[README](../README.md#L188) |
| 测试 | 后端 147 项/16 个测试类（另 `AnalyticsPerformanceBenchmark` 不进入默认 test）；前端 20 文件/83 项 | [README](../README.md#L152-L155)、[FR-06](FR-06_未完成功能需求与验收.md#L55-L61) |
| 页面/论文图 | 36 个 `.vue` 视图（34 个业务视图）；论文图已产出 5 张 | `frontend/src/views`、[论文图形集](论文图形集.md#L3-L13) |
| 统计与性能 | FR-06 阶段 0/1/2 核心已落地；5,000 人/10,000 条最差 p95 329.9 ms | [FR-06](FR-06_未完成功能需求与验收.md#L42-L61)、[progress](progress.md#L946-L977) |
| 高德 | `GAODE_API_KEY` 已接入，`amapConfigured=true`，真实返回 12 条 POI、8 张实景图 | [progress](progress.md#L979-L985) |
| 真实模型 | 智谱 `glm-5.3-flash` 可用；DeepSeek 仍 HTTP 402 停用；真实双通道切换未受控验证 | [README](../README.md#L187)、[progress](progress.md#L662-L705) |
| 研究验证 | 30 组人工核算、20 份 A/B 盲评均未执行 | [README](../README.md#L187)、[report-comparison-plan](report-comparison-plan.md#L1-L5) |

**核心判断**：`G1`（GB_2014）和 `G9`（FR-06 统计核心）已经落地，GAODE 配置也已解决，**不能再作为“未完成功能”重复列账**。当前真正的 P0 是“研究验证未做 + 报告复核/历史复算口径未收口 + 模板治理口径冲突”；P1 是试点/生产前的安全、封存、治理与验收补齐。

---

## 1. G1–G20 当前状态

状态口径：**已解决**（代码/数据/配置已落地，可直接演示或测试）、**部分**（主链路可用但关键边界未闭环）、**未解决**、**口径变更**（代码未改，需求/验收口径已决定调整）、**明确不做**。

| 编号 | 主题 | 状态 | 当前事实与关键证据 | 影响 |
| --- | --- | --- | --- | --- |
| G1 | 国标正式评分与全项目数据模型 | **已解决（代码/数据）** | V11 已启用 `GB_2014`：8 分组、1004 条规则、BMI 派生、性别/年级、负值/零值、加分/封顶/等级；`NationalStandardIntegrationTest` 8 项；`DEMO_2024` 仍保留 2 项且无等级。校方正式确认/采用范围是 R09 决策，不是代码未完成。[V11](../backend/src/main/resources/db/migration/V11__national_standard_rule_set.sql#L1-L33)、[progress](progress.md#L769-L799)、[README](../README.md#L188) | 论文可写“已内置 GB_2014 并完成链路验证”，不能写“校方已正式确认”。 |
| G2 | 30 组人工核算 | **未解决** | 只有 `NationalStandardIntegrationTest` 8 项、`ScoringEngineTest` 9 项及接口测试；无 30 组人工核算表、无 30 组独立脚本、无双人签核；`scripts/` 无相关产物。[growth-baseline](growth-baseline.md#L122)、[progress](progress.md#L784-L799) | 不能证明“算分与人工复算 100% 一致”；自动化测试不能替代人工签核。 |
| G3 | 20 份虚构档案 + 双评阅盲评 | **未解决** | 无 20 份 A/B 评阅结果、无评阅者记录、无均值/分歧/事实错误/回退率统计；[report-comparison-plan](report-comparison-plan.md#L1-L5) 第 3 行仍写“未配置外部模型/MODEL_EXTERNAL_ENABLED=false”，与当前智谱可用、DeepSeek 402 不一致。[README](../README.md#L187) | 研究内容 03 的核心实证缺失；只能讲机制，不能讲“模型报告更好”。 |
| G4 | 口径统一 + AI 报告复核门控 | **部分** | 测试数/迁移/README 主表已更新；但[开题报告](<../开题报告/阳光学院本科毕业论文（设计）开题报告-基于大模型的体质健康测试系统设计与实现.docx>)仍写 JWT；扩展报告 `REPORT_EXPLAIN`/综评 `QUALITY_EVAL` 仍即时可见、无教师复核队列；`CONFLICT` 仍展示 AI 文本并加提示；30 组/20 份未做；README 35/98 仍写 V1–V5、55 仍写旧 E2E、78 与 14 对“学生可切模型”的权限表述冲突。[ExtAnalysisService](../backend/src/main/java/com/healthcheck/ext/service/ExtAnalysisService.java#L94-L156)、[StudentExtReport](../frontend/src/views/student/StudentExtReport.vue#L349-L351)、[需求分析](需求分析.md#L126)、[README](../README.md#L14)、[README](../README.md#L35-L98) | 答辩若说“所有 AI 内容经教师复核/冲突回退”，会被代码和页面直接反驳。 |
| G5 | 国家/省级上报与国标导出 | **未解决** | 无国标上报表单、字段映射、校验或导出；只有名单 CSV、分层报告 CSV/打印和浏览器打印；无 Excel/Word 批量报表。[ExtAnalysisController](../backend/src/main/java/com/healthcheck/ext/controller/ExtAnalysisController.java#L53-L108)、[README](../README.md#L16) | 不能直接用于学校年度上报，只能做校内台账。 |
| G6 | 缓测、免测材料、补测申请与次数 | **部分** | 免测有申请/审核，但无材料附件、无“暂缓/缓测”；补测只有 `tests.attempt_type=MAKEUP` 由教师创建，无学生补测报名、审批、每学年一次限制。[V1](../backend/src/main/resources/db/migration/V1__core_schema.sql#L137)、[V1](../backend/src/main/resources/db/migration/V1__core_schema.sql#L216-L237)、[TestService](../backend/src/main/java/com/healthcheck/service/TestService.java#L69)、[progress](progress.md#L797-L799) | 因病/因伤学生流程不完整；真实试点前需补。 |
| G7 | 成绩确认/公示/申诉 | **未解决** | 学生端只有成绩/对比/趋势/免测；无确认、公示期、申诉或复核申请；发布后只能教师发起修订。[StudentController](../backend/src/main/java/com/healthcheck/controller/StudentController.java#L23-L48)、[TestService](../backend/src/main/java/com/healthcheck/service/TestService.java#L359-L380) | 成绩争议仍靠线下；不是答辩必需，但试点体验缺口。 |
| G8 | 通知/待办/微信/短信 | **未解决** | V1–V13 无消息/通知表，无通知接口或待办中心；审批、发布、免测、补测、复核均靠主动查看。 | 教师漏审、学生不知道进度；试点运营成本高。 |
| G9 | 统计分析与报表导出 | **已解决（核心）** | FR-06 已落地教师批次看板、管理员全局分析、KPI/等级/分数段/单项/数据质量、CSV/PNG/打印、统计审计、5,000 人性能基准；A13–A16 有证据。**增量未做**：跨批次/学期趋势（R04）、教师多班比较（R05）、管理员性别维度（R06）、模型质量按模型/失败原因细分（R07）、ECharts 按需引入（R10）；A17 的完整浏览器/无障碍/灰度/物理打印仍部分未验；无 Excel/Word 批量报表。[FR-06](FR-06_未完成功能需求与验收.md#L42-L87)、[FR-06 A13–A17](FR-06_未完成功能需求与验收.md#L477-L485)、[README](../README.md#L16)、[README](../README.md#L191)、[progress](progress.md#L946-L977) | 不能再写“无统计分析”；但也不能写“A17 全部完成/跨学期趋势已实现”。 |
| G10 | 提交最终日期/落库封存/纠错审批 | **未解决** | `batches` 仍只有 OPEN/CLOSED；无 `finalSubmitDeadline`、落库版本、纠错申请/审批表或接口；教师仍可直接修订已发布成绩。[progress](progress.md#L797-L799)、[TestService](../backend/src/main/java/com/healthcheck/service/TestService.java#L359-L380) | 若按需求分析 3.3.2 验收，直接不通过；需明确列为后续规划或补齐。 |
| G11 | 教师教案/训练模板审核方向 | **口径变更** | V2.2 已选择“保留代码角色：管理员录入提交 → 教师审核/下架，仅改文档”；README/代码已按此口径，但 `需求分析` 153/171 仍写“教师编写教案/提交 → 管理员审核”，答辩材料也未完全统一；无独立“教案”表/页面。[V2.2](v2_2_dict_and_entry_task_guide.md#L11-L15)、[需求分析](需求分析.md#L153-L171)、[README](../README.md#L17)、[GrowthTemplateService](../backend/src/main/java/com/healthcheck/growth/service/GrowthTemplateService.java#L26)、[progress](progress.md#L797-L799) | 答辩前必须选定一个口径；若按 V2.2，改文档即可；若按旧需求，需改代码 4–6 人天；教案是否保留需明确。 |
| G12 | 双轨模型治理 + Token/成本/配额/限流 | **部分** | 扩展层已具备 DB 多渠道、AES-GCM、SSRF、探针、默认渠道、GLOBAL/CLASS/BIZ 路由、熔断/热切换、日志；但基础报告/周报/营养估算仍走 `MODEL_*` + 内存 `ModelRouteRegistry`，管理端控制台只管扩展层；无 Token/成本、QPM/日配额、单用户限流；灰度开关仅 API 无管理台 UI；主模型恢复需手工 probe。[ReportGenerator](../backend/src/main/java/com/healthcheck/report/ReportGenerator.java#L36-L57)、[GrowthCommonController](../backend/src/main/java/com/healthcheck/growth/controller/GrowthCommonController.java#L66-L96)、[ExtLlmRouterService](../backend/src/main/java/com/healthcheck/ext/service/ExtLlmRouterService.java#L35-L57)、[V6](../backend/src/main/resources/db/migration/V6__ext_v2_schema.sql#L12-L51)、[application.yml](../backend/src/main/resources/application.yml#L107) | 不能笼统说“统一模型治理”；管理端切模型只影响部分 AI。 |
| G13 | 隐私合规与 AI 文件隐式标识 | **部分** | 有 4 类成长同意/撤回、AI 显式标识、内容 SHA-256、CSV/打印页标识；但无隐私政策/用户协议、无账号注销/个人信息导出、无保留期限/TTL、无文件级元数据隐式标识；`EXT_CRYPTO_KEY` 未设置时使用开发默认密钥；健康数据未做字段级加密。[GrowthLabels](../backend/src/main/java/com/healthcheck/growth/service/GrowthLabels.java#L19-L23)、[ExtCryptoService](../backend/src/main/java/com/healthcheck/ext/service/ExtCryptoService.java#L25-L37)、[ExtAnalysisService](../backend/src/main/java/com/healthcheck/ext/service/ExtAnalysisService.java#L237-L253)、[ExtAnalysisController](../backend/src/main/java/com/healthcheck/ext/controller/ExtAnalysisController.java#L53-L108) | 演示虚构数据风险低；不能声称“完全合规/可直接上线”。 |
| G14 | 真实双渠道、模型质量与成本验证 | **部分** | 智谱真实链路已通；DeepSeek 402 停用；真实双渠道互切、真实外部熔断/恢复未受控演练；无 Token/成本、无人工质量评估、无压测；扩展总预算默认 55 s，仍高于 NFR ≤20 s。[README](../README.md#L187)、[progress](progress.md#L662-L705)、[application.yml](../backend/src/main/resources/application.yml#L107)、[task guide](v2_1_task_guide.md#L98-L105) | 可说“智谱真实可用、Mock 覆盖容灾”；不能说“真实双渠道容灾已验收”。 |
| G15 | 可用性/试点验证 | **未解决** | 无学生/教师访谈、任务测试、SUS/理解度测试；仅有 E2E、390px 视口与定向 smoke；未验证真机/跨浏览器/物理打印。 | “学生看得懂/教师愿意用”缺少用户证据；不是代码缺口。 |
| G16 | 运维/监控/备份/CI/负载/安全 | **部分** | 有 Nginx/systemd 示例与部署文档；未在真实服务器执行；无监控/告警/集中日志/自动备份/恢复演练/CI/压测/渗透；部署示例不等于生产运维。[README](../README.md#L193) | 仅适合教学演示；生产试点需补运维与备份。 |
| G17 | 同意/筛查门控与高风险联动 | **部分** | V10 允许 `SCREENING`/`PSYCHOLOGY` 等 6 类，但 `GrowthLabels` 仍只有 4 类，这两类无法授权/展示；`requirePurposeConsent` 仅 LOCATION 调用；HIGH 只撤回 `ext_training_prescription`，不冻结 `growth_plans`；ext 处方无 `linked_plan_id`/`FROZEN`。[V10](../backend/src/main/resources/db/migration/V10__ext_consent_purposes.sql#L8-L9)、[GrowthLabels](../backend/src/main/java/com/healthcheck/growth/service/GrowthLabels.java#L19-L23)、[AmapVenueService](../backend/src/main/java/com/healthcheck/ext/service/AmapVenueService.java#L75)、[ExtTrainingService](../backend/src/main/java/com/healthcheck/ext/service/ExtTrainingService.java#L112-L125)、[V6](../backend/src/main/resources/db/migration/V6__ext_v2_schema.sql#L153-L156) | 高风险学生可能仍有生效的 growth 计划；若声称“全流程安全闭环/可试点”，按 P0 处理。 |
| G18 | 综评自由文本外发并落库 | **未解决** | `evaluateQuality` 把心理自评/劳动概述拼入 `qualityInputs` 发模型，并全量写入 `ext_llm_analysis_output.desensitized_input` 和审计副本；无 `PSYCHOLOGY` 单独授权、无 TTL/清理。[ExtAnalysisService](../backend/src/main/java/com/healthcheck/ext/service/ExtAnalysisService.java#L275-L329)、[V6](../backend/src/main/resources/db/migration/V6__ext_v2_schema.sql#L85)、[V6](../backend/src/main/resources/db/migration/V6__ext_v2_schema.sql#L110) | 与“不落敏感自由文本/输入只含编码得分”的表述冲突；真实数据/对外提供前必须处理。 |
| G19 | 按新版本对历史原始值复算并留痕 | **未解决** | 测试绑定 `rule_set_id`，规则只能 clone 新版本；无“按新版本复算并留存”表/接口/页面；历史对比仅同分组、同规则版本。[RuleSetService](../backend/src/main/java/com/healthcheck/service/RuleSetService.java#L156-L190)、[README](../README.md#L15) | 若论文/PPT 写“历史可复算”属过度表述；需实现或改口径。 |
| G20 | 演示账号/默认凭据/生产安全基线 | **未解决（生产）** | 登录仍接受已知内置演示账号；`APP_DEMO_ENABLED=false` 只影响演示账号列表接口，不阻止已知账号登录；示例配置仍为 `APP_DEMO_ENABLED=true`、`APP_COOKIE_SECURE=false`；无登录限流/锁定/MFA。[AuthService](../backend/src/main/java/com/healthcheck/service/AuthService.java#L36-L38)、[AuthService](../backend/src/main/java/com/healthcheck/service/AuthService.java#L95-L102)、[.env.example](../.env.example#L38-L39) | 演示可保留；生产前必须改密/禁用演示账号、HTTPS/安全 Cookie、独立密钥、登录限流。 |

---

## 2. 仍未完成清单（按优先级）

### P0：答辩/论文前必须闭环或收口

| 项 | 为什么是 P0 | 建议动作 | 参考估算 |
| --- | --- | --- | --- |
| G2 30 组人工核算 | 开题/PPT/任务书明确承诺；自动化测试不能替代人工签核 | 用 `GB_2014` 覆盖 8 分组/边界/加分/封顶 + `DEMO` 边界；30 组表格，双人核对并签核；结果写 evidence；不把 30 组写成“已做” | 2–3 人天 |
| G3 20 份 A/B 盲评 | 研究内容 03 的核心实证缺失；直接决定“模型报告是否更好”的结论 | 先更新 `report-comparison-plan` 的环境与实验对象；固定规则版本、20 份虚构档案、2 名评阅者、1–5 分；保留回退/事实错误统计；写结果文档 | 3–5 人天 |
| G4 报告复核门控与口径 | 需求写“AI 输出人工复核”；实际 ext 报告/综评即时可见、CONFLICT 仍展示 | 二选一：①补教师复核/冲突回退/复核队列；②明确“扩展解读为发布后辅助参考，基础报告/处方/周报有复核”，同步改需求/README/答辩。同时统一 JWT、30 组、20 份、README 旧行 | 口径 1–2 人天；门控 2–4 人天 |
| G19 历史复算 | 开题/PPT 列为卖点；当前无实现 | 要么补“按新版本复算并留痕”的表/接口/页面；要么从开题/PPT/论文中删去“可复算”，改为“原版本回看 + 同版本对比” | 3–5 人天；或 0.5 人天改口径 |
| G11 模板/教案口径 | 需求与代码角色相反；答辩必被问 | 建议采纳 V2.2：管理员录入→教师审核；统一改 `需求分析`/README/答辩；独立“教案”若不再做，明确删除或列后续。若坚持旧需求，改代码 4–6 人天 | 1–2 人天文档；或 4–6 人天代码 |
| G17/G18（条件 P0） | 若答辩/试点声称“全流程安全/合规”，当前有实质缺口 | 若只做演示：明确“虚构数据 + 非生产”；若进入试点：开放 SCREENING/PSYCHOLOGY 同意、HIGH 冻结 growth 计划、综评自由文本最小化/不落库/设 TTL | 5–9 人天 |

> 说明：G1/G9 已解决，不再列入 P0；G17/G18 只在“声称全流程安全/合规或进入试点”时按 P0 处理，若仅做演示则归 P1；G20 是**生产 P0**、答辩/演示可保留，故放在 P1。

### P1：进入校内试点/验收前补齐

| 项 | 现状要点 | 建议 |
| --- | --- | --- |
| G5 国家/省级上报 | 无国标上报模板/校验/导出 | 试点前先做“国标上报 CSV/Excel + 字段校验”，不追求对接官方平台 |
| G6 缓测/免测材料/补测申请 | 免测无附件、无缓测、补测仅教师创建 | 至少补缓测/补测申请与审批；每学年一次规则需确认 |
| G10 提交最终日期/落库/纠错 | 无 deadline/封存/纠错审批 | 若按需求验收，必须补；否则把 `需求分析` 3.3.2 标为“后续规划” |
| G12 双轨模型治理 | 核心/成长与 ext 两套；无 Token/配额；灰度仅 API | 试点前至少统一“默认模型/审计/开关”口径；不一定要合并代码 |
| G13 隐私合规 | 无隐私政策/删除/TTL/文件元数据；默认开发密钥 | 试点/真实数据前补最小合规；演示阶段如实说明边界 |
| G14 真实双渠道/成本 | 仅智谱真实可用；无真实互切/压测 | 充值 DeepSeek 后复测；做真实双渠道切换/熔断演练；记录成本 |
| G20 生产安全 | 默认演示账号、示例 Cookie 配置 | 生产前禁用/改密、HTTPS、安全 Cookie、独立 `EXT_CRYPTO_KEY`、登录限流 |
| FR-06 R01/R02/R03 | 无永久 `analytics_flow.mjs`；完整 `browser_flow`、键盘/读屏/灰度/物理打印未闭环；教师导出测试缺 | 补可重复 E2E、A17 验收证据、教师导出测试 |
| FR-06 R08/R09 | 小样本阈值/审计规程、正式规则名称/采用范围未获书面确认 | 形式化确认；未确认前不写“校方正式采用” |
| FR-06 R11 | `test-record` 未补 A13–A17 对照 | 随 A17 收口更新 |
| W5 论文材料 | 已有 5 张图；核心 ER、部署/证据图、数字统一、答辩材料未完成 | 代码/测试数字冻结后统一；不要把设计原型写成已实现截图 |

### P2：可后续/视试点范围决定

| 项 | 说明 |
| --- | --- |
| G7 成绩确认/申诉 | 试点体验与争议处理；不影响答辩核心主张 |
| G8 通知/待办/微信/短信 | 运营体验；可用主动查看过渡 |
| G15 可用性/用户研究 | 访谈/任务测试/SUS；有助“学生看得懂”，非代码功能 |
| G16 运维/监控/备份/CI/压测 | 生产化工作；教学演示不要求 |
| FR-06 R04 跨批次/学期趋势 | 当前最大增量功能；需先确认指标与口径；不做也可 |
| FR-06 R05 教师多班比较 | 可选；不排名前提下展示 |
| FR-06 R06 性别维度 | 需学校确认隐私边界；未设置性别单列 |
| FR-06 R07 模型质量细分 | 按服务商/模型/失败原因聚合；当前只有状态/事件计数 |
| FR-06 R10 ECharts 按需引入 | 当前全量约 1.04 MB；工程优化 |
| N9 固定推荐 vs 约束推荐对照 | 成长任务书 P6；如果论文聚焦报告对比，可后置 |

**明确不做/范围选择**：N1 现场采集硬件/人脸/自动计时、N2 预约/排考/检录、N3 原生 App/小程序、N4 可穿戴/心率/睡眠、N5 视频课程/社区排行、N6 多租户/多校区、N11 家长端/支付/广告等，按既有范围边界处理，不再列为“缺陷”；N7–N10 为后续集成/当前降级/可选，不作为答辩必需项。

---

## 3. 已过时/需改口径的旧结论

1. **G1 国标**：旧结论“只有 DEMO 两项、无性别/年级、无 BMI、负值无法录”已过时。当前 `GB_2014 v1` 已启用（8 分组/1004 规则/7 类计分项），有 `sex/grade`、`allow_non_positive`、BMI 派生、加分/封顶/等级；`NationalStandardIntegrationTest` 8 项。应统一表述为“**已内置 GB_2014 并完成链路/自动化验证；校方正式确认/采用范围仍待 R09**”。注意“8”是**8 个分组**，不是 8 个项目；每组 7 类计分项。[V11](../backend/src/main/resources/db/migration/V11__national_standard_rule_set.sql#L1-L33)、[progress](progress.md#L769-L799)、[README](../README.md#L188)
2. **G9 统计**：旧结论“只有计数/个人图，无班级/年级分布、及格率/优秀率”已过时。FR-06 已落地教师批次看板、管理员全局分析、等级/分数段/单项指标、CSV/PNG/打印、统计审计与 5,000 人性能基准；A13–A16 有证据。剩余的是 R04–R07、R10、A17 的 R01–R03 与 R11，不应再把“统计分析”整块写成未实现。[FR-06](FR-06_未完成功能需求与验收.md#L42-L87)、[progress](progress.md#L946-L977)、[README](../README.md#L16)
3. **GAODE 配置**：`progress` 早期记录（如 14.3/14.4/15.3/17.2）中的“未配置 Key/`amapConfigured=false`”是历史状态；第 31 节已通过 `GAODE_API_KEY` 修复，`amapConfigured=true`，真实返回 12 条 POI、8 张实景图。当前不要再写“高德未配置”，只需注明“依赖运行环境变量，演示环境已配置”。[progress](progress.md#L979-L985)
4. **G3 对比方案环境**：`report-comparison-plan` 第 3 行仍写“无可用外部模型/`MODEL_EXTERNAL_ENABLED=false`”；当前智谱真实可用、DeepSeek 402。应改为“智谱真实链路可用；DeepSeek 因 402 停用；20 份 A/B 盲评仍未执行”。[report-comparison-plan](report-comparison-plan.md#L3)、[README](../README.md#L187)
5. **G11 模板治理**：`需求分析` 仍写“教师编写教案→管理员审核”；V2.2 已选择“管理员录入提交→教师审核/下架、仅改文档”，README/代码已按 V2.2。当前是**口径变更待统一**，不是简单“未实现”；但独立“教案”对象确实没有，需明确保留还是删除。[V2.2](v2_2_dict_and_entry_task_guide.md#L11-L15)、[需求分析](需求分析.md#L153-L171)
6. **G2/G19 的旧文档**：`growth-baseline` 122 仍写“未导入真实评分表”，与 V11 不符，应改为“已内置 GB_2014；30 组人工核算待做”；`progress` 24.5 仍把模板方向、最终日期、缓测等列为遗留，V2.2 又改变了模板口径，需统一。[growth-baseline](growth-baseline.md#L122)、[progress](progress.md#L797-L799)
7. **README/测试/迁移数字**：主测试表已更新为 147/83，但 35/98 仍写 V1–V5、55 仍写 25/17 步、78 仍写“学生端手动热切换”，与 14 的“仅管理员可切换”冲突；`test-record`、`architecture`、`deployment` 仍有旧基线（FR-06 R11 已列）。应统一以 38 表/V13/147/83 与当前权限为准。[README](../README.md#L35-L98)、[FR-06](FR-06_未完成功能需求与验收.md#L349-L360)
8. **G14 真实模型**：旧结论“外部模型不可用”已过时；现在是“智谱真实可用、DeepSeek 402、GAODE 已配置，但真实双渠道/熔断/成本未验证”。不要把“单渠道真实成功”写成“双渠道容灾已验收”。[README](../README.md#L187)、[progress](progress.md#L662-L705)
9. **G1/G9 不是“已完全无缺口”**：G1 的校方正式采用范围、G9 的 R04–R07/R10/A17 仍是真实剩余；只是不应再把已完成的“国标代码落地/统计核心”重复列为未完成。
10. **G17/G18/G20 不能因“文档已写边界”而消失**：它们仍是代码/配置层面的未闭环项；演示阶段可如实说明“虚构数据/非生产”，但若声称“可试点/安全合规”则必须补。

---

## 4. 建议下一轮优先级

1. **先做口径冻结（0.5–1 天，最高优先）**  
   以本审计为准，修正：`report-comparison-plan` 第 3 行、`growth-baseline` 122、`progress` 24.5、README 35/55/78/98、`test-record`/`architecture`/`deployment` 旧基线；选定 G11（建议 V2.2 管理员录入→教师审核）、G19（实现或删“可复算”）、G4（补门控或改口径）、G17/G18（是否试点）四项决策。**不要先写新代码再补口径。**

2. **集中完成 G2 + G3（约 5–8 人天）**  
   - G2：30 组人工核算，覆盖 `GB_2014` 8 分组边界/加分/封顶/缺项 + `DEMO` 边界；双人签核，写 evidence 与 `test-record`。  
   - G3：20 份虚构档案 A/B 盲评；明确以核心 `reports` 为 A/B 对象（ext 分层报告是另一链路，不混用）；2 名评阅者 1–5 分；记录回退率/事实错误；写 `report-comparison-result`。  
   - 这两项不需要新功能，且直接决定论文“研究内容 03”和“评分核验”是否成立。

3. **安全/隐私按“是否试点”决策**  
   - 只做教学演示：在 README/答辩明确“虚构数据 + 非生产”，不声称“全流程安全/合规”；G17/G18/G20 放 P1/P2。  
   - 进入校内试点：先补 G17（SCREENING/PSYCHOLOGY 同意、HIGH 冻结 growth）、G18（自由文本最小化/TTL/不落库）、G20（演示账号/HTTPS/安全 Cookie/独立密钥），再谈 G5/G6/G10/G12/G13/G14。

4. **FR-06 收口与论文阶段 3**  
   - 优先 R01/R02/R03（可重复 `analytics_flow.mjs`、A17 无障碍/打印/390px、教师导出测试）与 R11；W5 补核心 ER、部署/证据图、数字统一。  
   - R04（跨学期趋势）只在确认学校需要且 R08/R09 口径明确后做；R05/R06/R07/R10 可后置。  
   - 不要把 A16 的完成外推为 A17 完成；不把 mock 6 人响应写成开发库实时数据。

5. **试点/生产功能按需启动，不扩大答辩范围**  
   - 试点前置：G5 上报导出、G6 缓测/补测、G10 落库/纠错、G12 统一模型治理、G13 隐私、G14 真实验证、G20 生产安全。  
   - 后续体验：G7 申诉、G8 通知、G15 用户研究、G16 运维。  
   - 明确不做：N1–N11（硬件/视频/社区/多租户/小程序/家长端等）；不要因“同类系统有”而临时加项。

6. **答辩口径底线**  
   - 已解决：G1（内置 GB_2014，校方确认另述）、G9 核心（FR-06 阶段 0/1/2）、GAODE 配置。  
   - 不能说：已按校方正式国标、30 组/20 份已完成、所有 AI 内容经教师复核、历史可复算、真实双渠道容灾已验收、完全合规、可直接上线。  
   - 可说：规则引擎支持 GB_2014 配置并完成链路验证；FR-06 核心已完成、A17 部分待验；模型报告机制/回退/审计已验证，人工盲评待做；扩展解读为辅助参考，基础报告/处方/周报有复核。

---

## 5. 关键证据索引

- 国标与规则：`V11__national_standard_rule_set.sql`、`NationalStandardIntegrationTest`、`progress` 第 24 节、README 188。
- 统计与性能：`FR-06_未完成功能需求与验收.md`、`progress` 第 30 节、`README` 16/152–158/191、`docs/evidence/fr06/README.md`、`论文图形集`。
- 模型与报告：`ExtAnalysisService.java`、`StudentExtReport.vue`、`ReportGenerator.java`、`ExtLlmRouterService.java`、`GrowthCommonController.java`。
- 安全/隐私：`V10__ext_consent_purposes.sql`、`GrowthLabels.java`、`AmapVenueService.java`、`ExtTrainingService.java`、`V6__ext_v2_schema.sql`、`ExtCryptoService.java`、`AuthService.java`。
- 旧结论：`可行性研究与同类系统功能差距分析.md` 5.1–5.2、`report-comparison-plan.md`、`growth-baseline.md` 122、`progress` 24.5。
- 验收/论文：`FR-06_未完成功能需求与验收.md` 3–5 节、`论文图形集.md`、`docs/evidence/fr06/`。

> 本文件是临时审计产物，不替代 `FR-06_未完成功能需求与验收.md` 的验收细则；lead 整合后可清理。所有“已解决/部分/未解决”均以当前仓库代码与最近文档为准，本轮未重跑测试、未启动服务。
