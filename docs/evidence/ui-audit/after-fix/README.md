# UI 问题修复复验（2026-12-26）

对照前一轮只读全量复核（`../recheck/README.md` 与 `../recheck/metrics-full.json`）记录的 6 项问题逐项修复后，在最终代码上重跑全量巡检得到的证据：**50 张截图 + `metrics-full.json`**。面向开发的变更说明见 `docs/UI问题修复变更说明_2026-12-27.md`。

## 结果总览

- 40 条登录后路由 + 6 个公开/权限场景 + 390px 全路由 40 次 + 模型控制台 4 页签与 4 处分页交互：`navErrors / pageErrors / consoleErrors / failedRequests / visibleAlerts / stuckSkeleton / horizontalOverflow1440 / narrowOverflowOrOverlap / lowText / tableOverflow1440` 全部为 **0**。
- 修复前后关键指标：

| 页面 | 修复前 | 修复后 |
|---|---|---|
| `/admin/rules/2`（1004 条区间） | 56.5 屏、50,865px、6029 个输入框、表格就绪 18.0s、全量访问 24.7～53.1s | **3.0 屏**、2,695px、127 个输入框（每页 20 条）、表格就绪 **0.5s**、全量访问 3.4s |
| `/admin/items` | 表格内部横向溢出 406px（标准来源截断、说明不可见） | **0px**，10 列全部可见，标准来源/说明省略号 + 悬浮完整提示 |
| `/admin/growth/foods` | 表格内部横向溢出 110px（最近更新/操作被裁切） | **0px**，9 列完整显示 |
| 模型控制台「占位图与日志」 | 页签 2.6 屏；切换日志溢出 128px、AI 审计溢出 18px | 页签 **1.4 屏**；两表均 **0px**，日志表超 320px 内部滚动 |
| `/admin` 390px 长动作码 | 注入 `GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW` 时溢出 12px | **0px**（长标签两行断行） |
| 审计动作中文标签 | `ANALYTICS_*` 3 个 + `GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW` 显示英文 | 全部 **中文标签**；后台 31 个成长/分析/开关动作码均已补齐映射 |
| 英文枚举残留 | `/student/growth/plan` 显示 `ACTIVE`；`/student/growth/reviews` 显示 `DONE` | 显示「执行中」「已完成」，不再出现裸枚举 |

## 逐项改动

1. `frontend/src/views/admin/AdminRuleEdit.vue`：规则行客户端分页（默认 20 条/页，可 20/50/100），页码随行数/路由/保存校验联动，新增行自动定位到所在页，删除按真实下标定位；超过 20 条才显示分页栏。
2. `frontend/src/views/admin/AdminItems.vue`：合并「计量单位 + 精度」为「单位 / 精度」，合并「适用性别 + 适用学段」为「适用人群」（两行展示），重排列宽；编码列加宽并禁止换行。
3. `frontend/src/views/admin/AdminGrowthFoodLibrary.vue`：9 列 `min-width` 收紧为 130/76/184/128/126/84/68/112/72（合计 980px）。
4. `frontend/src/views/admin/AdminExtModelConsole.vue`：切换日志改「时间 / 类型」「范围」「变更」「操作人」4 列；AI 审计表收窄列宽；两表增加 `max-height="320"` 内部滚动。
5. `frontend/src/views/admin/AdminHome.vue`：1000px 以下 `.home-grid` 用 `minmax(0, 1fr)`；审计标题/说明加 `overflow-wrap: anywhere`。
6. `frontend/src/utils/format.ts`：`AUDIT_ACTION_LABELS` 补齐 `ANALYTICS_*`、`GROWTH_*`、`FEATURE_FLAG_CHANGE`、`MODEL_ROUTE_SWITCH`、`USER_PROFILE_UPDATE` 共 31 项中文标签（映射表总计 66 项）。
7. `frontend/src/utils/growth.ts` + `StudentGrowthPlan.vue` + `StudentGrowthReviews.vue`：新增 `planStatusLabel` / `outcomeLabel`，历史计划状态与课次打卡结果统一中文显示。
8. 测试：`src/utils/__tests__/format.test.ts` 增加审计动作中文标签断言；新增 `src/utils/__tests__/growth.test.ts`。

## 验证

- `npm run typecheck` 退出码 0；`npm test -- --run` **27 文件 / 111 项全部通过**；`npm run build` 退出码 0（11.48s）。
- 备注：`/teacher/tests/5` 仍为 3.8 屏（多项目评分长表单），属内容结构而非溢出/报错，本轮未改。
