# FR-06 R02 / A17 无障碍与打印验收证据（2026-12-27）

> 取证时间：2026-12-27 02:45:10–02:48:14（Asia/Shanghai；`results.json.runId=20261226T184510`）
> 取证环境：本机 Edge 159.0.4402.78 无头 + 现有 `tests/e2e/node_modules/playwright-core` 1.66.1 + Node v24.21.0；后端 18080、MySQL 3307；A17 专用隔离前端 `http://127.0.0.1:5174`（同一工作区源码，代理到 18080；取证后已停止）。
> 代码基线：HEAD = `a0f2cc9`（task-1 冻结提交）+ **取证时工作区中外部会话的 post-freeze 未提交改动**（见 §2）。
> 结论口径：**核心交互/打印/数据表/ARIA/390/200% 项大量通过；不能写“A17 全部通过”**——存在 GAP 项与未验证项（真实读屏、物理打印、跨浏览器）。本目录未改生产代码、迁移、现有测试、共享文档或 H-02 证据。

---

## 1. 结果摘要

完整结果见 [`results.json`](results.json)（结构化，含每条 detail/evidence）与 [`a17-accessibility-latest.log`](a17-accessibility-latest.log)。

| 状态 | 数量 | 含义 |
| --- | ---: | --- |
| PASS | 136 | 自动化断言通过（含少量仅确认“正例存在”的检查） |
| GAP | 27 | 观察到的缺口/缺陷/需 lead 决定项（**不是 PASS**；同一问题按页面重复计数，去重见 §5） |
| MANUAL | 18 | 截图/PDF 已产出，需人工目视或人工确认（本会话模型不支持图片输入，AI 未代替目视） |
| UNVERIFIED | 5 | 当前环境无法验证（真实读屏、物理打印、Firefox/Safari/真实手机、axe-core） |
| FAIL / ERROR | 0 / 0 | 无脚本断言失败或执行异常；退出码 0 |

**A17 总结论（供 lead 合并口径）**：
- 键盘全程（登录、侧栏导航、筛选、页签、数据表展开/收起/聚焦、导出 PNG、打印、返回、刷新、抽屉与移动菜单）**可自动化部分均通过**；无键盘陷阱；抽屉/移动菜单焦点管理通过。
- 打印媒体：**教师/管理员端**侧栏/顶栏/`.no-print`/筛选区/操作按钮/图表按钮隐藏，图表与数据表（含 beforeprint 自动展开）可见，A4 打印媒体无横向溢出；**学生端**操作按钮未标 `.no-print`、无打印按钮（GAP）。
- 灰度/色觉：等级/状态可经文字、数值、位置、数据表区分（不单靠颜色）；但 chart-3/chart-4 柱色对白底偏低（附注）。
- 390px/200%：真实页面与 GB 合成夹具的 390/720 检查除“学生首页 390 观察项（§5-G）”外均无横向溢出；表格容器内滚动。
- 屏幕阅读器：仅检查 ARIA/可访问树/数据表语义；**真实读屏未验证**。
- 物理打印/原生“另存为 PDF”对话框：**未验证**；PDF 为 Chromium `page.pdf()`（A4）生成，版面需人工目视。
- R02 第 6 条（ECharts `AriaComponent`/decal、reduced-motion 关闭 ECharts 动画）**未实现**，记为 GAP（现有等价方案为容器 `role=img`+`aria-label`+`aria-describedby`+可见长描述+数据表回退）。

---

## 2. 环境、时点与工作区状态（重要）

- **HEAD**：`a0f2cc9b5587872e1e9bb9386863406eb9a75153`（02:18:06，task-1 冻结提交）。
- **取证时工作区 = a0f2cc9 + 外部会话 post-freeze 未提交改动**（02:22–02:45 持续有并发编辑/构建/测试；A17 未追改、未提交）：
  - 改动涉及 A17 目标文件：`frontend/src/layouts/AppLayout.vue`（02:36:47）、`frontend/src/styles/main.css`（02:29:50，仅品牌注释）、`frontend/src/views/LoginView.vue`（02:29:50）、`frontend/src/router/index.ts`（02:29:50）、`frontend/src/utils/format.ts`（02:29:50）、`tests/e2e/browser_flow.mjs`（02:29:50）。
  - 其它并发改动：`frontend/src/views/admin/AdminItems.vue`（02:32:50）、`frontend/src/views/admin/AdminRules.vue`（02:44:48）、新增 `NotificationPanel.vue` 等；`docs/` 大量文档与 `docs/evidence/fr06/analytics-perf-5000.*` 被更新；`frontend/index.html`、`AppLogo.vue` 等品牌文案改为 “FitInsight”（登录页/截图反映此状态）。
  - **A17 核心页面组件相对 a0f2cc9 无改动**：`EChart.vue`、`StudentHome.vue`、`StudentHistory.vue`、`TeacherBatchAnalytics.vue`、`AdminAnalytics.vue`、`GradeScaleBand.vue`、`StatePanel.vue`、`StatusTag.vue`、`PageHeader.vue`、`MetricCard.vue`、`utils/chart.ts`、`tests/e2e/analytics_flow.mjs` 均为 changedVsFreeze=false。
  - 各目标文件 mtime/大小/status 列表与 SHA-256 见 [`env.json`](env.json) 的 `targetFiles`、`gitStatusAtStart`；`targetChangedVsFreeze` 为上列 6 项。
  - 因此：**A17 的导航/顶栏/移动菜单/焦点与品牌截图反映的是 post-freeze 工作区状态，不是纯 a0f2cc9**；EChart/分析/学生/等级带组件本身未变。最终冻结基线如继续变化，需在最终 commit 上只读复跑本脚本（约 3 分钟）。
