# FR-06 R02 / A17 自动化可访问性、打印与缩放验收补证（当前构建，2026-12-28）

> 取证时点：**2026-12-28 13:43:20–13:48:50（Asia/Shanghai）**；完整运行 + admin 段重跑合并（见 §2）。
> 被测对象：**当前运行态 5173 Vite dev（13:02 启动，含外部会话未提交 UI 修复）+ 18080 后端（13:39 重启后恢复）**；代码 HEAD = `d5b2387`（V26/V22 前的当前构建，**未最终冻结**）。
> 本目录只写新证据，**未修改/未覆盖旧 `docs/evidence/a17/`（2026-12-27）**、未改生产代码/迁移/测试、未提交/未写业务数据。
> 结论口径：核心键盘/打印/ARIA/390/200% 自动化项大多通过；**仍存在 GAP 与未验证项，不能写 “A17 全部通过”**；真实读屏/物理打印/跨浏览器未验证。

---

## 1. 结果摘要

完整结构化结果：[`results.json`](results.json)；控制台日志：[`a17-accessibility-latest.log`](a17-accessibility-latest.log)；环境基线：[`env.json`](env.json)。原始分次运行归档于 [`raw/`](raw/)（完整运行首轮 + admin 重跑）。

| 状态 | 数量 | 说明 |
| --- | ---: | --- |
| PASS | 147 | 自动化断言通过 |
| GAP | 31 | 观察到的缺口/缺陷或需 lead 决策项（**非 PASS**；按页面重复计数，去重见 §5） |
| MANUAL | 18 | 截图/PDF 已产出，需人工目视确认（本会话模型不支持图片输入，AI 未代替目视） |
| UNVERIFIED | 5 | 当前环境无法验证（真实读屏、物理打印、Firefox/Safari/真实手机、axe-core） |
| FAIL / ERROR | 0 / 0 | 合并后无断言失败/执行异常 |

**A17-current 结论（供 lead 合并）**：
- 键盘全程（登录、分组侧栏导航、搜索 Ctrl+K、公告弹层、账户菜单、教师批次/管理员四筛选、学生历史 4 页签/数据表/抽屉、导出 PNG、打印、返回/刷新/后退）自动化通过；无键盘陷阱；抽屉/公告/账户菜单 Esc 回焦通过；**搜索 Esc 关闭后焦点落回 body（新 GAP）**。
- 打印媒体：教师/管理员端 `.sidebar`/`.topbar`/`.no-print`/筛选区/页头按钮/图表按钮隐藏、3 图 3 表 / 5 图 5 表 + 口径说明可见、beforeprint/afterprint 正常、6 份 A4 PDF 生成成功、A4 宽无横向溢出；**当前构建 PageHeader 改为 PageHelpTip 后，打印时“页面说明”按钮仍在且原 description 正文不再打印（新 GAP，6 页）**；学生端操作按钮仍未 `.no-print`（旧 GAP 延续）。
- 灰度/色觉模拟（achromatopsia/deuteranopia）：等级/状态可经文字、数值、位置、数据表区分；chart-3/4 柱色对白底偏低（附注）。
- 390/200%：教师、管理员、学生历史、GB 等级带均无横向溢出；**`/student` 390 仍记录 `scrollWidth=481`（旧 a17 同一观察项，见 §5-G）**；720px（200% 页面缩放等效）均通过。
- DOM/ARIA/可访问树：21 份 ariaSnapshot；可见交互控件均有可访问名称（**旧 a17 的 390 移动端“退出”无名称问题已修复**：退出登录进入账户菜单，名称为“退出登录”，390 全部控件有名称）；图表 role=img/aria-label/aria-describedby/长描述/数据表语义均通过；**真实读屏未验证**。
- R02 第 6 条（ECharts `AriaComponent`/decal、reduced-motion 关闭 ECharts 动画）仍未实现（GAP）。
- 物理打印/原生“另存为 PDF”对话框、真实读屏、Firefox/Safari/真实手机：未验证。

---

## 2. 被测构建、时点与并发环境（重要）

