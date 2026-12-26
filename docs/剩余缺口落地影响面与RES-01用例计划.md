# 剩余缺口落地影响面与 RES-01 用例计划

> **时间**：2026-12-26 21:07（Asia/Shanghai）。
> **定位**：承接 `docs/开题口径与剩余缺口深度调研分析.md`（20:59），把“建议做什么”下沉为**代码级影响面、测试改动点、验收标准与可直接执行的 RES-01 用例清单**。逐项状态仍以 `docs/功能检查与不足点清单.md`（20:33）为准。
> **本轮方式**：只读核对代码/测试/迁移/V11 规则与 V2.1 任务书；**未改业务代码、迁移、数据库、测试；未跑 Maven/Vitest/E2E/真实模型；未填写任何人工核算结果**。
> **基线沿用（历史时点 2026-12-26；冻结时点 `a0f2cc9` / 2026-12-27 02:18:06，非最终工作区冻结，post-freeze 待 H-04c（H-04c 审计：post-freeze 工作区前端 32/138、品牌 FitInsight、H-02 证据为更名前旧品牌截图/日志、性能 469.009 ms 含并行负载，不作冻结基线））**：Flyway V13、38 张业务表、后端 151 项/16 类、前端 24 文件 94 项、`aud_flow.mjs` 5 项、`aud03_local.mjs` 4 场景（本地合成模型）。**现行冻结时点基线（`a0f2cc9`）：V1～V14 / 39 表 / 26 Controller / 147 路径 / 17 类 155 项 / 29 文件 124 项 / `browser_flow` 25/25（02:04；传统主链路，未新增 V14/GB 新入口断言）/ 00:53 独立日志 p95 398.5 ms（329.9 历史；post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c）；RES-01 工作簿共 35 例（C01～C32 + S01～S03），人工签核 0 例；RES-02 基线套缺 20 MODEL、`res02-live/` 20 份未入库/权威套未定、双评 0 组；A17 仍部分/未闭环（task-3 后续产出 `docs/evidence/a17/` 未入库、未合并验收）。**

---

## 1. 本轮新增结论（代码级复核）

1. **`AI-04`/`AI-05`/`AI-01` 的缺口有明确任务书依据，不只是“可选优化”**：`docs/v2_1_task_guide.md:22,56,57,61,67-70` 明确要求 `SCREENING`/`PSYCHOLOGY` 单独授权、HIGH 风险冻结关联方案、F7 需 `PSYCHOLOGY` 授权且“教师/辅导员复核后发布”、冲突进入复核队列/回退模板。当前代码只对 `LOCATION` 调用了 `requirePurposeConsent`（`AmapVenueService.java:75`），其余未强制；扩展报告/综评生成即见，冲突只提示（AUD-03 已验收）。
   - 因此：**若论文/答辩声称“按 V2.1 完成全流程安全合规/全部 AI 经教师复核”，会被代码与任务书直接反驳**；要么按本文 §2 补低成本包并如实说明未做的复核队列，要么明确把 V2.1 复核门控/完整隐私合规列为后续，不写“已完成”。
2. **低成本代码包在当前库结构上可落地，不需要新迁移**：
   - `growth_consents.purpose` 的 CHECK 早已允许 `SCREENING`/`PSYCHOLOGY`（`V10__ext_consent_purposes.sql`）；前端授权页按接口返回动态渲染（`StudentGrowthConsents.vue:98`），只需补后端标签与撤回文案。
   - `growth_plans.freeze_reason` 为 `VARCHAR(40)`（`V3__growth_schema.sql`），`HIGH_RISK_SCREENING` 足够；`GrowthPlanService` 已有 `freeze(plan, reason, now)` 私有方法与 `CONSENT_WITHDRAWN`/`NO_LONGER_ELIGIBLE`/`SCORE_REVISED`/`TEMPLATE_DISABLED` 先例，可提取批量冻结方法，无需改表。
   - `ExtAnalysisService.evaluateQuality` 的自由文本位于 `qualityInputs`（`ExtAnalysisService.java:275-298`），同时作为 `desensitizedInput` 落库（`:326-329`）与回退审计副本（`:440-443`）；最小化只动这一条链路，不影响报告解读/处方。