- **5173/5174 说明**：02:23 外部 `npm ci` 替换 `frontend/node_modules` 后，原 5173 Vite 进程（21:54 启动）esbuild 服务失效（`/src/utils/format.ts` 返回 500）；经 lead 同意，A17 不重启/不改 5173，用同一工作区源码在 **127.0.0.1:5174** 起隔离 Vite dev server（代理 18080；仅测试侧把 Origin 归一化为 CORS 白名单 5173；脚本见 `scripts/serve_a17_dev.mjs`）。02:34:30 外部会话已重启 5173（pid 21480），取证时 `GET /login`、`/src/utils/format.ts` 均 200；A17 全程仍用 5174 以保持隔离，**5147 已于 02:49 停止**（`5174 closed`）。18080/3307 未改动。
- **运行环境**：Node v24.21.0（`C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`）、Edge 159.0.4402.78、Playwright Core 1.66.1、JDK 17 后端 18080（PID 30512）、MySQL 3307、隔离 Vite 5174。
- **开发库状态（H-02 后演示库，只读）**：仅 2 个 DEMO 批次（batch 1 已发布 2 人、batch 2 已发布 2 人）、class 1 共 5 名在册；teacher1 已授权 class 1，teacher2 未授权；无 GB_2014 批次。因此真实开发库上教师 batch 1/2 与管理员默认视图均为**小样本抑制态**（n=2<5），无等级带/等级构成/分组对比可看；非抑制态与 GB_2014 内容由**浏览器路由拦截合成夹具**验证（见 §3）。
- **数据写入边界**：A17 未写业务表、未改迁移、未调用外部模型、未加依赖；仅认证请求 `POST /api/v1/sessions`（8 次登录，脚本统计见 `WRITE-REQUESTS`）。开发库业务表行数取证前后不变（tests 4、results 8、reports 4、batches 2、members 5、users 8、exemptions 1）；`audit_logs` 67→226，来自登录与统计访问审计（`LOGIN`、`ANALYTICS_OVERVIEW_VIEW`、`ANALYTICS_BATCH_VIEW`、`ANALYTICS_SMALL_SAMPLE_VIEW` 等，含外部会话并发访问，非全部为 A17）。**H-02 证据与 `docs/evidence/` 其它目录未修改**；A17 只写 `docs/evidence/a17/`。
- **未修改共享文档**：`docs/test-record.md`、`docs/FR-06_未完成功能需求与验收.md`、`docs/progress.md`、`README.md` 等均由 lead/H-03/H-03 文档同步处理，本目录不代改。

---

## 3. 范围、命令与数据来源

### 3.1 覆盖页面/状态

| 页面/状态 | 数据来源 | 用途 |
| --- | --- | --- |
| `/login` | 真实开发库演示账号（虚构） | 键盘全程登录、标题/ARIA、焦点 |
| `/student` | 真实开发库（student_a：batch 1=86.0 最新、batch 2=80.0；DEMO 无等级） | 键盘/Tab 全程、数据表、页签、打印、390/720、灰度 |
| `/student`（GB 等级带） | **路由拦截**：真实 `/me/tests`、`/me/tests/:id` 响应仅替换为 GB_2014 规则/等级契约（`levelInfo`、规则名、grade、batch 名“A17 合成”） | 等级带文字/色带 aria-hidden/灰度/色觉/390/720 |
| `/student/history` | 真实开发库（两条已发布记录，可比） | 选择器、交换、页签、趋势图数据表、抽屉焦点陷阱/Esc、打印、390/720、灰度 |
| `/teacher/batches/1`、`/2/analytics` | 真实开发库（n=2<5，抑制态） | 抑制态、批次键盘切换、打印、返回/刷新、390/720 |
| `/teacher/batches/1/analytics`（teacher2） | 真实后端 403 | 错误态 role=status、重试按钮键盘可达、无数据泄露 |
| `/teacher/batches/1/analytics`（GB 非抑制） | **路由拦截** `TEACHER_GB`（n=6，GB_2014；夹具存 `fixtures/a17-teacher-gb-analytics.fixture.json`） | 6 KPI/3 图/数据表/PNG/打印/PDF/灰度/390/720 |
| `/admin/analytics`（真实） | 真实开发库（DEMO_2024 v1，n=2<5 抑制；覆盖图仍保留）+ 切 GB_2014 空态 | 抑制态、覆盖表、口径说明折叠、打印、筛选/刷新/返回、390/720 |
| `/admin/analytics`（GB 非抑制） | **路由拦截** `ADMIN_GB`（n=11，7 KPI/5 图含分组对比；夹具存 `fixtures/a17-admin-gb-overview.fixture.json`） | 5 图/5 表/PNG/打印/PDF/灰度/390/720 |