- **HEAD**：`d5b23876dee5a133eebbbe464ba5a79a2f37ccca`（2026-12-28 03:24，EXAM-03/FR-07/FR-08/通知偏好/SSE 收口）；**未最终冻结**。
- **5173**：当前 Vite dev（PID 7292，13:02 启动；源码含外部会话 5 个未提交 UI 修复与 V22 通知偏好增强改动）；**18080**：13:02 启动的 d5b2387 后端/V21 jar，**约 13:39 被外部 final-freeze 会话重启/切换为 PID 24816**；13:39:26 起 `/api/v1/auth/demo-accounts` 恢复 200。后端切换期间（约 13:36–13:39）曾出现登录页 500/超时，已按“环境中断”处理，未写成产品缺陷。
- **取证窗口**：完整运行 **13:43:20–13:46:59**（env 捕获 13:43:39，HEAD/目标文件哈希见 `env.json`）；admin 段重跑 **13:47:41–13:48:50**。前端源码自 **13:42:11** 后未再变化（AppLayout 最近改动 13:40:45、AdminExtModelConsole 13:42:11 均早于完整运行；AdminExt 非 A17 目标）。两轮间无源码变化，故合并结果有效；原始分次结果/日志保留在 `raw/`。
- **取证时未提交改动**（`git status` 约 246 项，多为 docs/evidence 归档）：A17 目标文件中 **`frontend/src/layouts/AppLayout.vue`（13:40:45，侧栏分组/账户菜单/搜索/公告）与 `frontend/src/styles/main.css`（13:01:23，表格行底色）相对 HEAD 有改动**；其余目标文件（EChart/StudentHome/StudentHistory/TeacherBatchAnalytics/AdminAnalytics/GradeScaleBand/PageHeader/PageHelpTip/FeatureSearch/NotificationPanel 等）与 HEAD 一致；目标文件 mtime/SHA-256 见 `env.json`。另有未提交：`NotificationPreferencesDialog.vue`/`notification.ts`/`AdminExtModelConsole`/`AdminGrowthTemplates`/`StudentGrowthPlan`/`TeacherBatch`、`AppLayoutSidebarGroups.test.ts`。
- **并发与稳定性事故（如实记录，不写成产品缺陷）**：
  - 13:24–13:28、13:36–13:39、13:49 起有外部 Maven/Vitest/性能基准运行；A17 在确认无 Maven/Vitest 的窗口执行（完整运行 13:43–13:47、admin 重跑 13:47–13:48 期间无 Maven/Vitest 进程；13:49 后外部又启动 Maven）。
  - 13:40:45 外部编辑 AppLayout 时 Vite HMR 曾短暂出现 `_ctx.groupHasActiveItem is not a function`（模板先于脚本更新），导致一次预跑中学生历史空白；随后外部修复（现为 `groupIsActive`），未计入本证据结果。
  - 完整运行首轮在 admin-gb 模拟页遇到 Vite 500（外部并发编辑/重载）导致 `open('/admin/analytics')` 超时；admin 段于 13:47:41 单独重跑通过并合并（`raw/results-admin-rerun-1347.json`）。
- **取证后变化（未纳入本证据）**：13:49:46–13:50:23 外部 final-freeze 会话继续修改 `frontend/src/main.ts`（13:49:46）、`App.vue`（13:49:48）、`styles/main.css`（13:50:02/13:50:23）并新增 `composables/useTheme.ts`（主题/UI 收口）；A17 取证窗口为 13:43:20–13:48:50，`main.css` 取证时为 13:01:23 版本（AppLayout 13:40:45）。若最终以 13:50+ 源码冻结，需在最终 commit 上复跑（打印样式、对比度、主题可能受 main.css/useTheme 影响）。
- **开发库**：`health_check` 在取证期间由外部 final-freeze 会话执行 **V21 → V22（notification preferences dnd and channels）** 迁移；业务表 43 张。A17 页面/接口不依赖 V22 新字段；取证前 V21、收尾时 V22，均按只读演示库使用。演示数据：2 个 DEMO 批次各 2 人已发布（n=2<5 抑制）、无 GB 批次、`score_appeals=0`；非抑制态/GB 由**浏览器路由拦截合成夹具**验证（夹具在 `fixtures/`，不代表开发库实时数据）。
- **只读边界**：未提交表单、未点击确认/申诉/撤回/标已读；仅认证 `POST /api/v1/sessions`（9 次登录，脚本 `WRITE-REQUESTS` 统计）；统计页访问按既有设计写 `ANALYTICS_*` 审计。业务表行数取证前后不变（tests 4、results 8、reports 4、batches 2、members 5、users 12、notifications 5、score_appeals 0、exemptions 1）；`audit_logs` 1283→1502（A17 9 次登录与统计访问 + 外部 D1/final-freeze 并发活动，非全部为 A17）。未调用真实模型/高德，未新增依赖；未改旧 `docs/evidence/a17/`、未改共享文档或生产代码。