3. **测试改动范围可控但必须同步**：
   - `GrowthIntegrationTest.java:211` 断言授权列表 `hasSize(4)` → 将变 6，必须改。
   - `ExtV2IntegrationTest` 有 2 个测试共 4 处 `POST /ext/students/me/prescriptions`（`:635,645,684,906`）与 1 个综评测试（`:614`），加 `SCREENING`/`PSYCHOLOGY` 门控后需先授权再调用。
   - `growth_flow.mjs` 第 6 步确已过期：`:274` 期待“仅管理员可切换”，实际页面标签为“当前模型 · 只读”（`StudentGrowthMeals.vue:656`）；`:279` 的“估算蛋白质”按钮在当前页面已不存在（现为自由输入“查询营养成分”，`StudentGrowthMeals.vue:669`）；即使只修选择器也要重跑整条 17 步流。
4. **`EXAM-01` 若被导师硬性要求，改动面比“加一个截止日期”大**：现有 `CLOSED` 守卫分散在 `TestService.java:69,121`、`ImportService.java:65,367`、`ExemptionService.java:63`、`TestQueryService.java:60`、`TestController` 8 个端点与 `BatchService.updateStatus`（允许任意 `OPEN/CLOSED` 互转）；落库锁定需要“批次仍 OPEN 但已到最终日期/已最终提交”的新状态与统一 guard，并新增提交表、纠错申请表、审批页和定时任务，仍建议按 20:59 文档“本轮不纳入”。
5. **`RES-01` 可以立即进入人工执行准备**：V11 的 8 个分组、1004 条规则、加分/封顶/等级配置已解析出边界值；本文 §4 给出 **32 例候选用例**（8 组基线 + 24 个边界/附加分/缺项/异常例），人工照标准原表独立核算后即可与系统结果比对；**AI 不代填任何人工核算值**。

---

## 2. 低成本代码包：改动点、验收与工时

> 前提：D2/AI-01 按 20:59 建议取 **方案 B（范围化，不建复核队列）**；若改为 A/C，需另加复核表/接口/页面与 2～4 人天，见 §2.5。以下均须“先拍板后统一实施”，不要与旧文档双口径并存。

### 2.1 `AI-04` 基础包（`SCREENING`/`PSYCHOLOGY` 授权 + HIGH 冻结成长计划）

