# 学生端「体质画像与情景模拟」新增五维素质分布雷达画像（2027-01-01～02）

> **数据变更说明（2027-01-02）**：随后已给 `student_a` 维护 男/大一 并发布 `GB_2014 v1` 国标测试（补全 7 项，总分 74.2，五维全已测）。默认最新已发布成绩不再是本目录截图里的 DEMO 86.0，本目录截图、`report.json` 及 `verify.mjs` 的真实数据断言均为 2027-01-01 当天数据状态的历史存档；最新画像与验收见 [`../growth-profile-gb2014-20270102/`](../growth-profile-gb2014-20270102/README.md)。

## 背景

用户先要「身体的素质分布画像（五角图）」，随后把该图要求落到学生端 **体质画像与情景模拟** 页（`/student/growth/profile`，`StudentGrowthProfile.vue`），并明确「按这种五角图来做，不要条状图」。最终实现为**始终五维雷达（radar-only）**：只要任一维度有已评分证据就画五维五角雷达，不再提供条形图形态；全部维度都没有已评分证据时不画图，显示空态说明。

## 改动文件

| 文件 | 说明 |
| --- | --- |
| `frontend/src/utils/growthProfileChart.ts`（新增） | 纯函数：`buildDimensionScores`（维度得分 = 该维度已评分证据 `points` 均值，四舍五入 1 位小数；无已评分证据为 `null`）、`profileChartMode`（`'radar' \| 'none'`）、`buildProfileRadarOption`（五维固定顺序 速度/爆发力/耐力/柔韧性/力量；`indicator.name = 维度名\n项目摘要`，未测轴第二行写「未测」；`value` 保留 `null`；`max` 默认 100，超 100 取整到 10 的倍数；tooltip 未测显示「未测（不按 0 分计）」）、`buildProfileChartDescription`、`buildProfileChartTable`、`profileChartTitle`、`profileChartAriaLabel` |
| `frontend/src/components/EChart.vue` | 按需引入并 `echarts.use` 注册 `RadarChart`（FR-06 R10：ECharts 一律按需注册，不整包引入） |
| `frontend/src/views/student/StudentGrowthProfile.vue` | 「五个维度」区新增 `article.profile-chart`「素质分布画像」卡片：`EChart` 传 `option / height / aria-label / aria-description / data-table / export-name`，全未测时用 `StatePanel` 空态「暂无可绘制评分的维度」；新增 `dimensionScores`、`profileChartModeValue`、`profileChartOption`、`profileChartDescription`、`profileChartTable`、`profileChartExportName` 等 computed |
| `frontend/src/utils/__tests__/growthProfileChart.test.ts`（新增） | 14 项：均值 82.5、`points=null` 排除、未测 `null`、mode、轴名含 `\n未测`、value 含 `null`、tooltip、超 100 上限、数据表/描述/标题 |
| `frontend/src/views/__tests__/StudentGrowthProfile.test.ts`（新增） | 3 项：部分已测→radar（indicator 名称与 value 精确断言）、五维齐全→完整值 + 长描述、全未测→空态不画图 |
| `frontend/src/views/__tests__/AdminAnalyticsExport.test.ts` | 第 37 行 `vi.mock('echarts/charts')` 补 `RadarChart: vi.fn()`，避免同进程注册表变化触发 mock 缺项 |

> 并行会话在本次改动期间把「五个维度」区整合为 `.profile-overview` 左右两栏（左 2 列维度卡、右画像卡，画布高 340px，长描述 `echart__description` 改为仅读屏器可见）。本改动未回退对方布局；下表验收截图与 `report.json` 均按整合后的最终页面重跑得到。

## 口径（仅展示，不改后端/数据库/评分）

- 五维来源：`GET /growth/me/profile` 的 `dimensions`（SPEED 速度、EXPLOSIVE 爆发力、ENDURANCE 耐力、FLEXIBILITY 柔韧性、STRENGTH 力量）；单列 `bodyDimensions`（BODY 身体形态）不纳入雷达。
- 维度得分 = 该维度已评分证据 `points` 的平均值（1 位小数）；接口没有现成维度分数字段，得分仅用于绘图与数据表展示，**不参与总分、优势项与关注项排名**。
- 未测维度：`value = null`（ECharts 落在中心点，连线收至中心仅为图形闭合），轴名第二行标「未测」，tooltip/长描述/数据表统一标注「未测」「不按 0 分计（缺测不补 0）」，数据表得分列显示「未测」、证据列显示「—」。
- 演示库 `student_a` 已发布成绩只有 50 米跑 + 立定跳远 → 速度 80.0、爆发力 90.0 两维已测，其余三维「未测」；「五维齐全」场景在验收脚本里通过路由级 mock `GET /growth/me/profile` 响应演示（耐力 68、柔韧性 74、力量 61），不写数据库。

## 验证

- 定向 Vitest：`growthProfileChart.test.ts` 14/14、`StudentGrowthProfile.test.ts` 3/3、`AdminAnalyticsExport.test.ts` 5/5 → **3 文件 22/22 通过**。
- `npm run typecheck`（`vue-tsc --noEmit`）exit 0；`npm run build` exit 0。
- Edge headless 实机验收（真实前端 5173 + 后端 18080 + MySQL 3307，`student_a / Demo@1234`）：
  `node docs/evidence/growth-profile-radar-20270101/verify.mjs` → **ALL_OK 15/15**（A1–A9 真实数据雷达/数据表、B1–B3 五维齐全、C1 全未测空态、D1–D2 无页面异常/无控制台报错）。
- 全量 `npm test` 期间（并行会话同时编辑小析与训练处方）出现过 2 个与本改动无关的失败文件：`StudentExtTraining.test.ts`（全量并发抖动，单跑 6/6 通过）与 `XiaoXiAssistant.test.ts`（散步位置断言 flaky）；修 mock 后 1005 项通过，剩余 4 项失败均属上述两文件。

## 产物

| 文件 | 说明 |
| --- | --- |
| `verify.mjs` | 验收脚本（Edge headless + 路由级 mock，仅测试用） |
| `report.json` | 最近一次运行结果（ok=true，15/15） |
| `profile-radar-partial.png` | student_a 真实数据：2/5 维已测的雷达卡片（速度 80、爆发力 90，其余三轴标「未测」） |
| `profile-radar-full.png` | mock 五维齐全：闭合五角雷达（82/90/68/74/61 口径中 80/90/68/74/61） |
| `profile-radar-partial-data-table.png` | 「查看数据表」抽屉：未测维度标「未测」、证据列为「—」 |
| `profile-radar-empty.png` | 全部维度未测：空态「暂无可绘制评分的维度」 |