---

## 3. 范围与复现命令

### 3.1 覆盖页面/状态

| 页面/状态 | 数据来源 | 检查重点 |
| --- | --- | --- |
| 登录 + 顶栏壳层 | 真实开发库演示账号 + 现有通知（2 条） | 键盘登录；搜索 Ctrl+K；公告弹层；账户菜单（1440/390）；页面说明按钮；ARIA 名称 |
| `/student` | 真实开发库（student_a；DEMO 无等级） | Tab 循环/焦点/数据表/页签/打印/390/720/灰度 |
| `/student` GB 等级带 | 路由拦截真实响应，仅替换 GB 规则/等级契约 | 等级带文字/阈值/aria-hidden/灰度/色觉/390/720 |
| `/student/history` | 真实开发库（2 条已发布；当前构建 4 页签） | 选择器/交换/趋势数据表/抽屉/新增“成绩确认与申诉”页签只读切入/打印/390/720/灰度 |
| `/teacher/batches/1,2/analytics` | 真实开发库（n=2<5 抑制） | 抑制态、批次键盘切换、打印、返回/刷新、390/720 |
| `/teacher/batches/1/analytics`（teacher2） | 真实 403 | 错误态 role=status、重试按钮键盘可达 |
| `/teacher/batches/1/analytics` GB 非抑制 | 路由拦截 `fixtures/a17-teacher-gb-analytics.fixture.json`（n=6） | 6 KPI/3 图/数据表/PNG/打印/PDF/灰度/390/720 |
| `/admin/analytics`（真实） | 真实开发库抑制态 + 切 GB_2014 空态 | 覆盖表、口径说明折叠、打印、四筛选/刷新/返回、390/720 |
| `/admin/analytics` GB 非抑制 | 路由拦截 `fixtures/a17-admin-gb-overview.fixture.json`（n=11） | 7 KPI/5 图（含分组对比）/5 表/PNG/打印/PDF/灰度/390/720 |

> 合成夹具仅通过 `page.route` 注入，不写数据库；真实开发库页面（抑制/403/空态/真实学生历史）仍按实际响应验证。非抑制态与 GB 等级带均标注为合成夹具。

### 3.2 复现命令

```powershell
$node = 'C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
# 项目根目录；确认 5173、18080 可用且无 Maven/Vitest/其它浏览器验收并发
# 1) 完整运行（约 3.5 分钟；结果写 results.json + 日志）
& $node 'docs/evidence/a17-current-20261228/scripts/a17_accessibility.mjs' *> 'docs/evidence/a17-current-20261228/a17-accessibility-latest.log'
# 可选：仅某段（调试/环境中断时分段重跑，结果可用 A17_RESULTS 另存后合并）
#   $env:A17_ONLY='shell,student,teacher,admin,sr'; $env:A17_RESULTS='results-part.json'
```

- 脚本：`scripts/a17_accessibility.mjs`（自包含夹具、断言、截图/PDF/ARIA 收集；`A17_BASE` 默认 `http://127.0.0.1:5173`、`EDGE_PATH` 可覆盖）。
- 原始分次结果：`raw/results-full-partial-1343.json`（含首轮 admin 失败前的全部 student/teacher/shell/sr + admin 前半）、`raw/results-admin-rerun-1347.json`（admin 完整 41 PASS/9 GAP/5 MANUAL）、`raw/full-run-partial-1343.log`、`raw/admin-rerun-1347.log`；最终 `results.json` 以 admin 重跑替换首轮 admin 段（student/teacher/shell/sr 保留完整运行），`a17-accessibility-latest.log` 为拼接后的合并日志。
- 旧证据 `docs/evidence/a17/` 未被脚本写入（`OUT` 为新目录）；脚本无 git 写操作。

---

## 4. 已自动化通过（PASS 要点）

### 4.1 键盘与壳层（58 键盘 PASS + 6 shell PASS）