| 项 | 落点 | 改动 |
| --- | --- | --- |
| 授权字典 | `GrowthLabels.java:14-29` | 增加 `P_SCREENING="SCREENING"`、`P_PSYCHOLOGY="PSYCHOLOGY"` 常量与 `PURPOSE_LABELS`/`PURPOSE_DESC` 文案（健康筛查与风险告知 / 心理与劳动自评参考，含“仅供健康参考、不替代医疗诊断”） |
| 授权 API | `GrowthAccessService.java:72-154` | 无需改 grant/withdraw 主体；`normalizePurpose` 走 `PURPOSE_LABELS` 自动放行；`consentViews` 自动返回 6 类。撤回处理：`SCREENING` 撤回时撤回/停用该生有效 `ext_training_prescription`；**注意不要从 `GrowthAccessService` 直接注入 `ExtTrainingService`**（会形成 `GrowthAccessService→ExtTrainingService→ExtAccessService→GrowthAccessService` 循环），应发布 Spring 撤回事件由 ext 侧监听清理，或在 ext 侧按授权状态校验/注入 mapper 清理；`PSYCHOLOGY` 撤回后至少阻断读取并写审计（历史输出清理/TTL 列后续） |
| 前端授权页 | `StudentGrowthConsents.vue:19-24` | 为 `SCREENING`/`PSYCHOLOGY` 补 `WITHDRAW_NOTICE`；页面列表/授权按钮已是动态渲染，无需新页面 |
| 处方入口 | `ExtTrainingService.java:96-100` | `create()` 在 `requireStudentEnabled` 后调用 `accessService.requirePurposeConsent(user, "SCREENING")`，未授权返回 403 `CONSENT_REQUIRED` |
| HIGH 联动 | `ExtTrainingService.java:112-125`；`GrowthPlanService.java:493-525`；`GrowthLabels.java:86-90` | HIGH 分支保留 `referral_only` 与撤回 ext 处方，同时调用新的 `GrowthPlanService.freezeEffectivePlans(studentId, "HIGH_RISK_SCREENING")`（建议在 `GrowthPlanService` 新增 public 方法，复用现有 `freeze()` 与 `active_marker` 约束；不要循环依赖）；`FREEZE_REASON_TEXT` 增 `HIGH_RISK_SCREENING` 文案 |
| 综评入口 | `ExtAnalysisService.java:263-274` | `getQualityEvaluation()` 与 `evaluateQuality()` 在校验成绩后调用 `requirePurposeConsent(user, "PSYCHOLOGY")`；撤回后读取即 403 |
| 测试 | `GrowthIntegrationTest.java:211`；`ExtV2IntegrationTest.java:608-627,632-696,899-932` | 授权列表 4→6 并断言两类标签；新增：无 `SCREENING` 调处方 403 → 授权后 200；HIGH 使已有生效 `growth_plans` 变为 FROZEN/`HIGH_RISK_SCREENING` 并写审计；无 `PSYCHOLOGY` 调综评 403；现有处方/综评用例先 `POST /growth/me/consents/SCREENING|PSYCHOLOGY/grant`（或测试 helper 写 `growth_consents`） |
| 验收 | — | `CONSENT_REQUIRED` 覆盖处方与综评；HIGH 后学生当前生效成长计划不可打卡/调整且提示原因；撤回 SCREENING 后旧处方不可执行；全部旧测通过（新增测试另行计入总数，不预写数字） |
| 工时 | — | 后端+测试约 **1.5～2.5 人天**，前端文案 0.2 人天（无迁移、无新页面） |

### 2.2 `AI-05` 最小包（综评自由文本不再外发/落库）

**方案 1（推荐答辩前，约 0.5～1 人天）：结构化输入 + 明示演示来源**
- 前端 `StudentExtReport.vue:399-435` 移除两个自由文本框“心理自评/状态简述”“劳动实践概述”，仅保留“课外锻炼打卡次数”“劳动实践时长”；标题/说明加“F7 演示输入：尚未接入真实心理/劳动数据源”，与 `v2_1_task_guide.md:56` “外部契约+可选演示夹具、未接入真实数据源标模拟/未接入”一致。
- `api/ext.ts:74-81`、`ExtAnalysisService.QualityRequest`（`:75-77`）移除 `psychologicalSelfAssessment`/`laborPracticeSummary`；`:275-297` 不再拼入 `qualityInputs`；`:396-448` `fallbackQuality` 去掉 `self`/`laborSummary` 文案分支；`clean()` 与 PII 检测仍可留给其他用途。
- 结果：`desensitized_input`、`ext_ai_audit_log`、外部模型均只含体测快照 + 2 个结构化数值；不再存在敏感自由文本链路。
- 测试：`ExtV2IntegrationTest.qualityEvaluation`（`:608-627`）改请求体为仅结构化字段，移除 `PII_DETECTED` 断言或改为“提交旧字段不产生自由文本入库”（若保留 Jackson 忽略未知字段则断言表内不含敏感串）；前端 `StudentExtReport.test.ts` 同步；补断言 `desensitized_input` 不含旧字段名/示例文本。

