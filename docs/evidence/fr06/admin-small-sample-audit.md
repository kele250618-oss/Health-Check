# 管理员小样本审计证据（W4-A / task-6）

> 实测时间：2026-12-26 01:26（Asia/Shanghai）
> 数据来源：`health_check_test.audit_logs`（运行 `AnalyticsIntegrationTest` 后导出）
> 原始记录：[admin-small-sample-audit.json](admin-small-sample-audit.json)（41 条 ANALYTICS_* 审计原文，含 actorRole 与 reason）
> 代码位置：`AnalyticsService.teacherBatch`、`AnalyticsService.adminOverview`；测试：`AnalyticsIntegrationTest.analyticsSmallSampleViewsAreAudited`、`analyticsViewsAreAudited`、`adminOverviewA16GovernanceAndPrivacy`

## 1. 审计事件与字段

| 事件 | 触发条件 | target_type / target_id | reason 字段（`；` 分隔） |
| --- | --- | --- | --- |
| `ANALYTICS_BATCH_VIEW` | 每次教师/管理员查看批次分析 | `BATCH` / `batchId` | `角色`、`batchId`、`classId`、`totalStudents`、`expected`、`tested`、`validPublished`、`suppressed` |
| `ANALYTICS_OVERVIEW_VIEW` | 每次管理员查看全局概览 | `ANALYTICS` / `null` | `角色`、`ruleSetId`、`term`、`classId`、`dimension`、`groupCount`、`suppressedGroupCount`、`totalStudents`、`expected`、`tested`、`validPublished`、`suppressed` |
| `ANALYTICS_SMALL_SAMPLE_VIEW` | 教师批次 `suppressed=true`；或管理员整体 `suppressed=true` 或存在任一 `suppressed=true` 分组 | 教师：`BATCH` / `batchId`；管理员：`ANALYTICS` / 所选 `ruleSetId` | 在对应常规事件全部字段后追加 `reason=...`（空态/小样本/分组小样本说明） |

对应任务要求：

- **事件**：小样本单独记 `ANALYTICS_SMALL_SAMPLE_VIEW`；常规访问仍记 `ANALYTICS_BATCH_VIEW` / `ANALYTICS_OVERVIEW_VIEW`。
- **角色**：`reason` 写入 `角色=ADMIN` / `角色=TEACHER`，并可由 `actor_id` 关联 `users.role` 复核；审计列表 `GET /admin/audit` 同时返回 `actorLogin/actorName`。
- **样本量**：`totalStudents`、`expected`、`tested`、`validPublished`；管理员另含 `groupCount`、`suppressedGroupCount`。
- **是否抑制**：`suppressed=true|false`；分组抑制时管理员整体可能为 `suppressed=false`、`suppressedGroupCount>0`，同样写小样本事件。
- **筛选条件**：管理员 `ruleSetId`、`term`、`classId`、`dimension`；教师 `batchId`、`classId`。
- **原因**：空态（0 人）：“当前暂无有效的已发布成绩，无法生成统计。”；小样本（1~4 人）：“有效已发布样本不足 5 人，已隐藏汇总指标与图表。”；仅分组小样本：“部分分组有效已发布样本不足 5 人，分组指标已隐藏。”

## 2. 实测记录节选（来自测试库实际 `audit_logs`）