- 登录键盘：Tab→账号→Tab→密码→Tab→登录系统→Enter（student_a/teacher1/teacher2/admin）。
- **当前构建新壳层**：
  - 顶栏：搜索触发 `aria-label="搜索功能（Ctrl+K 或 Cmd+K）"`、公告铃铛、账户入口 `aria-label="账户菜单：学生甲"`、`aria-expanded` 初值 false；直接退出按钮不再出现在顶栏（`退出登录` 位于账户菜单，修复旧 a17 390 移动端退出无名称问题）。
  - 全局搜索：Ctrl+K 打开 `role=dialog`/`aria-modal=true`/`aria-label="搜索功能"`，焦点入输入框（`role=combobox`、`aria-label="搜索功能"`）；输入“改密”命中 1 项“个人中心”；`aria-live` summary=“找到 1 项”；Esc 关闭、`aria-expanded=false`。**Esc 后焦点为 body（GAP）**。
  - 公告弹层：Tab 10 步到铃铛→Enter 打开 `role=dialog`/`aria-modal=true`/`aria-label="公告"`，初始焦点在弹层内，关闭按钮“关闭公告”，公告列表 `aria-label="公告列表"`；Esc 关闭并回焦铃铛（只读，未标已读）。
  - 账户菜单：Tab 到入口→Enter 打开 `role=menu`（aria-label“账户菜单”），菜单项“个人中心/切换账号/退出登录”，焦点入首项，ArrowDown→“切换账号”，Esc 关闭并回焦；390 下菜单 `rect x=166,right=382` 在视口内且 4 步可达；Esc 回焦。
  - 页面说明（PageHelpTip）：按钮文本“页面说明”，`aria-label="查看页面说明：…"` 含 description 全文（学生首页 41 字符）。