**方案 2（若坚持保留自由文本，约 1.5～2.5 人天）**
- 在方案 1 授权基础上（必须先做 AI-04 `PSYCHOLOGY` 授权），**模型请求与落库/审计快照分离**：`qualityInputs` 仅加 `selfAssessmentProvided`/`laborSummaryProvided` 布尔值（或固定枚举），原文只在内存中做 PII 检查与长度校验，不写入 `desensitized`；`fallbackQuality` 用布尔值，不落原文；前端明示“原文不发送模型、不保存”。若还需“按原文生成”，则应改为“同意 + 加密落库 + TTL/删除 + 用户查看”，超出答辩前范围。
- 验收：用唯一探针字符串填写两框 → 请求后查 `ext_llm_analysis_output.desensitized_input`、`ext_ai_audit_log` 与网络请求 JSON 均不出现探针串；模型不可用回退同样不落原文。

> **口径影响**：采用方案 1 后，论文只写“F7 以锻炼打卡/劳动时长为演示结构化输入，未接入真实心理测评或劳动实践系统，不构成心理诊断”；不要写“已对接心理自评真实数据”。

### 2.3 `AUD-06` 最小包（食物营养库写权限收敛管理员）——**已完成（2026-12-26 21:58，见 `progress.md` §47）**

| 项 | 落点 | 改动 |
| --- | --- | --- |
| 角色守卫 | `GrowthAccessService.requireAdmin` + `GrowthAdminController` 食物段 | **已实现**：`GET /foods` 保留 `requireStaff` 只读；`POST /foods`、`PUT /foods/{id}`、`POST /foods/llm-lookup` 改为仅 ADMIN（教师 403 `FORBIDDEN`） |
| 测试 | `GrowthIntegrationTest#a11_foodLibrary` | **已补**：`teacher1` GET 列表 200、`POST /foods`、`PUT /foods/{id}`、`POST /foods/llm-lookup` 均 403；管理员既有流程通过；学生 403 保持；全量 151/151 通过 |
| 不改项 | `ExemptionService.java:121-125` | 建议按 D7 保留“管理员教学视角可审核”，在论文/接口文档明确为受控运维监督并留审计；若导师要求严格，再改为仅 TEACHER 审核（约 0.2 人天+测试） |
| 审计边界 | `AuditService.java`、`ExtAuditService.java` | 本轮只写文档边界，不改代码；真实试点前再做自由文本最小化/保留期 |
| 工时 | — | 约 **0.5 人天**（已完成） |

### 2.4 `AUD-09` 验收收口（E2E 与记录）——**已完成脚本/记录部分（2026-12-26 21:57，见 `progress.md` §48）**

| 项 | 落点 | 改动/验收 |
| --- | --- | --- |
| 修 `growth_flow.mjs` 第 6 步 | `tests/e2e/growth_flow.mjs` | **已完成**：步骤 6 改为“外出就餐（默认）+ 自由查询（模型路由只读）+ 食堂选餐（可选）”；同时兼容已全部完成/已授权状态并在验证前通过管理员界面重新确认当日午餐供应。实跑 13 步 19/19 通过（21:55，开发库），非旧记录 17 步 |
| 补 `analytics_flow.mjs` | `tests/e2e/analytics_flow.mjs` | **已完成**：10/10（21:52）；用 `AnalyticsIntegrationTest` 留下的隔离测试库夹具（非开发库，因开发库 `<5` 只能看抑制态），覆盖教师 5 人可导出/4 人小样本/未授权 403、管理员筛选重载、CSV/PNG 真实下载、390px 无溢出、无控制台异常 |
| 补 A13～A17 记录 | `docs/test-record.md` §42 + `docs/evidence/analytics/README.md` | **已完成**：A13～A17 输入/期望/实际/证据/已测未测；明确 `AnalyticsIntegrationTest` 13 项、performance 为 01:25 历史值未复测、仅 Edge+390、未做读屏/物理打印/灰度/完整 `browser_flow.mjs` |
| 工时 | — | 约 **1.5～2 人天**（已完成脚本与记录部分；A17 剩余项不计入本次） |

