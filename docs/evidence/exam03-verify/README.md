# EXAM-03 成绩确认、公示与申诉：浏览器全生命周期核验

> 执行时间：2026-12-28 02:53–02:54（Asia/Shanghai）  
> 代码基线：工作区 `fac5781` + 当时未提交的 EXAM-03/FR-07/V19/V20 等改动；当前后端源码于 02:49 独立编译。  
> 前序：实现与集成测试见 [progress.md](../../progress.md) §99、[test-record.md](../../test-record.md) §70（`ScoreAppealIntegrationTest` 13/13，前端全量 242 项、typecheck/build 通过）。本轮补做的是此前未执行的**浏览器全生命周期**核验。

## 1. 环境与隔离

- 后台：本会话新建 `health_check_exam03_lead`，从当前后端源码（独立副本）构建 JAR，启动在 `http://127.0.0.1:18083`。
- 数据库：`health_check_exam03_lead`；先由 Flyway 建库至当前版本，再用 `scripts/seed_demo_flow.py --base http://127.0.0.1:18083` 生成演示数据；**未迁移、未写入开发库 `health_check`**。
- 模型：`MODEL_EXTERNAL_ENABLED=false`，报告只走固定模板回退（`FALLBACK / EXTERNAL_DISABLED`），未调用真实外部模型或高德。
- 前端：当前 Vite 开发服务 `http://127.0.0.1:5173`；浏览器通过 Playwright 路由拦截把 `/api/v1/**` 转发到隔离后端 18083，避免影响 5173 代理所指的 18080。
- 演示数据：历史对照批次 80.0 分（学生甲，student_a #1）；主批次 86.0 分（student_a #2）；两者均在 7 天公示期内。

## 2. 结果

**通过 29 项，失败 0 项；发现 1 个需求口径缺口。**

| 流程 | 核验结果 |
| --- | --- |
| 学生确认（AC-03/AC-05） | 确认成绩成功并显示“已确认”，总分 86 → 86 不变；确认后仍可提交申诉 |
| 学生申诉（AC-02/AC-05） | 主批次（#2）与历史批次（#1）各提交 1 条申诉；均显示“申诉待处理/撤回申请” |
| 教师名单与通知（AC-10） | teacher1 收到 2 条 `SCORE_APPEAL_SUBMITTED`；链接分别指向 `/teacher/batches/1?tab=appeals`、`/teacher/batches/2?tab=appeals` |
| 教师驳回（AC-11） | 历史批次申诉驳回成功；学生看到“已驳回”和处理意见；收到 `SCORE_APPEAL_REJECTED` |
| 教师受理（AC-12） | 主批次申诉受理成功，跳转到更正修订 #4；收到 `SCORE_APPEAL_ACCEPTED` |
| 更正修订发布（AC-14） | 计算评分 → 生成报告（模板回退）→ 复核 → 发布；修订 #4 成为当前发布版本 |
| 教师更正状态 | 教师批次申诉列表该申诉显示“已更正” |
| 学生更正后 | 新修订成为学生当前成绩；收到 `SCORE_APPEAL_CORRECTED`；通知中心显示“成绩更正”；原驳回处理意见保留 |
| 页面质量 | 无未预期 pageerror/console error；学生侧无“NaN/undefined”回归 |

## 3. 发现的缺口（已裁决：保持接口口径 A）

**用户裁决（2026-12-28 02:57）：选择 A，保持 `/me/score-publicity` 只读当前发布版本的接口口径；本轮不修改接口/数据库/状态机，该差异登记为已知边界。后续处理（2026-12-28 02:58）：已移除 StudentHistory.vue 中无效的 `CORRECTED` 申诉状态分支与“本页状态自动更新为已更正”文案，改为“新成绩会出现在‘全部记录’并通过站内通知告知”；同步 §2.8/FR-12、`docs/api.md` §16 与 `docs/需求实现文档.md`。教师/管理员列表的 `CORRECTED`、通知与审计保持不变。**

**学生“成绩确认与申诉”页不展示已更正的申诉状态。**

- 预期来源：需求 FR-12 要求状态标签含“已更正”，页面文案也写明“发布后本页状态自动更新为已更正”，`StudentHistory.vue` 也保留了 `CORRECTED` 的提示分支。
- 实际：更正发布后，原申诉在 `score_appeals` 中为 `CORRECTED`、`revision_test_id` 指向新修订，教师端列表能看到“已更正”；但 `GET /api/v1/me/score-publicity` 只返回**当前已发布**记录，旧成绩已归档，因此原申诉及其 `CORRECTED` 状态不再出现在学生页，学生只能收到通知并在成绩历史中看到新成绩。
- 需求文档同时存在“接口只读当前发布版本”的约定（§2.5/FR API）与“学生页显示已更正状态”（FR-12）的要求，二者当前不能同时满足。
- 当前核验按现有接口口径未修改业务代码，不把该缺口写成通过。

可选口径：
- **A（保持接口只读当前发布）**：接受学生通过通知和新当前成绩看到更正结果；后续可移除学生页无效的 `CORRECTED` 文案分支，并同步更新 FR-12。
- **B（满足 FR-12 文案）**：让学生公示接口在学生已收到更正后仍返回原归档成绩上的 `CORRECTED` 申诉（只读、不可确认/再申诉/撤回），或前端提供历史申诉只读区；需补接口/服务与测试，并明确 API 契约。

## 4. 证据与运行方式

- 摘要：[summary.json](summary.json)；完整日志：[lifecycle.log](lifecycle.log)
- 脚本：[lifecycle.mjs](lifecycle.mjs)（通过 `EXAM03_FRONTEND`、`EXAM03_BACKEND`、`EXAM03_EVIDENCE` 指定环境；隔离环境运行，不是开发库脚本）
- 截图：
  - [01-student-appeals-initial.png](01-student-appeals-initial.png)
  - [02-student-appeals-pending.png](02-student-appeals-pending.png)
  - [03-teacher-rejected.png](03-teacher-rejected.png)
  - [04-teacher-revision-draft.png](04-teacher-revision-draft.png)
  - [05-teacher-revision-published.png](05-teacher-revision-published.png)
  - [06-teacher-corrected-list.png](06-teacher-corrected-list.png)
  - [07-student-post-correction.png](07-student-post-correction.png)
  - [08-student-notifications.png](08-student-notifications.png)

```powershell
# 使用隔离后端 18083 时（需先启动隔离后端；本次运行即此方式）
$env:EXAM03_FRONTEND='http://127.0.0.1:5173'
$env:EXAM03_BACKEND='http://127.0.0.1:18083'
node docs/evidence/exam03-verify/lifecycle.mjs
```

## 5. 未覆盖/边界

- 本轮未验证撤回申诉、申诉理由校验、越权 404/403、公示期过期、已有进行中修订 409、旧版归档与报告隔离等 AC 细项；这些由 `ScoreAppealIntegrationTest` 13/13 覆盖（实现记录见 `progress.md` §99）。
- 报告生成走固定模板回退，不代表真实模型质量；未调用高德实时数据。
- 运行的是当前工作区源码的隔离实例，不等于最终代码冻结后的重复执行；开发库没有被本核验修改。
- 本轮未提交；证据文件与脚本保留在工作区。