> 合成夹具**只通过浏览器 `page.route` 注入**，不写数据库、不改变真实开发库；真实开发库页面仍按实际小样本/空态/403 验证。证据中的非抑制态页面、GB 等级带、导出 PNG/PDF 均明确标注为“A17 合成夹具”，**不代表开发库实时数据**；真实接口非抑制态由既有 `analytics_flow.mjs` 10/10（隔离测试库，2026-12-26 21:52）覆盖，本轮未重跑。

### 3.2 复现命令

```powershell
$node = 'C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
# 项目根目录；需 18080 后端、3307 MySQL 在跑；不要与 Maven/Vitest/其它 E2E 并发
# 1) 起隔离 Vite（同一工作区源码 → 5174；A17 取证后已停止，复现时重新起）
Start-Process -FilePath $node -ArgumentList 'docs/evidence/a17/scripts/serve_a17_dev.mjs' -WindowStyle Hidden
# 2) 运行 A17（约 184 秒；退出码 0 = 无 FAIL/ERROR；GAP/UNVERIFIED 不阻塞退出码）
& $node 'docs/evidence/a17/scripts/a17_accessibility.mjs' *> 'docs/evidence/a17/a17-accessibility-latest.log'
```

- 可选环境变量：`A17_BASE`（默认 `http://127.0.0.1:5174`）；`A17_ONLY=env,student,teacher,admin,sr` 仅调试分段；`EDGE_PATH` 覆盖浏览器。
- 脚本位置：`scripts/a17_accessibility.mjs`（161 KB，自包含夹具、断言、截图、PDF、ARIA 收集；为遵守“只写 `docs/evidence/a17/`”未放进 `tests/e2e/`；lead 可后续移入 `tests/e2e/a17_accessibility.mjs`）。
- 隔离服务器脚本：`scripts/serve_a17_dev.mjs`（Vite 6.4.6，`configFile:false`，等价 `vite.config.ts` 的 Vue/alias/proxy；忽略 `__tests__`/`.tmp-*` 防止并发测试临时文件触发 chokidar EBUSY）。
- 运行期间若外部会话继续改源码，Vite 会 HMR；本次完整运行期间未发生错误，但截图/时序反映 02:45–02:48 状态（与 `env.json` 哈希对应）。

---

## 4. 已自动化验证（PASS 要点）

### 4.1 键盘全程（57 PASS，0 FAIL）

- **登录**：`/login` 全程 Tab→账号→Tab→密码→Tab→登录系统→Enter；student_a/teacher1/teacher2/admin 均通过。登录页焦点：输入框有 wrapper 焦点环，按钮 2px outline。
- **Tab 循环/无陷阱**（从页面起点到循环回首个元素）：
  - 学生首页：25 个焦点位置，第 26 步循环；首个 `<main>` 内焦点第 **16** 步。
  - 教师抑制态：16 个焦点位置，第 17 步循环；首个 main 第 **10** 步。
  - 教师 GB 模拟：22 个焦点位置，第 23 步循环；首个 main 第 **10** 步。
  - 管理员抑制态：27 个焦点位置，第 28 步循环；首个 main 第 **18** 步。
  - 管理员 GB 模拟：37 个焦点位置，第 38 步循环；首个 main 第 **18** 步。
  - 全部键盘焦点均 `:focus-visible=true` 且检测到可见指示（按钮/链接/区域为 outline≥2px；输入框/选择器为 Element Plus wrapper 焦点环；标签页为 inset box-shadow；抽屉关闭按钮 outline）。截图见 `screenshots/focus-*.png`（需人工目视，见 §7）。