### 2.5 若导师坚持 `AI-01` 方案 A/C 或 `EXAM-01`（不推荐答辩前做）

- **AI-01 A/C**：当前 `ext_llm_analysis_output` 无复核状态/复核人字段，`ExtAnalysisService.explainReport/evaluateQuality` 生成即返回；需 V15+ 迁移（复核状态或独立复核表；V14 已用于 notifications）+ 教师复核列表/通过/驳回接口 + 前端队列 + 学生端“复核前仅见规则层、CONFLICT 拦截或回退” + 审计与测试。约 **2～4 人天**（A 全量逐份复核）或 **1.5～2.5 人天**（C 仅 CONFLICT 走复核/回退），并需回归 AUD-03 本地验收脚本。改完后 `v2_1_task_guide.md:67-70` 才可写“已实现”。
- **EXAM-01**：V15+ 迁移 `batches` 增 deadline/locked_at/lock 状态（或独立 `batch_submissions`）、`correction_requests`；统一 `BatchLockGuard` 管 `TestService`/`ImportService`/`TestQueryService`/`ExemptionService` 与 `TestController` 8 个端点；加定时封存任务、管理员纠错审批页/接口、审计与测试，约 **5～8 人天**。不建议与本次答辩收口并行。

---

## 3. `OPS-03` 文档清理落点（补 20:59 文档未展开处）

> **读法说明（22:17）**：以下是 21:07 当时的清理建议与行号；21:25 第三轮、21:57/21:58 与 22:17 第八～十轮文档迭代已完成大部分落盘。其中“growth_flow 第 6 步待修”“无 analytics_flow”“134 项”等为当时状态，现行状态以 `docs/需求实现文档.md` §1 与 `docs/progress.md` §45～§51 为准。

按 `docs/功能检查与不足点清单.md` §3.5 清单逐文件改，下面补充关键改法与建议顺序（先改口径，再跑 grep）：

1. `README.md`：`:35` 迁移目录改为 `V1–V13` 并分模块列；`:55` E2E 说明改现状（`aud_flow` 5 项、`aud03_local` 4 场景、`growth_flow` 13 步 19/19、`analytics_flow` 10/10，**21:55/21:52 已完成**）；`:98` 启动改为“Flyway 自动迁移 V1–V13”；`:126` 删除 `student_e`；测试表/演示前检查同步 151/94 与 `GROWTH_ENABLED/EXT_V2_ENABLED`（已落盘）。
2. `docs/04_综合提升平台AI提示词.md:69,117`：134 项 → 151 项/94 项，交接改读 `progress` 最新节与 `需求实现文档`。
3. `docs/database.md`：补 `ext_*` 表与 V6–V13 说明（可列表名+用途，不必复制全部 DDL）；`:240` 授权由 3 类改 6 类（按最终 D7/AI-04 结果）。
4. `docs/api.md`：补 ext 路由总览（`/api/v1/ext/students/me/**`、`/teachers/**`、`/admin/**`、`/venues/**`）与关键错误码；`:331` `NUTRITION` 改“校内食堂选餐/校外自选外卖/自由查询”，授权补 `LOCATION/SCREENING/PSYCHOLOGY`（按拍板结果）。
5. `docs/architecture.md:33-34`、`docs/deployment.md:49,98,251`：V1–V5 → V1–V13；删除“学生端食堂搭配页 AI 模型路由下拉”旧描述（AUD-04 已迁至管理员控制台）。
6. `docs/demo-script.md:18,104`：删 `student_e`；演示步骤改为“管理员端模型路由/食物库维护 + 学生端校内外营养参考与授权设置”，不再现场演示学生端热切换。
7. `docs/test-record.md`：历史章节保留并加“历史记录”标识；新增 §42/FR-06 节记录 A13～A17 与 `aud_flow`/`aud03_local` 证据；文首写“现行基线 151/94”。
8. `docs/需求分析.md`：按 20:59 建议统一 D1/D2/D4（见该文 §7），否则 `AI-01` 范围化与 D1 文档仍相反。

