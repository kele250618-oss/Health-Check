# 图表数据表改侧边抽屉 + 学生历史页签修复（2026-12-30 12:52～14:16）

## 问题

1. **图表数据表挤在卡片内**：`EChart.vue` 的等价数据表原先在图表下方内联展开，`th/td { white-space: nowrap }` 使 6 列总宽超过右侧卡片（1440 下卡片 448px、1280 下 384px），触发 `.echart__table-wrap` 横向滚动并裁掉「贡献分」列；评分项增多时还会继续撑长卡片、把左列总分卡拉出大片空白。
2. **学生历史页「可比趋势」页签无法切换**：`StudentHistory.vue` 的 `HISTORY_TABS` 为 `['compare','records','appeals']`，漏掉模板里的 `trend`。点击「可比趋势」→ `activeTab='trend'` → `routeQuery.replace({ tab: 'trend' })` → `watch(routeQuery.query)` 用白名单读回时 `trend` 不合法，回退 `'compare'` 并写回 `activeTab`，页签立即弹回「成绩对比」，趋势图及其数据表不可达。

## 修复

| 文件 | 改动 |
| --- | --- |
| `frontend/src/components/EChart.vue` | 数据表由内联展开改为点击「查看数据表」打开右侧 `el-drawer`（`size="min(560px, 96vw)"`，自定义头部展示“数据表 / 图表名称 / caption 口径”）；抽屉内复用 `.echart__table-wrap` + `.echart__table`，单元格允许换行完整展示（`white-space: normal; overflow-wrap: anywhere; padding: 6px 8px`），行数多时由抽屉正文纵向滚动；按钮增加 `aria-haspopup="dialog"`，`aria-expanded` 跟随抽屉开关；新增打印专用 `.echart__print-only` 数据表（屏幕 `display:none`，`@media print` 显示；打印样式隐藏导出/查看按钮），移除 `beforeprint/afterprint` 监听。 |
| `frontend/src/components/__tests__/EChart.test.ts` | 数据表用例改为验证“按钮打开抽屉 → 头部/caption/表头/行/空值/空表 → 关闭恢复”；打印用例改为验证打印专用表完整且不依赖抽屉。 |
| `frontend/src/views/__tests__/AdminAnalyticsExport.test.ts` | 5 个图表的表格断言改为 `.echart__print-only .echart__table`；未打开抽屉不渲染 `.echart__table-wrap`；打印用例去掉 beforeprint/afterprint 切换断言。 |
| `frontend/src/views/student/StudentHistory.vue` | `HISTORY_TABS` 补入 `'trend'`，`?tab=trend` 与点击「可比趋势」均可正常切换。 |
| `frontend/src/views/__tests__/StudentHistory.test.ts` | 新增 `?tab=trend` 直达回归测试（页签为 active、趋势图渲染）。 |
| `tests/e2e/fullchain_pages_flow.mjs` | 数据表回退步骤读取 `.echart__table` 后按 `Esc` 关闭抽屉，避免遮罩拦截后续规则版本筛选与截图。 |

学生首页两列布局（`align-items: start`、左卡新增「等级定位」紧凑块、收窄列标题）为并行会话同轮改动，保留并与本抽屉配合验收。

## 验证（实跑）

- 单测：`EChart.test.ts` 9、`AdminAnalyticsExport.test.ts` 5、`StudentHome.test.ts` 5、`StudentHistory.test.ts` 11（含新增 `?tab=trend`）共 29 项通过；并行会话全量 `vitest run` 69 文件 / 566 项通过。
- 浏览器（Edge headless，真实 5173/18080，演示账号卡片登录）：
  - `student_a /student`（1920×1080、1440×900、1280×720、390×844）：卡片内不再渲染内联表（`inlineTable=false`）；抽屉宽 560px（390 下 374px），6 列完整，`wrap.scrollWidth=518=clientWidth`（390 下 332/332），越界单元格 0；10 项明细 mock 场景抽屉 10 行完整、主卡高度不随表格变化（1440 下 464px，`footToBottom=23`，无底部空白）；深浅色无白块。
  - `student_a /student/history`：点击「可比趋势」后 active=「可比趋势」、URL `/student/history?tab=trend`；抽屉 5 列 2 行完整、无横向滚动、关闭按钮关闭成功。
  - `admin /admin/analytics`（演示数据小样本抑制态仅「规则版本覆盖」图可用）：抽屉 6 列 3 行完整、深浅色正常、无横向滚动、`Esc` 关闭成功；打印媒体下 `.echart__print-only` 计算 `display:block` 且有 3 行，`.echart__toggle` 计算 `display:none`。
  - 关闭抽屉后 `aria-expanded=false`、页面可继续操作。
- 并行验收脚本 `tests/e2e/student_score_overview_verify.mjs`（已按抽屉适配）7 场景全部通过：`table(drawer)`、`voidBeyondPadding=1`、`col=true cell=true scroll=518/518 out=0`、`errors 0`。

## 证据文件

- `drawer-report.json`：学生首页/历史/管理员分析各视口（含 390、深色、10 行 mock）的 hero 高度、脚注间距、抽屉矩形/表格宽高/越界统计。
- `drawer-all-report.json`：历史页 `?tab=trend`、管理员分析抽屉逐项、打印媒体计算样式。
- `report.json`、`student-home-*.png`、`student-home-*-drawer.png`、`admin-analytics-*-drawer.png`、`history-trend-*.png`、`history-trend-drawer-1440.png`、`teacher-batch2-analytics-probe.png`。

## 边界与未验证

- 教师端两个演示批次有效样本均 <5，被既有小样本规则整页抑制图表，实库无法打开教师端数据表抽屉（同一 `EChart` 组件已在学生首页、学生历史、管理员分析验证）；管理端另外 4 个分析图同样因小样本抑制未出现，仅验证到治理图。
- 未跑 Firefox/Safari/真机；抽屉未做独立滚动条美化（沿用全局 `.el-drawer` 样式）。
- `fullchain_pages_flow.mjs` 仅静态改了关闭抽屉步骤，未在空库 seed 环境完整重跑。
- 本会话收尾时（14:16）并行会话正在新增小析桌宠相关文件（`XiaoXiPetOverlay.vue`、`useXiaoXiPet.ts`、`assistantWardrobe.ts`），存在未收口类型错误，`vue-tsc --noEmit` / `npm run build` 当前被这些非本轮文件阻塞；提交 `eb0d3a5` 已包含本轮图表抽屉、历史页签修复与对应单测（`StudentHistory.test.ts` 的 `?tab=trend` 用例为本会话收尾时新增，尚未提交）。