| id | 角色 | 事件 | target | reason 摘要 |
| ---: | --- | --- | --- | --- |
| 19 | ADMIN | `ANALYTICS_SMALL_SAMPLE_VIEW` | `ANALYTICS` / 3 | `ruleSetId=3；term=2025-2026 学年第二学期；classId=3；dimension=CLASS；groupCount=1；suppressedGroupCount=1；totalStudents=4；expected=4；tested=4；validPublished=4；suppressed=true；reason=有效已发布样本不足 5 人…` |
| 21 | ADMIN | `ANALYTICS_SMALL_SAMPLE_VIEW` | `ANALYTICS` / 2 | `ruleSetId=2；dimension=GRADE；groupCount=2；suppressedGroupCount=2；totalStudents=6；expected=5；tested=5；validPublished=5；suppressed=false；reason=部分分组有效已发布样本不足 5 人…` |
| 24 | ADMIN | `ANALYTICS_SMALL_SAMPLE_VIEW` | `ANALYTICS` / 3 | `ruleSetId=3；classId=4；dimension=CLASS；groupCount=0；totalStudents=0；validPublished=0；suppressed=true；reason=当前暂无有效的已发布成绩…`（无规则版本覆盖的班级） |
| 26 | TEACHER | `ANALYTICS_SMALL_SAMPLE_VIEW` | `BATCH` / 3 | `batchId=3；classId=1；totalStudents=5；expected=4；tested=4；validPublished=4；suppressed=true；reason=有效已发布样本不足 5 人…` |
| 35 | TEACHER | `ANALYTICS_SMALL_SAMPLE_VIEW` | `BATCH` / 3 | 同上（另一个测试再次访问小样本批次的独立留痕） |
| 42 | TEACHER | `ANALYTICS_SMALL_SAMPLE_VIEW` | `BATCH` / 6 | `batchId=6；classId=1；totalStudents=5；expected=5；tested=0；validPublished=0；suppressed=true；reason=当前暂无有效的已发布成绩…`（空样本） |
| 46 | ADMIN | `ANALYTICS_OVERVIEW_VIEW` | `ANALYTICS` / null | `角色=ADMIN；ruleSetId=1；dimension=CLASS；groupCount=1；suppressedGroupCount=0；totalStudents=5；expected=5；tested=5；validPublished=5；suppressed=false`（非抑制查看） |

完整 41 条记录见 [admin-small-sample-audit.json](admin-small-sample-audit.json)：`ANALYTICS_OVERVIEW_VIEW` 13 条、`ANALYTICS_BATCH_VIEW` 16 条、`ANALYTICS_SMALL_SAMPLE_VIEW` 12 条。

## 3. 测试覆盖（`AnalyticsIntegrationTest`，13 项）

- `analyticsSmallSampleViewsAreAudited`：
  - 管理员整体 `suppressed=true`（AUDIT_SMALL，4 人；带 `term`/`classId`/`dimension`）：`ANALYTICS_SMALL_SAMPLE_VIEW` 存在，actor=admin，target=ANALYTICS/ruleSetId，reason 含角色/筛选/样本/抑制/原因；同时常规 `ANALYTICS_OVERVIEW_VIEW` 存在。
  - 管理员仅分组 `suppressed=true`（GB 按年级：`groupCount=2`、`suppressedGroupCount=2`、整体 `suppressed=false`）：写小样本事件，reason 含 `reason=部分分组…`。
  - 非抑制查看（GB 按班级，1 组有效 5 人）：不写小样本事件，仅写常规 overview 事件。
  - 无批次班级（classId=4）：空样本 `suppressed=true`，写小样本事件（`validPublished=0`、`reason=当前暂无…`）。
  - 教师小样本（batch 3，4 人）写 `ANALYTICS_SMALL_SAMPLE_VIEW`（target=BATCH/3）；教师正常样本（batch 1，5 人）不写小样本事件。
  - 所有 reason 断言不含 `student_`、学生姓名、`PRIVATE_`、`prompt`、`summary`、`review_comment`、`conflict`、`desensitized` 等个人/模型文本。
- `analyticsViewsAreAudited`：常规教师/管理员事件数量、角色、筛选、样本量、抑制标记与无个人信息断言。
- 既有测试无冲突：`analyticsViewsAreAudited` 仍断言 `ANALYTICS_BATCH_VIEW` / `ANALYTICS_OVERVIEW_VIEW` 计数，新增事件不改变其计数；其余 A13/A15/A16 断言均通过。

## 4. 不记录的内容与边界

- 审计只写 `actor_id`、事件、目标对象、聚合计数、筛选条件与抑制原因；**不写**学生姓名、学号、个人分数/明细、个人排名、报告内容、冲突明细、复核意见、提示词、模型输入/输出。
- 不新增数据库列/迁移；审计字段沿用 `audit_logs.reason`（≤500 字符，`AuditService` 截断），以 `key=value；` 结构表达。`target_id` 在管理员小样本事件中为所选规则版本 id，在教师事件中为批次 id。
- 管理员小样本查看的“逐分组明细”未写入审计（只记 `groupCount` / `suppressedGroupCount` 汇总与整体样本）；若后续治理要求逐组留痕，可在阶段 2 扩展专门审计表/字段，本轮不修改迁移。
- 审计查询入口仍为 `GET /api/v1/admin/audit?limit=100`（ADMIN）。