- **数据表**：`查看数据表` Enter 展开（`aria-expanded=true`、`aria-controls` 指向 region、`display:block`、caption/行列可见）→ Tab 进入 `role=region` 数据表区（`tabindex=0`，outline 2px）→ Shift+Tab 回按钮 → Enter 收起（`aria-expanded=false`、`display:none`，隐藏区域不再可聚焦）。学生首页 2×6；教师 GB 4×4；管理员 GB 4×4；管理员真实覆盖表 3×6；学生历史趋势 2×5。
- **页签**：学生首页/历史 `ArrowRight/ArrowLeft` 切换（`aria-selected` 同步、面板内容切换）；`全部记录` 经 `ArrowRight` 进入后 Tab 到“查看拆解与报告”。
- **选择器**：教师批次选择器 Enter 展开→ArrowDown→Enter 切到 batch 2（URL/标题/请求均更新）；管理员规则版本 Enter + ArrowDown×2 选 GB_2014 触发重新汇总并进入空态；学期/班级 Enter 展开/Esc 收起且焦点保持；聚合维度 Enter→ArrowDown（按专业）→Enter 触发重新汇总；学生历史基准选择器 Enter/Esc 焦点保持。
- **导出 PNG**：教师端 Tab 16 步到“导出 PNG ：等级构成条形图”，Enter 触发下载（`班级等级构成.png`，36,757 字节，PNG 魔数有效）；管理员端 Tab 26 步，文件名含规则版本/范围/时间（`全校等级构成_GB_2014-v1_全部学期_全部班级_按班级_20261227-0235.png`，37,470 字节）。**以上为合成夹具下的键盘触发**；真实后端非抑制下载由 `analytics_flow.mjs` 10/10 覆盖。
- **打印按钮**：教师/管理员“打印本页”键盘 Enter → `window.print` 桩调用 1 次（管理员先自动展开口径说明并验证 `aria-expanded=true`/notes 可见）。真实打印对话框未打开（见 §6）。
- **返回/刷新**：教师“返回教学工作台”→`/teacher`→浏览器后退回分析页重载；“刷新”Enter 重新请求 200；管理员“返回治理台”→`/admin`→后退回分析页；管理员“刷新”保留 GB_2014+按专业；学生侧栏 2 次 Tab 到“历史成绩与对比”→Enter 导航，浏览器后退回 `/student` 恢复；学生历史 `reload` 恢复。**注意**：管理员筛选不写入 URL，浏览器后退/整页刷新会重置为默认（DEMO_2024 v1、按班级），仅“刷新”按钮保留（`ADMIN-FILTER-PERSIST` INFO）。
- **抽屉**：学生历史“查看拆解与报告”→`role=dialog`、关闭按钮名“关闭此对话框”、初始焦点 `.el-drawer__sr-focus`；连续 10 次 Tab 不逃出抽屉（仅关闭按钮循环）；Esc 关闭、遮罩消失、焦点回到触发按钮。
- **移动菜单（390）**：首焦点“打开菜单”→Enter 打开（`aria-expanded=true`，焦点“收起菜单”，侧栏非 inert）→Tab 到菜单项→Esc 关闭（`aria-expanded=false`、侧栏 inert、焦点回“打开菜单”）。
- **错误态**：teacher2 访问 batch 1 → 403 “您未被授权访问该班级”，`role=status`，“重新加载”按钮键盘可达（Tab 15 步），无 KPI/图表。
- **状态/小样本**：真实教师 batch 1/2 显示“样本不足，已隐藏”，无 KPI/图表、CSV 禁用；管理员真实抑制态保留覆盖图/模型质量/数据质量；切 GB_2014 显示空态 `role=status`。

### 4.2 打印/PDF（8 PASS + 2 GAP；6 PDF）

- `emulateMedia({ media: 'print' })` + 794px 宽（A4 等效）检查：
  - **教师/管理员**：`.sidebar`/`.topbar`/`.no-print`（含筛选区、页头按钮）/`.echart__toggle`/`.echart__actions` 全部 `display:none`；图表 canvas 与数据表可见；A4 打印媒体页 `scrollWidth=innerWidth`。
  - 教师 GB：3/3 数据表 + 3/3 canvas；管理员 GB：5/5 数据表 + 5/5 canvas + 口径说明；管理员真实抑制态：覆盖图 1 表 + 口径说明；教师真实抑制态：保留“样本不足，已隐藏”说明。
- **beforeprint/afterprint**：教师 GB 3/3 表自动展开→恢复 0；管理员 GB 5/5 表自动展开→恢复 0；`page.pdf()` 期间也触发 `beforeprint` 1 次；打印 CSS 同时强制 `display:block !important`，不依赖事件。
- **PDF（Chromium A4 printToPDF，`%PDF-` 魔数校验）**：