---

## 4. `RES-01` 30+ 组人工核算用例计划（可直接交两位核算人）

> **重要边界**：下表只是**用例输入与考察点**，不包含任何人工资格判定或分数；所有“人工核算得分/系统得分/差异/签字”必须由两位人工核算人对照《国家学生体质健康标准（2014 年修订）》正式评分表独立填写。禁止由 AI/系统结果反填“人工核算”。下列边界值来自 `V11__national_standard_rule_set.sql` 解析（规则集 1004 条，8 分组、权重 BMI 15%、肺活量 15%、50 米 20%、坐位体前屈 10%、立定跳远 10%、引体/仰卧 10%、1000/800 米 20%；加分每项最高 10、合计封顶 20、总分封顶 120；等级优秀≥90、良好 80～89.9、及格 60～79.9、不及格<60），**若与原标准表或校方口径不一致，以原表/校方为准并记为规则缺陷**。

### 4.1 8 个分组基线（C01～C08，全部项目取 60 分档下界，人工验证组间差异）

| 案例 | 分组 | 身高 cm | 体重 kg | 肺活量 mL | 50m s | 坐位体前屈 cm | 立定跳远 cm | 引体/仰卧 次 | 耐力跑 s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C01 | UG1_M（大一男） | 175.0 | 67.4 | 3100 | 9.0 | 3.7 | 208 | 引体 10 | 1000m 268 |
| C02 | UG1_F（大一女） | 160.0 | 56.4 | 2000 | 10.2 | 6.0 | 151 | 仰卧 26 | 800m 270 |
| C03 | UG2_M（大二男） | 175.0 | 67.4 | 3100 | 9.0 | 3.7 | 208 | 引体 10 | 1000m 268 |
| C04 | UG2_F（大二女） | 160.0 | 56.4 | 2000 | 10.2 | 6.0 | 151 | 仰卧 26 | 800m 270 |
| C05 | UG3_M（大三男） | 175.0 | 67.4 | 3200 | 8.9 | 4.2 | 210 | 引体 11 | 1000m 266 |
| C06 | UG3_F（大三女） | 160.0 | 56.4 | 2050 | 10.1 | 6.5 | 152 | 仰卧 27 | 800m 268 |
| C07 | UG4_M（大四男） | 175.0 | 67.4 | 3200 | 8.9 | 4.2 | 210 | 引体 11 | 1000m 266 |
| C08 | UG4_F（大四女） | 160.0 | 56.4 | 2050 | 10.1 | 6.5 | 152 | 仰卧 27 | 800m 268 |

> 说明：BMI 由身高体重派生并保留 1 位小数；C01～C08 用于验证 8 个分组映射与 60 分档下界。人工核算表每例需填写：BMI、各单项得分、加权合计、加分、总分、等级、与系统差异说明。

### 4.2 边界、附加分、缺项与异常（C09～C32，均以 4.1 对应基线的其他项不变为前提）

