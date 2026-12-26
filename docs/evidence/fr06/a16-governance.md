# A16 管理员治理聚合与隐私证据（W4-A / task-6）

> 实测时间：2026-12-26 01:26（Asia/Shanghai）
> 测试：`backend/src/test/java/com/healthcheck/AnalyticsIntegrationTest.java`（13 项，含 `adminOverviewA16GovernanceAndPrivacy`、`adminOverviewAggregatesByRuleSetAndDimension`、`adminOverviewSupportsDimensionAndDemoRuleSet`、`analyticsSmallSampleViewsAreAudited`）
> 审计原文：[admin-small-sample-audit.json](admin-small-sample-audit.json)；性能证据：[analytics-perf-5000.md](analytics-perf-5000.md)

## 1. 合成夹具

在 `health_check_test` 中由 `AnalyticsIntegrationTest` 通过 Flyway clean/migrate 重建后写入：

| 数据 | 说明 |
| --- | --- |
| `DEMO_2024` 批次 1/3/4/6 | 课程演示班：正常 5 人、小样本 4 人、缺测对照、空样本；无等级配置 |
| `GB_2014` 批次 2/5 | 国标正式规则：6 名在册学生（1 人免测；5 人有效）与 5 名有效成绩（0/60/90/100/120 边界）；等级 优秀/良好/及格/不及格 |
| `AUDIT_SMALL` 批次 7 | 独立小样本规则（4 名有效样本），用于管理员整体 `suppressed=true` 审计；不影响 DEMO/GB 断言 |
| 班级 4 | 2 名学生、无任何批次：用于“无规则版本覆盖某些班级”场景 |
| 报告 | 2 COMPLETED / 1 FALLBACK / 1 PENDING / 1 SUPERSEDED；其中一条 COMPLETED 的 content 写入标记 `PRIVATE_REPORT_CONTENT_MARKER` |
| AI 审计 | `LLM_CALL` / `FALLBACK_RULE` / `CONFLICT_DETECTED` / `MANUAL_REVIEW` 各 1；冲突明细/复核意见分别写入标记 `PRIVATE_CONFLICT_MARKER` / `PRIVATE_REVIEW_COMMENT_MARKER` |

## 2. 断言结果

### 2.1 模型质量仅聚合计数

`GET /analytics/admin/overview?ruleSetId=<GB>&dimension=CLASS` 的 `modelQuality`：

| 字段 | 实测 | 说明 |
| --- | ---: | --- |
| `reportsCompleted` | 2 | 报告表 COUNT，不读取 content |
| `reportsFallback` | 1 | |
| `reportsPending` | 1 | |
| `reportsSuperseded` | 1 | |
| `aiCalls` | 1 | `ext_ai_audit_log` 中 `LLM_CALL` 计数 |
| `aiFallbacks` | 1 | `FALLBACK_RULE` 计数 |
| `aiConflicts` | 1 | `CONFLICT_DETECTED` 计数（`MANUAL_REVIEW` 不计入上述三项） |

### 2.2 规则版本覆盖与分组

| 规则版本 | batchCount | classCount | validPublished | demo | levelsEnabled |
| --- | ---: | ---: | ---: | --- | --- |
| `GB_2014` | 2 | 1 | 10（批次 2 的 5 + 批次 5 的 5） | false | true |
| `DEMO_2024` | 4 | 1 | 14（批次 1 的 5 + 3 的 4 + 4 的 5 + 6 的 0） | true | false |
| `AUDIT_SMALL` | 1 | 1 | 4 | true | false |

- 三个规则版本分开统计，不把 DEMO 与正式规则混为同一趋势/覆盖；`ruleSetCoverage[].validPublished` 为各批次有效样本数之和（非去重学生数，已在 `docs/api.md` 注明）。
- 筛选生效：`ruleSetId=<GB>&classId=4` 返回 `totalStudents=0`、`validPublished=0`、`groups=[]`、`suppressed=true`；`term=<小样本学期>` 下 GB 样本为 0；`dimension=GRADE` 下 `UG1`（5 人、1 免测、有效 4）与 `未设置`（1 人、有效 1）各自分组被抑制，整体有效 5 人仍可见。
- `AUDIT_SMALL` 整体：`suppressed=true`、`metrics=null`、`grades=[]`、`scoreBands=[]`、`items=[]`，但 `ruleSetCoverage`/`modelQuality`/`classes[]`/`ruleSets[]`/`terms[]` 治理信息仍返回。

### 2.3 无个人明细 / 提示词 / 模型文本

对管理员概览原始响应字符串断言不包含：

- 学生账号/姓名/标识：`student_`、`学生甲`、`学生乙`、`学生丙`、`学生丁`、`审计学生`、`无批次学生`、`"studentId"`、`"studentName"`、`"studentLogin"`、`"login"`；
- 报告/复核/冲突文本：`PRIVATE_REPORT_CONTENT_MARKER`、`PRIVATE_CONFLICT_MARKER`、`PRIVATE_REVIEW_COMMENT_MARKER`、`"review_comment"`、`"conflict_detail"`、`"summary"`、`"content"`；
- 提示词/模型输入输出字段：`"prompt"`、`"promptVersion"`、`"desensitized_input"`、`"messages"`。

审计 `reason`（见 [admin-small-sample-audit.md](admin-small-sample-audit.md)）同样不含上述个人/模型内容，仅保留角色、筛选条件、聚合样本量、抑制标记与原因。

## 3. 结论与边界

- A16 的“模型质量/规则版本覆盖聚合、不返回个人明细/提示词、DEMO 与正式规则不混用、无覆盖班级/空数据有状态”已由测试与审计证据覆盖；
- 性能基准：管理员 5,000 人/10,000 条最差 p95 = 329.9 ms（≤1s），教师 1,000 人大班 p95 = 115.4 ms，见 [analytics-perf-5000.md](analytics-perf-5000.md)；
- 仍属阶段 2/3 收尾、**不在 W4-A 声称完成**：管理员图表 PNG 导出（W4-B）、完整浏览器 `browser_flow` 回归与 390px/键盘/读屏/灰度/打印全项核查（W4-C）、论文图形与数字统一（W5）。本证据不代表 A16/A17 全部完成。
