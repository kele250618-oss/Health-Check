# 简洁留白风 UI 重构、侧边栏分组折叠与深浅色主题证据

- 时间：2026-12-28 14:12～14:27（Asia/Shanghai）
- 依据：`docs/UI简洁风与深浅色主题需求文档.md`（UI-THEME-01）
- 范围：仅前端展示与主题机制；未改路由、接口、业务逻辑、权限与表单校验；保留工作区并行 V22 等未提交改动；未提交、未推送。
- 环境：Vite dev `http://127.0.0.1:5173`、后端 `http://127.0.0.1:18080`、MySQL 3307；Playwright Core + 本机 Edge（无头）；真实登录 `admin`/`teacher1`/`student_a`（演示密码），仅访问页面、打开弹窗/通知，未提交业务表单或改账号资料/密码。

## 1. 自动化验证

命令在 `frontend` 目录执行（使用项目 DSH Node；TEMP/TMP 指向临时目录并在结束后清理）：

| 命令 | 实际结果 | 日志 |
|---|---|---|
| `npm run typecheck` | 退出码 0 | `typecheck.log` |
| `npm test -- --run` | **46 文件 / 273 项全部通过，0 失败**，13.20 s（最终复跑） | `vitest-full.log` |
| `npm run build` | 退出码 0，Vite 9.24 s（最终复跑） | `build.log` |
| 定向：`LoginView` + `AppLayoutSidebarGroups` | 2 文件 / 17 项通过（LoginView 8 + SidebarGroups 9） | 运行输出 |
| 定向：SidebarGroups / AccountMenu / Notifications / useTheme / EChart | 5 文件 / 33 项通过 | 运行输出 |

本轮新增/扩展测试：`AppLayoutSidebarGroups.test.ts` 扩为 9 项（管理端 4 组 + 顶层 3 项、学生端 2 组 + 顶层 4 项、教师端 2 组 + 顶层 1 项、分组折叠/键盘/持久化/激活圆点、桌面折叠 tooltip、主题按钮顺序与 AppLogo 动态主题、已持久化状态、直接进入子路由自动展开且不写死默认状态）；另有此前已存在的 `useTheme.test.ts` 5 项、`EChart.test.ts` 8 项覆盖主题持久化/系统监听与图表重建。

## 2. 浏览器验收结果

脚本：`check-theme-sidebar.mjs`、`check-login-chart.mjs`；完整数据 `results.json`、`run2.log`、`login-chart.log`；截图 14 张。

已断言通过：
- 浅色侧栏 `rgb(248,249,249)`、右边框 `1px rgb(230,233,232)`；激活胶囊 `rgb(231,235,234)`、圆角 10px、字重 600、无左侧色条；分组标题 40px/14px/500、10px 圆角；子项 38px/13px、左内边距 24px、图标 16px，1px 引导线宽 1px、位于分组内 `left:6px`（距侧栏左约 20px）；顶层图标 18px；角色胶囊 999px；徽章为 11px 主色浅底胶囊（`rgb(233,241,239)`/`rgb(14,92,79)`，深色为 `rgba(95,183,165,0.14)`/`rgb(95,183,165)`）；顶栏主题按钮 32×32、圆角 8px，位于通知铃铛左侧。
- 分组：管理端 `基础与权限 / 系统运维 / 训练与营养 / 教学视角` 4 组 + 顶层 3 项；学生端 `综合提升 / 健康指导` 2 组 + 顶层 4 项（含授权设置）；教师端 `教学与成长 / 训练治理` 2 组 + 顶层「学生成绩登记」；`routes` 中角色可见菜单项数 15/12/6 与单测一致。初始仅展开当前路由所在组；点击可收起/展开；收起当前组时标题显示主色圆点；路由变化自动展开目标组；多组可同时展开；localStorage 按角色持久化。
- 桌面折叠：`shell--collapsed`、`64px` 侧栏、分组与标题不渲染、15 个 `.menu-item` 保留、标签隐藏、hover 显示 tooltip「系统治理台」。
- 主题：浅色页面 `rgb(246,247,247)`、卡片 `rgb(255,255,255)`、Logo 默认深色；点击后 `html.dark`、页面 `rgb(16,18,17)`、卡片 `rgb(23,26,25)`、侧栏 `rgb(19,22,21)`、激活 `rgb(35,43,40)`、Logo `brand--light`、meta `#101211`、localStorage `hc.theme=dark`；刷新在 DOMContentLoaded 时已是 `dark`（无先白后黑）；`system` 模式 `matchMedia` 变化实时切换，存储为 `system`。
- 深色组件/页面：登录页（页面/卡片/输入框 `#101211`/`#171A19`，Logo 浅色文字）、通知面板（`rgb(23,26,25)`、圆角 12px）、账号表格（行 `rgb(23,26,25)`、表头 `rgb(29,33,32)`）、新建账号弹窗（`rgb(23,26,25)`、12px）、分析页 ECharts（`--chart-surface #171A19`、`--chart-grid #2A302E`、`--chart-axis #8A9491`）；深色白块扫描 0；页面 JS/console 异常 0。
- 图表切换：分析页在深→浅→深切换时 canvas 重新绘制（暗色 80×80 采样 6400 个非白像素，浅色 358 个，切回暗色恢复 6400），无异常。
- 学生端深色直接访问 `/student/growth` 自动展开「综合提升」；访问附近运动场所无横向溢出/无白块；教师端直接访问 `/teacher/growth/adjustments` 自动展开「教学与成长」；390px 移动端主题与菜单按钮可见、抽屉可打开、0 横向溢出、深色页面背景正确。
- 登录页 `AppLogo` 动态主题：浅色故事区 `brand` 深字 `rgb(26,29,28)` / 背景 `rgb(248,249,249)`；深色故事区 `brand brand--light` 浅字 `rgb(242,245,244)` / 背景 `rgb(19,22,21)`（`check-login-logo.mjs`）。
- 硬编码色值扫描：`frontend/src` 除 `useTheme.ts` 中同步 `meta[name=theme-color]` 的两个常量外，无 `#hex`/`rgb()`/`rgba()`；`main.css` 为唯一令牌来源（打印块除外）。

## 3. 本轮修正的真实缺陷

1. 顶层根入口（`/admin`、`/student`、`/teacher`）与具体菜单项会同时匹配激活，导致双激活胶囊；已改为按最长/精确匹配选择唯一激活项。
2. 首次进入顶层入口时把未访问分组默认 `false` 写进 localStorage，导致之后直接进入该分组子路由时被误判为“用户手动收起”；已改为默认展开不落盘，仅用户切换或路由变化触发展开时持久化。
3. 品牌 `AppLogo` 在侧栏与登录故事区固定 `light`；已改为按 `resolvedTheme` 动态传入（深色浅字、浅色深字）。
4. 主题按钮原在铃铛右侧；已移至通知铃铛左侧，保持 32×32 同风格与 focus-visible。
5. 旧 `--radius-lg=12px` 与规范冲突；已新增 `--radius-xl=12px`、`--radius-lg=10px`、`--radius-sm=4px`，并把 133 处卡片/弹窗/抽屉旧引用迁移至 `--radius-xl`，菜单项使用 `--radius-lg`。

## 4. 边界

- 未运行完整 `browser_flow`/`growth_flow`/`analytics_flow`/全链路 E2E、性能基准、真实模型/高德；本轮浏览器为定向 UI 验收。
- 未改后端、数据库、路由、接口、权限或表单校验；未新增依赖；未提交/推送。
- 工作区并行 V22 通知硬化/公告变更等未提交内容保留；本轮改动本身也未提交，当前不是最终冻结基线。