| 案例 | 分组/基线 | 变更输入 | 考察点（只描述预期方向，不写分值） |
| --- | --- | --- | --- |
| C09 | UG1_M / C01 | 50m = **6.79** | 第二位小数非零进位至 6.8；与“6.80”对照跨档 |
| C10 | UG1_M / C01 | 50m = **6.80** | 精确边界：6.8 落入下一档（非 100 分档），验证区间左闭右开 |
| C11 | UG1_M / C01 | 50m = **6.81** | 进位至 6.9，跨入再下一档 |
| C12 | UG1_F / C02 | 50m = **7.61** | 女生 50m 进位跨档 |
| C13 | UG1_M / C01 | 坐位体前屈 = **-1.3** | 负值有效，进入最低正分档 |
| C14 | UG1_M / C01 | 坐位体前屈 = **-1.4** | 低于最低档阈值，单项记 0 |
| C15 | UG1_M / C01 | 肺活量 = **3099** | 差 1 未达阈值，落低一档 |
| C16 | UG1_M / C01 | 肺活量 = **3100** | 刚好达到阈值，落 60 分档下界 |
| C17 | UG1_M / C01 | 引体向上 = **0** | 允许 0 次为有效成绩，单项 0 分但总分仍可算 |
| C18 | UG1_M / C01 | 引体向上 = **20** | 单项满分 + 附加分第 1 档（+1） |
| C19 | UG1_M / C01 | 引体向上 = **29** | 单项附加分第 10 档（+10） |
| C20 | UG1_M / C01 | 1000m = **162** | 耐力跑满分 + 附加分第 10 档（+10） |
| C21 | UG1_M / C01 | 改为一套全 100 分档输入：肺活量 **5040**、50m **6.7**、坐位体前屈 **24.9**、立定跳远 **273**、引体向上 **29**、1000m **162**（BMI 由 175.0/67.4 得 22.0） | 六项单项满分 + 两项附加各 +10：验证总分封顶 120（而不是 100+20=120 之外的溢出） |
| C22 | UG3_M / C05 | 引体向上 = **21**，对照 UG1_M 同值 | 三年级组附加分档与一年级组不同（+1 vs +2） |
| C23 | UG1_F / C02 | 仰卧起坐 = **58** | 女生仰卧起坐满分 + 附加 1 档 |
| C24 | UG1_F / C02 | 800m = **148** | 女生耐力跑满分 + 附加 10 档 |
| C25 | UG1_M / C01 | 身高 **165.0**、体重 **65.3** | BMI 派生后四舍五入到 24.0，进入 80 分档（对比 23.9 的 100 分档） |
| C26 | UG1_M / C01 | 身高 **165.0**、体重 **65.2** | BMI 派生后为 23.9，保留在 100 分档 |
| C27 | UG1_F / C02 | 身高 **160.0**、体重 **44.0** | 女生偏瘦下界：BMI 舍入到 17.2，100 分档 |
| C28 | UG1_F / C02 | 身高 **160.0**、体重 **43.9** | 女生偏瘦低于下界：BMI 舍入到 17.1，80 分档 |
| C29 | UG1_M / C01 | 身高 **160.0**、体重 **71.6** | BMI 舍入到 28.0，进入 60 分档下界 |
| C30 | UG1_M / C01 | 删除 **50m** 一项 | 缺项：总分必须为空且返回缺失项，禁止按 0 分计算；复核/发布/报告应被拦截 |
| C31 | UG1_M / C01 | 立定跳远 = **-1**（或 50m=0） | 不允许非正值的项目应返回 422 校验错误，不能入库 |
| C32 | UG3_F / C06 | 全 100 分档输入：肺活量 **3450**、50m **7.4**、坐位体前屈 **26.3**、立定跳远 **208**、仰卧起坐 **70**、800m **146**（BMI 由 160.0/56.4 得 22.0） | 女生三年级组全满分 + 两项附加各 +10：验证女生组附加档位与总分 120 封顶 |

### 4.3 执行与留档要求（RES-01 验收标准）

1. **环境**：只用隔离测试库/演示库，不用真实学生数据；每例记录规则集 `GB_2014 v1`、批次模式、生成时间；若含 6.79 等 50 米样例，另与 AUD-02 的 `6.79→6.8→95` 已测样例交叉核对。
2. **双人独立**：核算人 A、B 各自对照标准原表填写 Excel/表格并签核时间；系统输出由第三人/脚本导出 CSV/截图，**不得把系统分数抄成人工核算结果**；若系统与人工不一致，登记差异原因（规则导入错误/精度/人工误算/口径待确认），修正规则需另起版本，不改 V11 历史。
3. **输出**：`docs/evidence/rule-audit-30.*`（32 例明细 + 差异汇总 + 双人签字/日期）并在 `docs/test-record.md` 新增 RES-01 小节；`docs/progress.md` 记录完成时点与基线编号（V13 或后续新迁移）。
4. **不能代填**：AI 只可整理模板、汇总差异与生成导出脚本，不得填写人工核算得分/签字/判断结论；若需脚本导出系统结果，应单独写并在记录中注明“系统输出（非人工）”。