| 文件 | 字节 | 场景 |
| --- | ---: | --- |
| `print/teacher-suppressed.pdf` | 85,348 | 教师真实抑制态 |
| `print/admin-suppressed.pdf` | 213,079 | 管理员真实抑制态（覆盖图+口径说明） |
| `print/teacher-gb.pdf` | 276,978 | 教师 GB 合成（3 图 3 表） |
| `print/admin-gb.pdf` | 371,663 | 管理员 GB 合成（5 图 5 表+口径说明） |
| `print/student-home.pdf` | 307,690 | 学生首页（打印媒体） |
| `print/student-history.pdf` | 132,417 | 学生历史趋势（打印媒体） |

- **GAP（学生端打印）**：`/student` 与 `/student/history` 无“打印本页”按钮，操作按钮未标 `.no-print`；打印媒体下仍可见“刷新成绩/历史与对比/查看单项拆解/阅读解读报告/查看本次成绩”“返回我的档案/刷新”等按钮（`P-STUDENT-BUTTONS`、`P-STUDENT-HISTORY-BUTTONS`）。教师/管理员端已落实 `.no-print`。属可修前端项/R02 范围口径，A17 未改代码。

### 4.3 灰度/色觉（5 INFO + 3 MANUAL，0 FAIL）

- 用 CDP `Emulation.setEmulatedVisionDeficiency`：`achromatopsia`（灰度）、`deuteranopia`（红绿色盲）；截图在 `grayscale/`（10 张）。
- 等级带：等级名/阈值/当前总分/差距/“当前”chip 均为文字；色带与色块 `aria-hidden=true`，图例 `aria-label="等级区间与阈值"`；GB 合成下当前等级“良好”、距“优秀”差 4.0 分。
- 图表：等级构成 4 柱有 x 轴等级名 + 柱顶人数/占比；分数段/单项条形有数值标签与 y 轴名称；分组对比有分组名/数值；数据表逐项列出；状态标签均为文字+圆点（不单靠颜色）。**结论：信息有文字/数值/位置/数据表冗余，不单靠颜色**；但 chart-3（2.09:1）/chart-4（1.65:1）柱体对白底偏淡，黑白打印/低视力下可读性风险见 `CONTRAST-CHART-*`。
- 灰度/色觉截图的可辨性最终判断列为 MANUAL（需人工目视；AI 未读取图片）。

### 4.4 390px 与 200% 缩放（21 PASS + 1 GAP + 6 MANUAL）

- 方式：**新建独立 context 在目标视口加载**（带登录 cookie；避免 resize/打印/ECharts 残留状态）；`390×844` 与 `720×900`（=1440 窗口浏览器页面缩放 200% 的 CSS 布局等效）。每个视口用键盘展开首图数据表后再测溢出/容器滚动。
- 通过：`/student`（720）、`/student/history`（390/720）、GB 等级带（390/720）、教师抑制态（390/720）、教师 GB（390/720）、管理员抑制态（390/720）、管理员 GB（390/720）：`scrollWidth ≤ innerWidth`、无未裁剪溢出元素、筛选控件无重叠；390 下管理员真实覆盖表 `scrollWidth 470 vs clientWidth 322`（容器内滚动）、教师 GB 表 330/330、管理员 GB 322/322、学生首页表 421→（容器）内滚动；320+ 宽度下筛选控件最小宽 313–328px，未见遮挡。
- **GAP/观察项**：完整脚本在 `Z-OVERFLOW-student-home-390` 记录到 `scrollWidth=481 > 390`，`.hero-grid` 单列轨道被撑到 465px（hero-card/chart-card 同宽 465），而 `hero-grid` 容器宽 358。**注意**：02:22 与 02:42 的独立 390 加载探测（a0f2cc9 状态/5173、5174）曾为 `scrollWidth=390` 无溢出；本次为 02:45 post-freeze 工作区（AppLayout 02:36:47 等未提交改动）+ 新 context 加载，原因未在收尾前定位。**不将其外推为冻结基线回归**；建议在最终冻结工作区只读复测 `/student` 390（`responsive/student-home-390.png`）。若复现，重点查 `.hero-grid` 子项 min-content（hero-card 内 meta/score/top 或 chart-card 内容）。
- **200% 文本缩放边界**：字号令牌为 px（`--text-*`），根字号 16→32px 时 `.page-head p` 仍 14px，**浏览器“仅文本缩放”不会放大本站文字**；A17 用 720px 等效页面缩放验证。真实 Ctrl+加号页面缩放、系统文本缩放未直接执行（见 §6）。

### 4.5 ARIA/可访问树（32 PASS + 15 GAP；17 份 ariaSnapshot YAML）