- 分组折叠侧栏：`/student` 第 3 次 Tab 到“历史成绩与对比”Enter 导航；`/admin` 按名称 Tab 到“统计分析与可视化”Enter 导航；分组按钮 `aria-expanded`/`aria-controls` 正常；移动菜单 Enter 打开→焦点“收起菜单”→Tab 到“我的体测”分组按钮→Esc 关闭回焦“打开菜单”（侧栏 inert/aria-hidden 同步）。
- Tab 循环/焦点：学生首页 24 焦点（第 25 步回起点；首个 main 焦点第 12 步）、教师 GB 24（第 25 步；main 第 11 步）、管理员 GB 33（第 34 步；main 第 13 步）；全部键盘焦点 `:focus-visible=true` 且有可见指示（按钮/链接/区域 outline≥2px；输入框/选择器 wrapper 焦点环；标签页 inset box-shadow）；无键盘陷阱。
- 数据表：`查看数据表` Enter 展开（aria-expanded/controls/region display:block/caption/行列）→Tab 聚焦 `role=region`（outline 2px）→Shift+Tab 回按钮→Enter 收起（display:none，隐藏区域不再可聚焦）；学生首页 2×6、学生历史趋势 2×5、教师 GB 4×4、管理员 GB 4×4、管理员真实覆盖表 3×6。
- 页签：学生首页/历史 Arrow 切换；历史当前 4 页签（成绩对比/可比趋势/全部记录/**成绩确认与申诉**）；ArrowRight 切入申诉页签，只读面板/按钮可见、未点击/未提交。
- 选择器：教师批次 1→2；管理员规则版本 GB_2014（空态 role=status）、学期/班级 Enter 展开 Esc 收起、聚合维度→按专业；刷新保持筛选；返回治理台+后退重置默认；学生历史基准选择器 Enter/Esc 焦点保持。
- 导出 PNG（mock 图表键盘触发）：教师 `班级等级构成.png` 36,757 字节；管理员 `全校等级构成_GB_2014-v1_…_20261228-1330.png` 37,470 字节，PNG 魔数有效。
- 抽屉：学生历史“查看拆解与报告”→role=dialog、“关闭此对话框”、焦点 `.el-drawer__sr-focus`；10 次 Tab 不逃逸；Esc 关闭并回焦触发按钮。
- 403 错误态：teacher2 → “您未被授权访问该班级”，role=status，重试按钮键盘可达，无数据泄露。

### 4.2 打印/PDF（8 PASS + 8 GAP；6 PDF）

- 打印媒体（794px A4 等效）：教师/管理员 `.sidebar`/`.topbar`/`.no-print`（筛选区+页头按钮）/`.echart__toggle`/`.echart__actions` 全部 `display:none`；图表 canvas 与数据表可见；A4 页 `scrollWidth=innerWidth`。
  - 教师 GB：3/3 表 + 3/3 canvas；管理员 GB：5/5 表 + 5/5 canvas + 口径说明；管理员真实抑制态：覆盖图 1 表 + 口径说明；教师真实抑制态：保留“样本不足，已隐藏”。
  - beforeprint/afterprint：教师 3/3 表展开→恢复 0；管理员 5/5→0；`page.pdf()` 期间也触发 beforeprint 1 次。
- **PDF（Chromium A4 printToPDF，`%PDF-` 校验）**：`teacher-suppressed.pdf` 71,638；`admin-suppressed.pdf` 212,735；`teacher-gb.pdf` 273,732；`admin-gb.pdf` 370,825；`student-home.pdf` 305,267；`student-history.pdf` 128,280 字节。
- **新 GAP（当前构建）**：PageHeader 将 description 改为 `PageHelpTip` 后，打印媒体下 `.page-help` 按钮仍可见（`页面说明`），而范围/口径 description 正文不再打印（仅在 aria-label 中）——学生首页/学生历史/教师抑制/教师 GB/管理员抑制/管理员 GB 共 6 条 `P-*-HELP-PRINT`。建议 `.page-help` 加 `.no-print` 并在打印时输出描述文本或打印专用说明块。
- **旧 GAP 延续**：学生端无“打印本页”按钮、操作按钮未 `.no-print`（`P-STUDENT-BUTTONS`、`P-STUDENT-HISTORY-BUTTONS`）。
- 物理打印/原生另存为对话框：见 §6。

### 4.3 灰度/色觉（5 INFO + 3 MANUAL）

- CDP `Emulation.setEmulatedVisionDeficiency`：achromatopsia + deuteranopia；`grayscale/` 10 张。
- 等级带：名称/阈值/当前总分/差距/“当前”chip 均为文字；色带/色块 aria-hidden，图例 aria-label；GB 合成下当前“良好”、距“优秀”差 4.0 分。
- 图表：等级构成 x 轴等级名+柱顶人数/占比；分数段/单项数值标签+y 轴名称；分组对比标签；数据表冗余；状态标签文字+圆点。**不单靠颜色**；chart-3（2.09:1）/chart-4（1.65:1）对白底偏淡（黑白/低视力风险，见 §5-F）。
- 可辨性最终判断为 MANUAL（AI 未读图）。

### 4.4 390px 与 200% 缩放（21 PASS + 1 GAP + 6 MANUAL）

- 独立 context 在 390×844 与 720×900（1440 窗口 200% 页面缩放等效）加载；键盘展开首图数据表后测溢出/容器滚动。
- 通过：`/student` 720、`/student/history` 390/720、GB 等级带 390/720、教师抑制 390/720、教师 GB 390/720、管理员抑制 390/720、管理员 GB 390/720：`scrollWidth ≤ innerWidth`、无未裁剪溢出、筛选控件无重叠；390 表容器：管理员真实覆盖表 `470/322`、管理员 GB `322/322`、教师 GB `330/330`、学生首页 `421→容器`；320+ 宽控件不遮挡。
- **GAP（旧 a17 同项）**：`/student` 390 记录 `scrollWidth=481 > 390`；诊断 `hero-grid` 容器 358px 但单列轨道 465px（hero-card/chart-card 同宽 465，chart-card/echart 也 +70/-91px）；`responsive/student-home-390.png`。该项在当前脚本新建 context 两次运行均复现（13:43、13:46）；建议人工在真实 390 浏览器窗口复核并查 `.hero-grid` 子项 min-content（hero-card meta/score/top 或 chart-card 内容）。
- **200% 文本缩放边界**：字号令牌为 px（`--text-*`），根字号 16→32px 时 `.page-head p` 仍 12px；浏览器“仅文本缩放”不放大本站文字；A17 用 720px 等效页面缩放验证；真实 Ctrl+加号/系统文本缩放未执行（见 §6）。

### 4.5 DOM/ARIA/可访问树（34 ARIA PASS + 13 GAP；21 份 ariaSnapshot）

- 可见交互控件均有可访问名称：登录、学生首页/历史/GB、教师抑制/403/GB、管理员抑制/空态/GB、390 首页；**390 不再有空名称**（旧 a17 的移动端退出按钮问题已由账户菜单修复）；无重复 id。
- 图表：`role=img`+`aria-label`；`aria-describedby` 目标可见长描述；`aria-expanded`/`aria-controls`；数据表 `role=region`、`tabindex=0`、caption、`th scope=col` 全通过（学生首页 1、学生历史 1、教师 GB 3、管理员抑制 1、管理员 GB 5）。
- 语义/地标：`main=1`、`nav aria-label="主菜单"`、`aside=1`；错误/空态 `role=status`；口径 `role=note`；搜索/公告 `role=dialog`+`aria-modal=true`+aria-label（Element Plus 把 role 放 `.el-overlay-dialog`）；账户菜单 `role=menu`/`menuitem`；搜索 `combobox`/`listbox`/`option`/`aria-activedescendant`/`aria-live`。
- 可访问树：`aria/` 21 份 YAML（login、shell-search、shell-notification-panel、shell-account-menu-390、student-home、student-home-table-open、student-home-390、student-history、student-history-trend-table-open、student-history-drawer、student-history-appeals、student-gb-levelband、teacher-suppressed、teacher2-403、teacher-gb-mock、teacher-gb-table-open、admin-suppressed、admin-suppressed-table-open、admin-gb-empty、admin-gb-mock、admin-gb-table-open）+ Tab 顺序 JSON + 对比度 JSON。
- 附注：可访问树累计 256 个无名 `img` 节点（Element Plus 图标 SVG 未统一 aria-hidden）；建议统一隐藏装饰图标。
- **真实读屏未验证**（见 §6）；读屏逐行读表未验证。

### 4.6 附注：色彩对比度（3 GAP + 3 INFO）

- 抽查提示/meta 类选择器：student-gb 4/8、teacher-gb 25/25、admin-gb 25/25 低于 4.5:1（0 个 <3:1；`.page-head p` 已由 PageHelpTip 取代后不再被抽样）；主要来自 `--color-text-tertiary #8C9794`（白底 3.01:1、页面底 2.78:1）用于 11–14px 提示/说明/meta；chart-1 7.89、chart-2 3.93、chart-3 2.09、chart-4 1.65（对白底）。建议加深三级文字/浅色柱体或加描边/图案。A17-current 未改代码。

---

## 5. GAP 汇总（去重；31 条 → 9 类）

| # | 问题 | 记录 | 说明/建议 | 旧 a17 状态 |
| --- | --- | --- | --- | --- |
| A | **PageHelpTip 打印缺口（当前构建新增）**：打印时“页面说明”按钮仍可见；原可见 description 不再出现在纸张（仅 aria-label） | `P-*-HELP-PRINT` ×6 | 建议 `.page-help` 加 `.no-print`，并在打印时保留页面说明正文或打印专用块 | 旧版无 PageHelpTip（旧版打印含 `.page-head p` 描述文字） |
| B | 学生端打印：无“打印本页”按钮、操作按钮未 `.no-print` | `P-STUDENT-BUTTONS`、`P-STUDENT-HISTORY-BUTTONS` | 与旧版相同；建议加 `.no-print`（或 R02 范围明确限教师/管理员） | 延续（未修） |
| C | 搜索 Esc 关闭后焦点回 body，未回搜索触发按钮 | `K-SEARCH-FOCUS-RETURN` | 当前构建新增搜索；建议 `closeSearch` 后恢复触发元素焦点（公告弹层/账户菜单已正确回焦） | 新增（旧版无全局搜索） |
| D | 无 skip link；SPA 路由切换焦点不入 `<main>`（停留在侧栏链接） | `ARIA-SKIP-*` ×9、`K-ROUTE-FOCUS`、`SR-SKIP` | 到 main 前需 11–13 次 Tab（分组侧栏后较旧版减少）；建议 skip link + `router.afterEach` 聚焦 h1/main | 延续（未修） |
| E | 教师/管理员分析页标题层级 h1→h3（无 h2） | `HEAD-teacher-gb-mock`、`HEAD-admin-suppressed`、`HEAD-admin-gb-empty`、`HEAD-admin-gb-mock`、`SR-HEADINGS` | 学生首页/历史当前层级正常；建议 h3→h2（同步样式） | 延续（未修） |
| F | 低对比文本（tertiary 3.01/2.78；chart-3/4 2.09/1.65） | `CONTRAST-*` ×3、`CONTRAST-CHART-*` | 附注（非 R02 明文）；建议加深三级文字/浅色柱体 | 延续 |
| G | `/student` 390 横向溢出（`scrollWidth=481`，hero-grid 轨道 465） | `Z-OVERFLOW-student-home-390` | 2 次运行复现；旧 a17 亦记录同值；建议人工在 390 实窗复核并查 hero-grid 子项 min-content；本轮未改代码 | 延续（未修） |
| H | ECharts 内部 `AriaComponent`/decal 未启用；reduced-motion 下 ECharts 动画未关闭（R02 第 6 条） | `R02-ECHARTS-ARIA-DECAL`、`R02-REDUCED-MOTION` | CSS 动画压缩已动态验证；等价方案（容器 name/description+数据表）自动验证有效；是否接受等价方案/补实现需 lead 决定 | 延续（未修） |
| I | 管理员筛选不 URL 持久化；装饰 SVG 无名 img 256；模板 `Tab undefined 位置` 文案 | `ADMIN-FILTER-PERSIST`、`SR-UNNAMED-IMG`、`K-FILTER-TERM-CLASS-DIM` | 现有设计/附注；`undefined` 仅为该断言 detail 文案（dimSel.steps 未记录），不影响断言 | 延续/文案 |

**旧 a17 已修复/改善项（当前构建）**：① 390 移动端“退出”按钮无名称 → 已改为账户菜单“退出登录”（390 全部控件有名称）；② 侧栏改为分组折叠，到 main 的 Tab 次数 16/10/18 → 12/11/13；③ 学生历史新增第 4 页签“成绩确认与申诉”键盘可达、标题层级正常；④ 搜索/公告/账户菜单具备 dialog/menu 语义与 Esc 回焦（搜索回焦除外）；⑤ 旧版 `.page-head p` 低对比文本被 PageHelpTip 替换（但引入打印缺口 A）。

---

## 6. 未验证项（不得写成通过）

1. **真实屏幕阅读器**（NVDA/JAWS/Narrator）：本机未安装 NVDA/JAWS；Narrator.exe 存在但未启动。未做真实读屏逐行读表、焦点播报、加载/筛选/实时未读更新播报。→ `SR-REAL`、`SR-TABLE-READING` UNVERIFIED。
2. **物理打印 & 浏览器原生“另存为 PDF”对话框**：未连接打印机、未打开 Edge 打印预览/另存为、未做真实黑白打印。PDF 由 Chromium `page.pdf()`（A4）生成；逐页版面/黑白可辨需人工目视。→ `P-PHYSICAL` UNVERIFIED。
3. **Firefox / Safari / 真实手机**：仅本机 Edge 159 无头（Chromium）；未验证 iOS/Android 真机、Firefox/Safari；A17 浏览器范围/物理打印是否硬验收属 D10。→ `SCOPE-BROWSERS` UNVERIFIED。
4. **真实 200% Ctrl+加号 / 系统文本缩放**：以 720 CSS px 等效页面缩放 + 根字号探测代替；未实际操作浏览器缩放/系统文本大小。
5. **axe-core**：按无新增依赖约束未引入。→ `SCOPE-AXE` UNVERIFIED。
6. **人工目视**：本会话模型不支持图片输入；焦点环显著性、灰度/色觉可辨、A4 版面截断/分页、390 版面遮挡均未由 AI 目视确认（18 条 MANUAL，见 §7）。

---

## 7. 需人工确认（MANUAL，18 条）

- 焦点截图：`screenshots/focus-*.png`（侧栏链接、表格按钮/区域、页签、选择器、抽屉关闭、教师批次选择等）与 `screenshots/shell-account-menu.png`。
- 打印/PDF 版面：`print/student-home.pdf`、`student-history.pdf`、`teacher-suppressed.pdf`、`teacher-gb.pdf`、`admin-suppressed.pdf`、`admin-gb.pdf` 及 `*-print.png`；重点核对 3 图 3 表 / 5 图 5 表 + 口径说明不截断、A4 分页、**页面说明按钮残留与描述缺失**（§5-A）、学生端按钮残留（§5-B）。
- 灰度/色觉：`grayscale/student-gb-levelband-achromatopsia.png`/`-deuteranopia.png`、`student-home-achromatopsia.png`、`student-history-trend-achromatopsia.png`、`teacher-gb-achromatopsia.png`/`-deuteranopia.png`、`teacher-gb-print-achromatopsia.png`、`admin-gb-achromatopsia.png`/`-deuteranopia.png`、`admin-gb-print-achromatopsia.png`。
- 390/200%：`responsive/*-390.png`/`*-720.png`（14 张）；重点看 `responsive/student-home-390.png`（§5-G）及图表标签/筛选控件/数据表。
- 清单：`results.json` 中 18 条 MANUAL；`VISUAL-REVIEW` 汇总。

---

## 8. 证据文件索引

| 路径 | 内容 |
| --- | --- |
| `results.json` | 合并结构化结果（247 条：147 PASS / 31 GAP / 18 MANUAL / 5 UNVERIFIED / 46 INFO），含合并说明与证据路径 |
| `a17-accessibility-latest.log` | 合并控制台日志（完整运行 + admin 重跑 + 汇总） |
| `raw/` | 首轮完整运行结果/日志（含 admin 失败段）与 admin 重跑结果/日志，便于追溯合并 |
| `env.json` / `env-probes.json` | 取证时点、HEAD/status、目标文件 mtime+SHA-256、changedVsHead、读屏探测、服务探测 |
| `scripts/a17_accessibility.mjs` | 可复现脚本（含夹具、断言、截图/PDF/ARIA 收集；`A17_ONLY`/`A17_RESULTS` 可选） |
| `fixtures/` | `a17-teacher-gb-analytics.fixture.json`、`a17-admin-gb-overview.fixture.json`（仅路由拦截；学生 GB 为真实响应替换等级契约） |
| `screenshots/` | 34 张：各状态整页 + 焦点截图 + 移动菜单/403/空态/等级带/申诉页签/搜索/公告/账户菜单 |
| `print/` | 6 份 A4 打印媒体 PNG + 6 份 PDF（见 §4.2） |
| `grayscale/` | 10 张 achromatopsia / deuteranopia（含打印灰度） |
| `responsive/` | 14 张 390/720 截图 |
| `aria/` | 21 份 ariaSnapshot YAML + Tab 顺序 JSON + 对比度明细 JSON |
| `exports/` | 2 张键盘触发下载的 mock 图表 PNG（教师/管理员等级构成） |

---

## 9. 对旧证据/共享文档的影响与合并建议

- **旧 `docs/evidence/a17/` 未修改**（mtime 仍为 2026-12-27 02:49–02:50）；本目录为新增未跟踪目录 `docs/evidence/a17-current-20261228/`。H-02/其它证据、`docs/test-record.md`、`docs/FR-06_…`、`docs/progress.md`、`README.md` 均未改。
- **生产代码/测试/迁移**：未改；未新增依赖；未提交/未 push；未改开发库业务数据（仅既有审计/登录写入，见 §2）。
- **建议合并口径**：A17 当前构建“键盘/打印/ARIA/390/200%/壳层新增功能”已自动化验证；但须同时写入 §5 的 9 类 GAP（新增 PageHelpTip 打印缺口、搜索回焦、390 学生首页溢出；延续学生打印/标题层级/对比度/skip link/R02 第 6 条）与 §6 的 5 类未验证；不得写 “A17 全部通过”或“当前为最终冻结基线”。
- **待 lead 决定**：① 是否修 §5-A（PageHelpTip 打印）与 §5-C（搜索回焦）——均为当前构建新增、改动小；② 是否处理 §5-G 390 溢出与 §5-B 学生端打印；③ R02 第 6 条是否接受等价方案；④ A17 浏览器范围/物理打印是否硬验收（D10）；⑤ 是否待最终冻结后复跑本脚本（约 3.5 分钟，admin 段可单独重跑）。
- **环境遗留**：无 A17 启动的服务（直接使用 5173/18080）；未停止/未重启外部服务；临时 `_probe*`/`_run-*` 已清理；13:49 后外部 Maven 仍在运行，且 13:49:46–13:50:23 外部又修改 `main.ts`/`App.vue`/`main.css`、新增 `useTheme.ts`（未纳入本证据；本证据为 13:43–13:48 的 5173 构建快照）。