---

## 5. 建议的下一轮执行拆分（每项可独立交 Codex）

| 顺序 | 任务包 | 是否改代码 | 交付物 | 验收 |
| --- | --- | --- | --- | --- |
| 1 | 拍板与口径同步 | 否 | 导师确认记录；`需求分析`/README/PPT 口径更新；20:59+21:07 口径统一 | grep 无矛盾数字/旧权限/旧流程；文档首行基线 151/94 |
| 2 | RES-01 人工核算 | 否（仅准备/执行） | §4 用例表填双人核算结果、差异表、签核 | 32 例全部有双人结果或明确“未测/待确认”，不代填 |
| 3 | RES-02 盲评 | 否 | 更新 `report-comparison-plan.md`，20+ 份虚构档案、2 名评阅者、结果表 | 区分基础/扩展报告；披露智谱可用、DeepSeek 402 |
| 4 | AI-04 基础包（可选） | 是 | 6 类授权、SCREENING/PSYCHOLOGY 门控、HIGH 冻结成长计划、测试 | §2.1 验收项全过；旧 151 项回归通过 |
| 5 | AI-05 最小包（可选，建议与 4 同批） | 是 | 综评仅结构化演示输入；快照/审计无自由文本；测试 | 探针串不出现于请求/库/审计；综评仍可回退 |
| 6 | AUD-06 食物库写 ADMIN（可选）——**已完成 21:58** | 是 | 控制器守卫 + 教师 403 测试 | 管理员流程不回归；教师写/检索 403（已验证，全量 151/151） |
| 7 | AUD-09 验收（可选/按论文需要）——**已完成脚本/记录 21:57** | 部分（脚本/文档） | 修 `growth_flow` 第 6 步、新 `analytics_flow.mjs`、`test-record` A13～A17 | 串行隔离库/开发库通过并留截图/记录（`growth_flow` 19/19，`analytics_flow` 10/10）；剩余 A17 打印/读屏/灰度/完整 `browser_flow` |

> 资源有限时优先级：**1 → 2/3 → 4/5 → 6 → 7**。第 4、5 项只应在“论文/答辩确实要写分用途授权与隐私合规”时做；做了也只写“按 V2.1 补齐授权与最小化”，不要写“已完成教师复核队列/全流程合规”。

---

## 6. 边界声明

- 本文为静态分析与用例准备，不构成测试通过或人工验证证据；代码行号以当前工作区 21:07 文件为准。
- 未运行任何测试/E2E/性能/外部模型；`ExtV2IntegrationTest` 中模型为本地 mock/测试替身；`aud03_local.mjs` 为本地合成模型，不替代真实模型质量评阅。
- 未修改任何业务代码或数据库；仅新增本分析文档并同步文档入口。
- **后续状态（2026-12-26 21:25）**：第三轮仅做文档优化，已同步 `需求分析` 第三轮口径说明与 README/架构/数据库/API/部署/演示脚本/04 提示词/报告评阅计划/测试记录等文档；本文 §2～§5 的代码包、测试改动与 RES-01 32 例仍按原样待执行，未改代码、未重跑测试、未填写人工结果。落盘清单见 `docs/开题口径与剩余缺口深度调研分析.md` §9 与 `docs/progress.md` §45。
- **21:58 与 22:17 更新**：§2.3 AUD-06 食物库写权限（21:58）与 §2.4 AUD-09（21:52～21:57）已完成；§5 第 6/7 项已标注完成及剩余边界。22:17 第八～十轮仅做文档口径同步（`docs/progress.md` §49～§51），未改代码或测试，RES-01 32 例仍为空表、不得代填。