# 其它角色图表页巡检（2026-12-28）

问题：“还有没有相同的图表悬停糊块问题？” 对应 `docs/progress.md` 第 117 节。脚本：`tests/e2e/_chart_roles_audit.mjs`（日志 `verify.log`、结果 `results.json`）。

## 范围与方法

- 全量扫描 `frontend/src`：只有 4 个视图引入 ECharts（均通过公共 `EChart.vue` + `chartTheme()`）：
  `AdminAnalytics.vue`、`TeacherBatchAnalytics.vue`、`StudentHome.vue`、`StudentHistory.vue`；其它角色页面无图表。
- **真实数据**：学生端 `/student`、`/student/history`（切换到「可比趋势」页签，浅/深色）；教师端 `/teacher/batches/1/analytics`（真实演示库 `n=2 < 5`，被小样本抑制，0 图表）；管理端真实数据上一轮已验（仅覆盖图渲染，`n=2 < 5` 抑制其余 4 图）。
- **夹具渲染**（不改数据库/后端）：用 Playwright `page.route` 仅拦截 GET 响应，分别注入现有单测里的虚构聚合夹具：
  - 管理端 `/analytics/admin/overview*`：`suppressed=false`、`n=6`，5 个图表全部渲染；
  - 教师端 `/analytics/teacher/batches/1*`：同夹具，3 个图表全部渲染。
  每图在浅/深色下悬停，校验 tooltip 与像素。

## 结论：没有残留同类问题

### 1) 结构确认

- 4 个视图中除 `AdminAnalytics.coverageChartOption`（已改 `axisPointer:{type:'none'}`）外，其它图表均为 `trigger:'axis'` + `axisPointer:{type:'shadow'}`（学生历史趋势折线未指定 axisPointer，走默认线指示器）；
- 没有任何视图覆盖 `tooltip.backgroundColor`、`transitionDuration`、`confine`、`extraCssText`、`appendToBody` 或自定义 `axisPointer.shadowStyle`，全部继承 `chartTheme()`；
- `chartTheme()` 已统一：`transitionDuration:0`、`confine:true`、不透明 `palette.surface`、无 filter/backdrop、`shadowStyle.color = palette.hoverBand`。因此上一轮的“整块实色阴影/半透明发虚/越界”是全局单点问题，已随主题修复覆盖所有角色。

### 2) 浏览器实测（`_chart_roles_audit.mjs` 72 / 72 通过，console error 0）

| 角色/页面 | 图表 | 实测 |
| --- | --- | --- |
| 学生 `/student`（真实数据，浅/深） | 各评分项目得分条形图 | tooltip 不透明 `rgb(255,255,255)`/`rgb(23,26,25)`、`0s`、在 canvas 内；浅色悬停带白底 `(241,242,242)`，深色 `(39,42,41)`；无实色 `#E8EDEB/#2A302E` 覆盖 |
| 学生 `/student/history`（真实，浅/深，切「可比趋势」） | 总分趋势折线图 | tooltip 不透明、`0s`、在 canvas 内；无整块阴影 |
| 管理 `/admin/analytics`（夹具 `n=6`，5 图，浅/深） | 全校等级构成、全校总分数段、单项≥60 比例、各分组及格率、规则版本覆盖 | 5 图全部渲染；每图 tooltip 不透明、`0s`、无 filter、在 canvas 内 |
| 教师 `/teacher/batches/1/analytics`（真实数据） | — | `n=2<5` 被小样本抑制，0 图表（页面有抑制说明，正常） |
| 教师 `/teacher/batches/1/analytics`（夹具 `n=6`，3 图，浅/深） | 等级构成、总分数段、单项≥60 比例 | 3 图全部渲染；tooltip 同上前提全部通过 |
| 管理真实数据（上一轮） | 规则版本覆盖 | 仅渲染该图（`n=2<5`）；tooltip 不透明/0s/在 canvas 内；idle↔hover 在 tooltip 外扩 16px 之外差异 0 |

### 3) 悬停带像素核验（idle ↔ hover 差异）

- 所有 shadow 图表（教师 3 图、管理 4 图、学生 item 图，浅+深）：
  - 浅色带内像素主要为 `(241,242,242)` = `rgba(20,32,30,0.06)` 叠加 `#FFFFFF`；深色带像素 `(39,42,41)` = `rgba(232,236,234,0.08)` 叠加 `#171A19`；
  - **没有**从背景色变成不透明网格色 `#E8EDEB`（浅）或 `#2A302E`（深）的像素（`opaque_grid_from_bg = 0`）；
  - 外扩 tooltip 后最大像素差 ≤ 37（抗锯齿/柱体 hover 提亮），无大块实色矩形；
  - 表格柱体保留，网格线在带内仍可见（如学生 item：网格线 `#E8EDEB` → `(220,225,223)`）。
- 管理端规则版本覆盖（夹具）：悬停变化仅限 tooltip + 柱体自身 hover 提亮（绿色系，非灰色阴影），无轴阴影；真实数据为工具提示外扩 16px 外差异 0。
- 视觉核对：`admin-grade-light-hover.png`、`admin-item-light-hover.png`、`teacher-band-light-hover.png`、`student-item-dark-hover.png` 等 36 张 idle/hover 截图，悬停带均为极浅高亮，无“糊成一块”。

## 结论与边界

- **无需再改业务代码**：其它角色页面不存在残留的同类图表悬停缺陷；上一轮全局 `chartTheme()` 修复已覆盖教师/学生端与管理端全部图表。
- 唯一需要单图特判的仍是已处理的「规则版本覆盖」（单系列横向条铺满轴宽 → `axisPointer: none`）；其它 `shadow` 图表保持低透明度 `hoverBand` 即可。
- 边界：管理端其余 4 图、教师端 3 图的浏览器验证使用了**浏览器内夹具**（非真实数据库数据，因为当前演示库 `n=2` 触发 `n<5` 小样本抑制）；未验证真实 Firefox/Safari、触屏设备与打印机/导出场景；未改任何后端、数据库、接口、路由、页面布局。