- 自动核对：**9 个页面/状态**的可见交互控件均可访问名称（登录、学生首页/历史/GB、教师抑制/403/GB、管理员抑制/空态/GB），仅 390 移动端“退出”按钮为空（见 §5）；无重复 id。
- 图表：`role=img` + `aria-label`；`aria-describedby` 目标存在且为**可见**长描述；展开按钮 `aria-expanded`/`aria-controls` 指向数据表区；数据表 `role=region`、`tabindex=0`、`aria-label`、`<caption>`、`th scope="col"` 全部具备（学生首页 1、学生历史 1、教师 GB 3、管理员抑制 1、管理员 GB 5，全部通过）。
- 语义角色/地标：`main=1`、`nav aria-label="主菜单"`、`aside=1`、状态 `role=status`（加载/空/错误/小样本均经 StatePanel）、`role=note`（口径提示）、`role=alert`（登录/弹窗错误，如管理员页告警）；错误态/空态均 `role=status`；图表/数据表结构在可访问树中呈现（见 `aria/*.yml`）。
- 可访问树快照：`aria/` 17 份 YAML（login、student-home、student-home-table-open、student-home-390、student-history、student-history-trend-table-open、student-history-drawer、student-gb-levelband、teacher-suppressed、teacher2-403、teacher-gb-mock、teacher-gb-table-open、admin-suppressed、admin-suppressed-table-open、admin-gb-empty、admin-gb-mock、admin-gb-table-open）；5 份 `keyboard-*.json` Tab 顺序；3 份 `contrast-*.json`。
- **附注**：ariaSnapshot 中存在无名 `img` 节点（累计 322 个，主要来自 Element Plus 图标 SVG 未 `aria-hidden`；图表 `role=img` 均有名称）；建议统一隐藏装饰图标，避免读屏噪音。
- **真实读屏未验证**（见 §6）；**读屏逐行读表**未验证。

### 4.6 附注：色彩对比度抽查（非 R02 明文，3 GAP + 3 INFO）

- 提示/meta/说明类选择器（`.page-head p`、`.analytics-toolbar__hint`、`.chart-meta`、`.echart__description`、`.context-card__compliance`、`.metric__hint`、`.topbar__crumb` 等）抽查：student-gb 5/9、teacher-gb 26/26、admin-gb 26/26 低于 4.5:1；主要为 `--color-text-tertiary #8C9794`（白底 **3.01:1**、页面底 #F4F6F5 **2.78:1**）用于 11–14px 提示/图表说明/meta。
- Token 对比：text-primary 15.88:1、text-secondary 5.97:1、sidebar-text 10.16:1 通过；`chart-1` 7.89、`chart-2` 3.93、`chart-3` 2.09、`chart-4` 1.65（对白底，后两者非文本图形 <3:1）；warning #B26A1B on warning-soft #FBF1E3 = 3.78:1（12px 提示类）。
- 建议：加深三级文字色（如接近 `text-secondary`）或仅用于非关键装饰；chart-3/4 加深/加描边/图案（与 decal 方案一并考虑）；warning 提示文字加深。A17 未改代码。

---

## 5. GAP 汇总（去重；27 条记录 → 9 类问题）

| # | 问题 | 相关记录 | 影响/建议 | 是否阻塞 A17 |
| --- | --- | --- | --- | --- |
| A | **ECharts 内部 `AriaComponent`/decal 未启用；reduced-motion 下 ECharts 动画未关闭**（R02 第 6 条）；CSS 动画压缩已生效（`RM-CSS`：transition 1e-05s） | `R02-ECHARTS-ARIA-DECAL`、`R02-REDUCED-MOTION` | 现有等价方案（容器 name/description + 数据表）已自动验证有效；是否接受等价方案/是否补 `AriaComponent`、`animation:false` 需 lead/验收决定；未改代码 | 是（如 R02 第 6 条按字面硬验收） |
| B | 学生端 `/student`、`/student/history` 无打印按钮、操作按钮未 `.no-print`，打印时按钮仍出现 | `P-STUDENT-BUTTONS`、`P-STUDENT-HISTORY-BUTTONS` | 教师/管理员端已落实；建议给学生端操作按钮加 `.no-print`（或 R02 打印范围明确限定教师/管理员）；未改代码 | 视 R02 打印范围口径 |
| C | 390px 顶栏“退出”按钮无可访问名称（≤768px 文本 `display:none`，仅图标 SVG） | `ARIA-MOBILE-LOGOUT`、`ARIA-NAME-student-home-390`、`SR-EMPTY-NAMES` | 可修：`aria-label="退出登录"` 或改为视觉隐藏文本；键盘仍可达 | 否（但属真实可修缺陷） |
| D | 管理员/教师分析页标题层级 h1→h3（无 h2）：管理员抑制/空态/GB、教师 GB | `HEAD-admin-suppressed`、`HEAD-admin-gb-empty`、`HEAD-admin-gb-mock`、`HEAD-teacher-gb-mock`、`SR-HEADINGS` | 学生首页/历史层级正确；建议 `h3`→`h2`（同步样式）或记录接受 | 否（R02 标题层级建议项） |
| E | 无 skip link；SPA 路由切换后焦点不进入 `<main>`（停留在侧栏链接/文档头） | `ARIA-SKIP-*`（9 页）、`K-ROUTE-FOCUS`、`SR-SKIP` | 键盘仍全程可达（到 main 前 10–18 次 Tab）；建议加 skip link + `router.afterEach` 聚焦 h1/main | 否（R02 未明文强制，WCAG 最佳实践） |
| F | 低对比文本：`--color-text-tertiary` 3.01/2.78:1；warning-soft 3.78:1；chart-3/4 柱色 2.09/1.65:1 | `CONTRAST-student-gb`、`CONTRAST-teacher-gb`、`CONTRAST-admin-gb`、`CONTRAST-CHART-*` | 附注（非 R02 明文）；建议加深三级文字/图表浅色；不改变“非仅靠颜色”的结论 | 否（附注） |
| G | 学生首页 390 观察项：`scrollWidth=481`，`.hero-grid` 轨道 465px | `Z-OVERFLOW-student-home-390` | **环境/时点相关未定位**：02:22/02:42 独立探测为 390 无溢出；02:45 post-freeze 工作区记录到溢出；建议冻结基线只读复测，若复现查 hero-grid 子项 min-content | 待复核，暂不阻塞 |
| H | 管理员筛选状态不持久化（后退/整页刷新重置为默认） | `ADMIN-FILTER-PERSIST`（INFO） | 现有设计；仅“刷新”保留筛选；供验收参考 | 否 |
| I | 装饰性 SVG 未 `aria-hidden`，可访问树存在无名 img（322 个） | `SR-UNNAMED-IMG`、`ARIA-SVG-*` | 附注；建议统一隐藏装饰图标 | 否 |

