# 图表悬停 tooltip / 悬停带修复证据（2026-12-28）

对应 `docs/progress.md` 第 116 节。验证脚本：`tests/e2e/_chart_tooltip_verify.mjs`（日志 `verify.log`、结果 `results.json`）。

## 根因（修复前实测）

- `frontend/src/utils/chart.ts` 的 `chartTheme().tooltip.axisPointer.shadowStyle.color` 取 `palette.grid`（`--chart-grid`：浅色 `#E8EDEB`、深色 `#2A302E`，不透明实色）。`AdminAnalytics.vue` 等图表设置 `axisPointer.type = 'shadow'`，悬停时整块绘图区被实色阴影覆盖。
- `before-coverage-hover-light.png`：`/admin/analytics`「规则版本覆盖」悬停时整个绘图区变成灰色块，柱子、网格线被压住；tooltip 位置 `y=766` 高于 canvas 顶边 `784`（向上溢出约 18px）。
- ECharts tooltip 默认 `transitionDuration: 0.4s`，出现/移动时短暂半透明。修复前 tooltip 计算样式含 `will-change: transform`、无 `confine`。

## 修改

- `frontend/src/styles/main.css`：`:root` 增加 `--chart-hover-band: rgba(20, 32, 30, 0.06);`；`html.dark` 增加 `--chart-hover-band: rgba(232, 236, 234, 0.08);`（颜色仍只在 main.css 维护）。
- `frontend/src/utils/chart.ts`：`chartPalette()` 新增 `hoverBand: cssVar('--chart-hover-band')` 并声明返回类型；`chartTheme().tooltip` 增加 `transitionDuration: 0`、`confine: true`，`axisPointer.shadowStyle.color` 改为 `palette.hoverBand`（不再使用 `palette.grid`），`backgroundColor` 保持不透明 `palette.surface`，无 backdrop-filter/filter。
- `frontend/src/views/admin/AdminAnalytics.vue`：仅 `coverageChartOption` 的 `axisPointer` 改为 `{ type: 'none' }`（`trigger: 'axis'` 与 formatter 不变）；其余 4 个图表继续使用 `shadow`。
- 测试：新增 `frontend/src/utils/__tests__/chart.test.ts`（2 项：浅色/深色分别断言 `transitionDuration === 0`、`confine === true`、`shadowStyle.color === --chart-hover-band` 且不等于 `--chart-grid`、背景为 `--chart-surface`、无 filter/backdrop 字段）；`AdminAnalytics.test.ts` 新增 1 项（覆盖图为 `axisPointer.type='none'`、其余 4 图保持 `shadow` 且 `trigger='axis'`）。

## 浏览器实测（1440 宽；admin / student_a；浅色 + 深色）

`_chart_tooltip_verify.mjs`：**33 / 33 项通过**，控制台 0 错误。

| 项目 | 实测 |
| --- | --- |
| 规则版本覆盖浅色 tooltip | `background-color: rgb(255,255,255)`、`opacity: 1`、`transition-duration: 0s`、`filter/backdrop-filter: none`；rect 在 canvas 内（tip 581..717.4 / 963.5..1069.5，canvas 297..825 / 857.5..1073.5） |
| 规则版本覆盖深色 tooltip | `background-color: rgb(23,26,25)`（#171A19，不透明）、`opacity: 1`、`transition-duration: 0s`；同样完整位于图表内 |
| 规则版本覆盖悬停切换 | 不同条形 tooltip 文本随行切换（`GB_2014 v1` 与 `DEMO_2024 v1（模拟数据）`）；顶部空白处不出现、移出图表后隐藏 |
| 规则版本覆盖无轴阴影 | 浅色 idle↔hover 在 tooltip 外扩 16px 范围外差异像素 **0**（外扩 10px 内仅 tooltip 投影）；深色同样 **0**；修复前整块灰色阴影已消失（见 `after-coverage-hover-light.png` vs `before-coverage-hover-light.png`） |
| 学生单项条形图（shadow 悬停带） | tooltip 不透明、0s、位于 canvas 内；悬停带白底像素 `(241,242,242)` = `rgba(20,32,30,0.06)` over `#FFFFFF`；网格线 `#E8EDEB` 在带内变为 `(220,225,223)` 仍可见；不存在被实色 `#E8EDEB`/`#2A302E` 覆盖的像素（见 `after-student-item-hover.png`） |
| 学生历史趋势折线图 | tooltip `rgb(255,255,255)`、`0s`、完整位于 canvas 内（tip 651..972.9 / 651.3..757.3，canvas 305..1391 / 485.3..777.3） |
| 未渲染图表 | 当前演示库有效样本 n=4 < 5：`/admin/analytics` 其余 4 图表被小样本抑制，仅“规则版本覆盖”渲染；`/teacher/growth/class`、`/teacher/batches/*/analytics` 也无图表渲染；这些图表的 option 断言由单测覆盖，shadow 样式与学生端图表共用同一 `chartTheme()` |

## 文件

- 修复前：`before-coverage-idle.png`、`before-coverage-hover-light.png`、`before-coverage-hover-light-clip.png`
- 修复后：`after-coverage-idle-light.png`、`after-coverage-hover-light.png`、`after-coverage-hover2-light.png`、`after-coverage-away-light.png`、`after-coverage-idle-dark.png`、`after-coverage-hover-dark.png`、`after-student-item-idle.png`、`after-student-item-hover.png`、`after-student-trend.png`
- 数据：`verify.log`、`results.json`、本说明

## 自动化

- `npm run typecheck`：0
- `npm test -- --run`：**47 文件 / 298 项通过**（原 295 + 新增 3）
- `npm run build`：成功（15.43s）

## 未实测

- `/admin/analytics` 其余 4 图与教师端批次分析图在当前演示库因 n<5 被抑制，未做真实浏览器悬停（其 option 保留 shadow，样式由同一 chartTheme 与学生端实测/单测覆盖）；
- 真实 Firefox/Safari、其它筛选数据集与真实触屏设备未验证。