---

## 6. 未验证项（不得写成通过）

1. **真实屏幕阅读器**（NVDA/JAWS/Narrator）：本机未安装 NVDA/JAWS；Narrator.exe 存在但未启动自动化。**未做**真实读屏逐行读表、焦点播报、加载/筛选更新播报、图表长描述朗读。仅通过 Playwright `ariaSnapshot`/DOM ARIA/数据表语义/可访问名称审计检查可访问树。→ `SR-REAL`、`SR-TABLE-READING` 为 UNVERIFIED。
2. **物理打印 & 浏览器原生“另存为 PDF”对话框**：未连接打印机、未打开 Edge 打印预览/另存为对话框、未做真实黑白打印。PDF 由 Chromium `page.pdf()`（A4）生成，打印样式由 `emulateMedia('print')` 验证；PDF 逐页版面与黑白可辨需人工目视（`P-PHYSICAL` UNVERIFIED）。
3. **Firefox / Safari / 真实手机**：仅本机 Edge 159 无头（Chromium）；未验证 Firefox/Safari、iOS/Android 真实设备。A17 浏览器范围与物理打印是否硬验收属待确认决策 D10（`SCOPE-BROWSERS` UNVERIFIED）。
4. **真实 200% Ctrl+加号/系统文本缩放**：以 720 CSS px 等效页面缩放布局 + 根字号探测代替；未实际操作浏览器缩放/系统文本大小（`Z-TEXT-SCALING` INFO 已说明）。
5. **axe-core 自动扫描**：按无新增依赖约束未引入（`SCOPE-AXE` UNVERIFIED）。
6. **人工目视**：本会话模型不支持图片输入；所有截图/PDF 的视觉显著性（焦点环是否明显、灰度/色觉可辨、A4 版面截断/分页、390 版面遮挡）均未由 AI 目视确认，列为 MANUAL（18 条；清单见 §7）。

---

## 7. 需人工确认（MANUAL）清单

- 焦点可见截图：`screenshots/focus-sidebar-link.png`、`focus-table-toggle.png`、`focus-table-region.png`、`focus-tab.png`、`focus-select-history.png`、`focus-drawer-close.png`、`focus-teacher-batch-select.png`、`focus-table-region-teacher.png`、`focus-table-region-admin.png`、`focus-table-region-admin-gb.png`；以及 `K-NAV-FOCUS`（路由切换焦点/标题行为）。
- 打印/PDF 版面：`print/student-home.pdf`、`print/student-history.pdf`、`print/teacher-suppressed.pdf`、`print/teacher-gb.pdf`、`print/admin-suppressed.pdf`、`print/admin-gb.pdf` 及对应 `*-print.png`；重点核对 3 图 3 表 / 5 图 5 表 + 口径说明不截断、A4 分页合理、无操作区残留、学生端按钮残留情况。
- 灰度/色觉：`grayscale/student-gb-levelband-achromatopsia.png`、`-deuteranopia.png`；`student-home-achromatopsia.png`；`student-history-trend-achromatopsia.png`；`teacher-gb-achromatopsia.png`、`-deuteranopia.png`；`teacher-gb-print-achromatopsia.png`；`admin-gb-achromatopsia.png`、`-deuteranopia.png`；`admin-gb-print-achromatopsia.png`。重点看等级构成 4 柱与分组对比 2 组在灰度/红绿色盲下是否靠文字/数值/位置/数据表可区分。
- 390/200% 版面：`responsive/*-390.png`、`*-720.png`（14 张）；重点看图表标签/坐标轴、学生历史选择器、管理员 4 筛选控件、教师/管理员数据表；以及 `responsive/student-home-390.png` 复核 GAP-G。
- 总清单：`results.json` 中 18 条 `MANUAL`（`K-FOCUS-SHOT-student-home`、`K-NAV-FOCUS`、`P-*-VISUAL`×6、`G-*-VISUAL`×3、`Z-*-VISUAL`×6、`VISUAL-REVIEW`）。

---

## 8. 证据文件索引

| 路径 | 内容 |
| --- | --- |
| `results.json` | 结构化结果（196 条：136 PASS / 27 GAP / 18 MANUAL / 5 UNVERIFIED / 46 INFO），含 env/evidence |
| `a17-accessibility-latest.log` | 完整运行日志（控制台输出） |
| `env.json` / `env-probes.json` | 取证时点、Git HEAD/status、目标文件 mtime+SHA-256、changedVsFreeze、读屏可用性、服务探测 |
| `isolated-vite.log` | 隔离 5174 启动记录（取证后已停止） |
| `scripts/a17_accessibility.mjs` | 可复现 A17 脚本（含夹具、断言、截图/PDF/ARIA 生成） |
| `scripts/serve_a17_dev.mjs` | 隔离 Vite 5174 启动脚本（仅测试侧；代理 18080、Origin 归一化到 5173） |
| `fixtures/` | `a17-teacher-gb-analytics.fixture.json`、`a17-admin-gb-overview.fixture.json`（仅路由拦截用的合成夹具；student GB 为真实响应仅替换等级契约） |
| `screenshots/` | 29 张：各状态整页截图 + 10 张焦点截图 + 移动菜单/403/空态/等级带 |
| `print/` | 6 份 A4 打印媒体截图 + 6 份 PDF（见 §4.2 表） |
| `grayscale/` | 10 张 achromatopsia / deuteranopia 截图（含打印灰度） |
| `responsive/` | 14 张 390/720 截图 |
| `aria/` | 17 份 ariaSnapshot YAML + 5 份键盘 Tab 顺序 JSON + 3 份对比度明细 JSON |
| `exports/` | 2 张键盘触发下载的 mock 图表 PNG（教师等级构成、管理员等级构成） |

---

## 9. 对 H-02 / 既有证据与后续合并的影响

- **H-02 与既有证据**：未修改 `docs/evidence/` 下任何非 `a17/` 文件（H-02 30 张截图、`browser-flow-latest.log`、`analytics/`、`ui-audit/`、`fr06/` 等均未触碰；`analytics-perf-5000.*` 的更新来自外部会话，非 A17）。开发库业务表未变（§2）；`audit_logs` 增长来自登录/统计访问与外部并发活动，已如实记录。
- **生产代码/测试/迁移**：未修改；`scripts/` 仅新增 `docs/evidence/a17/scripts/` 下两个 A17 专用脚本；`tests/e2e/` 未改。
- **共享文档**：未修改 `test-record.md`/`FR-06_...md`/`progress.md`/`README.md` 等；建议 lead/H-03 合并时引用本 README 与 `results.json`，并把 A17 状态写成“核心键盘/打印/ARIA/390/200% 已自动化验证；存在 §5 GAP（其中 R02 第 6 条 ECharts ARIA/decal/reduced-motion 未实现、学生端打印未收口、移动端退出无名称、标题层级 h1→h3、对比度附注、390 观察项）；真实读屏/物理打印/跨浏览器未验证；不得写 A17 全部通过”。
- **未提交/临时物**：`docs/evidence/a17/` 为新增未跟踪目录；`_probe*`/`_diag*`/`_run-*` 已清理；A17 启动的 5174 已停止。取证期间外部会话产生的 `AdminItems/AdminRules/AppLayout/format/NotificationPanel` 等与 `pnpm-store/pnpm-lock`、`docs/*` 改动不属于 A17。
- **待 lead 决策**：① 是否修 §5-A/B/C/D/F（或接受并记录）；② A17 浏览器范围与物理打印是否硬验收（D10）；③ 是否将 `scripts/a17_accessibility.mjs` 收编进 `tests/e2e/` 并纳入后续回归；④ 冻结基线若与 02:45 工作区不同，是否在最终 commit 上复跑（约 3 分钟）。
