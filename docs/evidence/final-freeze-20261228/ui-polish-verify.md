# task-26 最终收口 A：未提交 UI 整改验证与 A17 可自动化项

> 执行人：frontend-viz（task-26）；核验窗口：2026-12-28 13:23～13:50（Asia/Shanghai）。  
> 边界：**未修改业务代码/迁移/测试脚本，未改 `docs/progress.md`/`docs/test-record.md`/`README.md`，未提交/清库/重置；未停止外部进程**。仅写入 `docs/evidence/final-freeze-20261228/**`（另按任务要求执行 `npm run build` 重新生成 `frontend/dist`，未手改其内容）。  
> 时段说明：13:28 后另一会话持续修改后端 `NotificationPreference*/V22` 与前端 `AppLayout.vue`、`NotificationPreferencesDialog.vue`、`api/notification.ts`、`AdminExtModelConsole.vue` 等；首轮（13:25/13:30）仅作过程记录；**本任务已验证快照 = HEAD `d5b2387` + 未提交改动，前端最后修改 13:42:11（`AdminExtModelConsole.vue`）**；静态最终复跑 13:44:10～13:45:09、浏览器最终复跑 13:47:34～13:49:21 均在该快照且源码指纹前后一致。  
> **验证后变更（未覆盖）**：13:49:39～13:50:02 另一会话又提交了主题/浅色侧栏/圆角令牌改造：`styles/main.css`（67 行主题令牌/侧栏/圆角/shadow 改动，仍保留 `--el-table-tr-bg-color: var(--color-bg-surface)`；哈希由 `15FCCC17…` 变为 `102F9384…`）、`App.vue`、`main.ts`、新增 `composables/useTheme.ts`；该轮改动未纳入本任务静态/浏览器复跑，当前工作区已非本文件所验证快照，需在主题改造静默后重跑。未执行/未覆盖项不写成通过。

---

## 0. 最终状态摘要（截至 13:52；验证快照 13:42:11，验证后 13:49:39～13:50:02 主题改造未覆盖）

| 项目 | 状态 | 说明 |
| --- | --- | --- |
| 5 个未提交 UI 文件 diff 审查 | 已完成 | 仅 CSS/布局/文案/断行调整，非破坏性；`AdminExtModelConsole.vue` 最终版含 `.cell-main > *` 断行覆盖；见 §1 |
| overlay 证据（206 个 git 变更条目）核对 | 已完成 | 206 为 `git status --short` 折叠条目数；展开为 484 条（157 改 PNG + 312 新 PNG + 2 md + 13 json）；实测见 §2 |
| 首轮前端静态检查（13:25 快照） | 通过（保留） | typecheck exit 0、Vitest **44 文件/253 项**、build exit 0；`logs/first-run-1325/` |
| **最终前端静态检查（13:44:10～13:45:09）** | **通过** | typecheck exit 0（13.3s）；Vitest **45 文件 / 265 项通过**（18.5s）；build exit 0（27.5s，built 14.90s）；源码指纹前后一致；见 §3.2 |
| 首轮定向浏览器检查（13:30 快照） | 7 PASS / 2 FAIL（均为脚本测量 bug，已修） | 保留作历史；`logs/first-run-1325/` |
| 尝试 2（13:44～13:47） | 环境中断，不计产品失败 | 源码稳定，但 18080 于 13:46:46 被另一会话重启，期间 `/auth/csrf`、`/auth/demo-accounts`、`/notifications/unread-count` 返回 500；UI-06/07/08 超时；日志保留 `logs/attempt2-backend-restart-1344/` |
| **最终定向浏览器检查（13:47:34～13:49:21）** | **9/9 PASS，退出码 0** | 18080 恢复（pid 46532，13:46:46 启动）；源码 13:42:11 后至复跑结束未变；Edge 159.0.4402.78；无 console/pageerror、无 404/5xx、无业务写；28 张截图；见 §4.3 |
| **验证后主题改动（13:49:39～13:50:02）** | **未覆盖，需重跑** | 另一会话修改 `main.css`（主题令牌/浅色侧栏/圆角）、`App.vue`、`main.ts`、新增 `useTheme.ts`；当前 `main.css` 哈希 `102F9384…` 与本文件验证快照 `15FCCC17…` 不同；当前工作区非本文件最终基线，见 §3.2/§4.3/§5 |
| A17 可自动化项 | 正常项已覆盖 | 键盘 Tab/Shift+Tab/Esc/Enter（通知弹层/账户菜单/模板弹窗）、200% 等价窄视口 720×450、当前 Edge 构建；物理打印/真实读屏/其他浏览器/真实手机/真实高德/模型未做（§5） |
| 业务代码/文档改动 | 无 | 仅证据目录 + build 产物；无阻断缺陷需回报 |

---

## 1. 未提交 UI diff 审查（只读）

审查对象（`git status` 均为 `M`，相对 `d5b2387`）：`frontend/src/styles/main.css`、`AdminExtModelConsole.vue`、`AdminGrowthTemplates.vue`、`StudentGrowthPlan.vue`、`TeacherBatch.vue`；共 5 文件 **+51 / −6** 行，另 `frontend/pnpm-lock.yaml` 为未跟踪（非本任务产生，未动）。

| 文件 | 改动 | 意图与影响 | 非破坏性判断 |
| --- | --- | --- | --- |
| `frontend/src/styles/main.css` | 原始未提交改动：`.el-table { --el-table-tr-bg-color: transparent → var(--color-bg-surface) }`（验证快照哈希 `15FCCC17…`，13:01:23）；**验证后 13:50:02 另一会话又加主题/浅色侧栏/圆角等 67 行令牌改造（当前哈希 `102F9384…`）** | 表格行 surface 白底、固定操作列不透出；主题改造保持该表格变量但改变了全站色板/侧栏/圆角/阴影 | 原始改动非破坏性；实测见 §4（快照下 tr 背景 `rgb(255,255,255)`、固定列同）；**主题改造未纳入本任务验证** |
| `AdminExtModelConsole.vue` | 最终版（13:42:11）：`.cell-main` 增加 `overflow-wrap: anywhere; white-space: normal`；并将 `.el-table .cell-main > *` 由 `overflow:hidden; text-overflow:ellipsis; white-space:nowrap` 改为 `white-space:normal; overflow-wrap:anywhere`（保留 `.el-table .cell` 默认单行省略） | 长模型/渠道文本任意断行并完整展示，避免窄屏撑破或省略；仅针对 `.cell-main` 例外 | 非破坏性；仅样式；无 API/结构改动；最终实测见 §4.3 |
| `AdminGrowthTemplates.vue` | 新增 `@media (max-width: 480px)`：`.tpl-form__row > .el-form-item` 满宽、`min-width: 0`，内容区 gap，`el-select`/`el-textarea` 限宽；补齐文件尾换行 | 修复 390 窄屏新建/编辑模板表单行内控件溢出 | 非破坏性；仅样式；不影响提交逻辑/字段/接口 |
| `StudentGrowthPlan.vue` | 打卡/调整表单加 `.session-form`、`label-width` 120→156；文案“主观疲劳 RPE（0–10）”改为“主观疲劳（0–10 分）”；替代模板 `el-select fit-input-width` + 选项 `.session-form__alternative` 换行；≤520px 表单项纵向堆叠/标签自适应/单选内边距/hint 换行 | 修复窄屏标签/单选/替代模板长名称溢出，保留标签语义 | 非破坏性；文案/布局改动，未改评估字段（`logForm.rpe` 绑定不变）与提交接口；高度影响仅展示 |
| `TeacherBatch.vue` | `.review-target div { flex-wrap: wrap }` | 免测审核弹窗中“学生 + 登录名”行及长申请原因可换行 | 非破坏性；仅样式 |

**结论**：5 处改动均为收口所需 CSS/布局/文案，未触及路由、权限、API、评分/训练数据逻辑、数据库；无破坏性。审查未发现需要修改业务代码的阻断缺陷。  
**注意**：`main.css` 的变量改动是全局的（所有 `.el-table`）；本次抽查了模型控制台、训练模板、教师免测审核弹窗的表格/固定列背景与可读性，未对全站每张表做像素级回归（overlay 已有全路由截图对照）。

---

## 2. overlay 证据核对（`docs/evidence/ui-audit/fix-2026-12-27/overlays/`）

### 2.1 “206 张”口径说明

任务描述中的“206 张 overlay 证据”对应 `git status --short -- docs/evidence/ui-audit/fix-2026-12-27/overlays`（**折叠未跟踪目录**）的 **206 个变更条目**（157 个已跟踪 PNG 修改 + 49 个未跟踪文件/目录条目）。展开 `--untracked-files=all` 后为 **484 条**：

- PNG：**157 个修改**（已跟踪旧证据被重新生成覆盖）+ **312 个新增**（含 `mock-popovers/`、`mock-training/` 与新增路由截图）= 469 个变更/新增 PNG；
- 元数据：2 个 md + 13 个 json（README、actions.json、supplement.json、routes/added.json、routes/final.json、mock-* 的 metrics/extra/popup 等）；
- 目录内 PNG 总数 **614**，其中 mtime 为 2026-12-28 当天的 **494** 张：`root` 28、`routes/` 196、`mock-popovers/` 116、`mock-training/` 154（含 before/after/check）。
- 说明：206 是 git 折叠条目数而非实际图片数；若归档时按“206 张”表述，建议改为“206 个变更条目 / 469 个变更或新增 PNG / 614 张总 PNG（含旧基线）”。

### 2.2 内容/断言核对（读取 JSON 与 README，未改文件）

| 检查 | 结果 |
| --- | --- |
| `routes/final.json` | **180 行**；`x` 全为 0；`wide` 全为空；`errors` 5 条（4×401 + 1×409） |
| `routes/added.json` | **16 行**；`x` 全为 0；`wide` 全为空；`errors` 3 条（3×401） |
| 合计路由 | **196 张/行**（每档 49 次 × 4 档 = 196），与 `README.md` “180+16=196”一致；401 共 7 次 + 周报 409 1 次，与 README“既有登录前 401 共 7 次，周报 409 一次”一致 |
| `actions.json` | 16 条，`cut` 全为 false（操作列抽检：190px 宽、无裁切背景）；对应 8 页×2 档截图 |
| `supplement.json` | 4 条，`sw <= w`（390/768：`student_exempt`、模型长文本补测） |
| `mock-popovers/` | 118 文件（116 PNG + 2 JSON），before 对照弹层专项 |
| `mock-training/` | 162 文件（154 PNG：before 76 + after 76 + check 2；另 8 JSON）；README 记录 52 次成长弹窗 + 20 次成绩弹窗 + 4 次次级浮层，与文件结构一致 |
| 时间戳 | routes 196 全为 12-28；root 今日 28；mock-popovers/mock-training 均为新增（12-28）；旧基线 PNG 仍保留 |
| 与本次改动对应 | `admin_actions-growth-templates_{390,768}.png`、`admin_actions-ext-model-console_{390,768}.png`、`admin_stress_ext-model-console_1_{390,768}.png`、`teacher_actions-batches-2_{390,768}.png`、`student_extra_growth-plan_1_{390,768}.png` 等直接覆盖本次 5 个修复点 |
| README 声明 | 称“typecheck、Vitest 44 文件 253 项、临时构建均退出 0”；**本任务首轮 13:25 独立运行得到 44 文件/253 项且 typecheck/build exit 0，与之一致**（首轮运行早于 13:29 通知偏好新增测试） |

**限制**：overlay 是 12-27～12-28 的截图/测量证据，`README` 明确说明“前后两阶段间工作区版本发生变化，截图中的其他界面差异不能全部归因于本次修复”；本任务未逐张人工目视 614 张图，而是核对数量/JSON 断言/时间/README 与抽样对应当前修复点；当前源码效果以 §4 的实时测量为准。

---

## 3. 前端静态检查（typecheck / Vitest / build）

环境：Node `22.23.4-6`（`C:\Users\ASUS\.workbuddy\binaries\node\versions\22.23.4-6`）、npm 同目录；`TEMP/TMP/TMPDIR=frontend/.tmp-build/final-freeze-task26`；执行目录 `frontend/`。日志写入 `docs/evidence/final-freeze-20261228/logs/`。

### 3.1 首轮（13:25:06～13:26:18，源码快照早于 13:29 通知偏好新增）

| 命令 | 退出码 | 耗时 | 结果 | 日志 |
| --- | ---: | ---: | --- | --- |
| `npm run typecheck` | **0** | 17.7s | `vue-tsc --noEmit` 无错误 | `logs/first-run-1325/typecheck.log` |
| `npm test -- --run` | **0** | 20.7s | **44 Test Files passed / 253 Tests passed**（Duration 19.16s） | `logs/first-run-1325/vitest.log` |
| `npm run build` | **0** | 33.4s | `✓ built in 18.03s`（dist 重新生成） | `logs/first-run-1325/build.log` |

> 首轮时点：13:25:06 启动，`frontend/src` 此后在 13:29:23（`api/notification.ts`）、13:29:54（`NotificationPreferencesDialog.vue`）、13:30:30/13:32:36（测试）、13:31:21/13:31:54/13:34:34（`AppLayout.vue`）继续变化；因此首轮数字**仅代表 13:25 源码快照**，不写成最终基线。

### 3.2 最终复跑（13:44:10～13:45:09，源码基线 = 最后修改 13:42:11）

- 13:28～13:42 另一会话完成通知偏好/V22/DND 前端改动：`api/notification.ts` 13:29:23、`NotificationPreferencesDialog.vue` 13:29:54/13:34:12、`AppLayout.vue` 13:31～13:40:45、`AdminExtModelConsole.vue` 最终 13:42:11，以及新增测试；13:42:11 后前端源码未再变化（静态/浏览器复跑前后 SHA256 指纹一致，见 `logs/source-state-final-{before,after}.txt`）。
- 基线：HEAD `d5b2387` + 未提交改动；`latest_fe_src=2026-12-28 13:42:11`；5 个 UI 文件哈希：main.css `15FCCC17…`（13:01:23）、AdminExtModelConsole `197961E3…`（13:42:11）、AdminGrowthTemplates `7F37D91A…`（13:01:23）、StudentGrowthPlan `2EC60D5D…`（13:11:22）、TeacherBatch `134F4E34…`（13:10:23）；AppLayout `3C13BD7A…`（13:40:45）。
- 另一会话 Vitest 当时仍在并行运行（lead 允许前端测试并行）；本任务使用独立 TEMP 目录，日志与结果独立。

| 命令 | 退出码 | 耗时 | 结果 | 日志 |
| --- | ---: | ---: | --- | --- |
| `npm run typecheck` | **0** | 13.3s | `vue-tsc --noEmit` 无错误 | `logs/typecheck.log`（13:44:23） |
| `npm test -- --run` | **0** | 18.5s | **45 Test Files passed / 265 Tests passed**（Duration 17.30s；含新增通知偏好/AppLayout 测试） | `logs/vitest.log`（13:44:42） |
| `npm run build` | **0** | 27.5s | `✓ built in 14.90s` | `logs/build.log`（13:45:09） |

> 首轮 44 文件/253 项与 overlay README 声明一致（13:25 快照）；最终为 45/265（新增 1 个测试文件、12 项），以最终为准。`frontend/dist` 已由 build 重建，未手改。  
> **时点限制**：以上 13:44～13:45 结果对应验证快照（`main.css` `15FCCC17…`）；13:49:39～13:50:02 另一会话又改 `main.css`/`App.vue`/`main.ts` 并新增 `useTheme.ts`（主题/浅色侧栏），**未重跑**；当前工作区最终数字需在主题改造完成后重新采集。

---

## 4. 定向浏览器核查（1440/768/390 + 200% 等价 + 键盘）

### 4.1 环境与边界

- 前端 `http://127.0.0.1:5173`（Vite dev，pid 7292，当前源码；任务指定当前 5173/18080），后端 `http://127.0.0.1:18080`（pid 29076，13:02:32 启动、`--spring.flyway.enabled=false`；13:28 后另一会话的 V22/NotificationPreference 后端改动在首轮时尚未重启生效）；Edge **159.0.4402.78**（本机 msedge）；账号 admin/teacher1/student_a，`Demo@1234`。
- 边界：仅登录 `POST /api/v1/sessions`；其余全部 GET；**业务写请求 0**（脚本监测除登录/CSRF 外的 POST/PUT/PATCH/DELETE）。TeacherBatch 只打开“驳回免测申请”弹窗并 Esc 关闭，不提交；模板弹窗只打开/关闭；StudentGrowthPlan 真实库无当前计划（204），替代模板/打卡弹窗使用 `page.route` 只读拦截 `GET /growth/me/plans/current` 的 mock 计划（不落库）；长文本压力为 DOM 注入，不写库。
- 视口：1440×900、768×1024、390×844、**720×450（200% 缩放等价 CSS 视口，1440/2）**；未使用真实浏览器缩放 UI（见 §5）。
- 脚本：`docs/evidence/final-freeze-20261228/ui-polish-check.mjs`；首轮日志 `logs/first-run-1325/browser-check.log` / `browser-checks.json`；截图 `screenshots/`。

### 4.2 首轮结果（13:30 快照；7 PASS / 2 FAIL，均为脚本测量 bug，已修脚本待复跑）

| 步骤 | 结果 | 关键实测 |
| --- | --- | --- |
| UI-01 模型控制台 | **PASS** | 1440/768/390/720：rows=17，overflow=0；`trBg=rgb(255,255,255)`、`--el-table-tr-bg-color=#FFFFFF`、固定操作列 `fixedBg=rgb(255,255,255)`；`.cell-main` 全为 `white-space: normal` + `overflow-wrap: anywhere` 且无越界；DOM 120 字符连续串 134/134、高 188px。截图 `model-console-{1440,768,390,720-200pct}.png`、`model-console-longtext-390.png` |
| UI-02 模板弹窗 | **FAIL（脚本 bug）** | 首轮断言引用了不存在的 `row.right`（应为 `item.rowRight`）→ `638 > undefined`；**非页面缺陷**。脚本已修正；待复跑。 |
| UI-03 教师免测审核 | **PASS** | batch 1 待审 student_c（1 条）；1440/768/720：`.review-target` 486px，390：333px；`flex-wrap: wrap`；DOM 长原因（约 200+ 字符）三段均无溢出（p=305/305 @390，高 198px）。截图 `teacher-review-{vp}.png` |
| UI-04 训练计划真实空态 | **PASS** | 1440/768/390/720 均无页面溢出（preview=1166/734/356/686px），真实 `/growth/me/plans/current`=204，无计划空态 + 预览表单正常。截图 `student-plan-empty-{vp}.png` |
| UI-05 训练计划 mock 弹窗 | **FAIL（脚本过严）** | 1440/768 已通过；390 仅因断言“标签宽度必须小于行宽”失败（实测 labelW=335、w=335：390 下标签按 CSS 满宽独立成行，属预期堆叠，不是溢出）；文案“主观疲劳（0–10 分）”、表单项纵向堆叠均正确。脚本已改为校验“标签在内容上方独立成行且不越界”；待复跑。 |
| UI-06 通知弹层键盘 | **PASS** | 铃铛 focus → Enter 打开；焦点进入弹层；Tab×3 / Shift+Tab×2 均在弹层内；Esc 关闭、`aria-expanded true→false`、焦点回铃铛 |
| UI-07 账户菜单键盘 | **PASS** | 触发器 Enter 打开→焦点首项 menuitem；Tab×2 / Shift+Tab×2 未逃逸；Esc 关闭→焦点回触发器、`aria-expanded=false` |
| UI-08 模板弹窗键盘 | **PASS** | “新建模板” Enter 打开→焦点入弹窗；Tab×4 / Shift+Tab×3 未逃逸；Esc 关闭→焦点回“新建模板”按钮 |
| UI-09 全局门禁 | **PASS** | 未预期 console/pageerror=0、404/5xx=0、业务写请求=0；Edge 159.0.4402.78 |

> 首轮 UI-02/UI-05 的 FAIL 是核查脚本自身测量/断言问题（已修），不是产品缺陷；其余 7 项通过。两项修正后已在 §4.3 最终复跑中 PASS（9/9）。首轮运行期间前端 `AppLayout.vue` 等在 13:29～13:31 被另一会话修改，故不把首轮记为最终基线。

### 4.3 最终复跑（源码基线 13:42:11，13:47:34～13:49:21）——**9/9 PASS，退出码 0**

**尝试 2（13:44～13:47，环境中断，不计产品失败）**：静态复跑后立即启动浏览器（源码稳定），但 18080 在 13:46:46 被另一会话重启为新进程（pid 24816→46532）：期间 `/auth/csrf`、`/auth/demo-accounts`、`/notifications/unread-count` 返回 500，UI-01～05 通过、UI-06/07/08 因登录/页面数据不可用超时、UI-09 记 3 console + 3 HTTP 500；结果为 5/9。日志保留 `logs/attempt2-backend-restart-1344/`（`browser-check.log`、`browser-checks.json`）；确认系**后端重启窗口**而非 UI/业务写问题（源码指纹在 13:44:10～13:47:21 间未变，业务写请求 0）。

**尝试 3（13:47:34～13:49:21，18080 pid 46532 / 13:46:46 启动、csrf+demo 200，源码未变）**：

| 步骤 | 结果 | 最终实测 |
| --- | --- | --- |
| UI-01 模型控制台（含 13:42:11 的 `.cell-main > *` 断行覆盖） | **PASS** | 1440/768/390/720：rows=17、overflow=0、`trBg=rgb(255,255,255)`、`--el-table-tr-bg-color=#FFFFFF`、`fixedBg=rgb(255,255,255)`；`.cell-main` 全为 normal/anywhere 且无越界；DOM 120 字符连续串 134/134、高 188px。截图 `model-console-{1440,768,390,720-200pct}.png`、`model-console-longtext-390.png` |
| UI-02 训练模板弹窗窄屏表单 | **PASS** | 1440：dialog 720px、overflow 0；768：720px；390：**367px**、4 行均满宽堆叠、16 个控件全部在弹窗内且无内部溢出；720-200pct：677px、overflow 0。截图 `templates-dialog-{vp}.png` |
| UI-03 教师免测审核 review-target | **PASS** | 1440/768/720：target=486px，390：333px；`flex-wrap: wrap`；DOM 长原因 p=458/458 h139（390：305/305 h198），无越界。截图 `teacher-review-{vp}.png` |
| UI-04 训练计划真实空态 | **PASS** | 1440/768/390/720：overflow=0；preview=1166/734/356/686px；真实计划 204 空态 + 预览表单正常。截图 `student-plan-empty-{vp}.png` |
| UI-05 训练计划 mock 打卡/调整/替代模板 | **PASS** | 1440/768/720：打卡 form=528px、4 项；调整 form=468px；替代选项 356/356、高 79px；390：打卡 form=335px、4 项全部 `flex-direction: column`、标签在内容上方独立成行；调整 form=335px、替代选项 333/333、高 79px；长名称正常换行、下拉不越视口。截图 `student-plan-log-{vp}.png`、`student-plan-adjust-{vp}.png` |
| UI-06 通知弹层键盘 | **PASS** | Enter 打开→焦点入弹层；Tab×3 / Shift+Tab×2 未逃逸；Esc 关闭→`aria-expanded=false`、焦点回铃铛 |
| UI-07 账户菜单键盘 | **PASS** | Enter 打开→焦点首项 menuitem；Tab×2 / Shift+Tab×2 未逃逸；Esc 关闭→焦点回触发器、`aria-expanded=false`（最新 `AppLayout.vue` 13:40:45 下复验） |
| UI-08 模板弹窗键盘 | **PASS** | “新建模板” Enter 打开→焦点入弹窗；Tab×4 / Shift+Tab×3 未逃逸；Esc 关闭→焦点回“新建模板” |
| UI-09 全局门禁 | **PASS** | 未预期 console/pageerror=0；404/5xx=0；业务写请求=0；Edge 159.0.4402.78；28 张截图 |

> 最终结果以尝试 3 为准（9/9，exit 0）；首轮 7/9 与尝试 2 的 5/9 均为脚本测量 bug/后端重启环境窗口，不代表产品回归。`browser-checks.json` 为尝试 3 结果；attempt2 结果单独保留。  
> **验证后变更未覆盖**：13:49:39～13:50:02 另一会话修改 `main.css`（主题令牌/浅色侧栏/圆角/shadow，哈希 `15FCCC17…`→`102F9384…`）、`App.vue`、`main.ts` 并新增 `useTheme.ts`；上述 9/9 结果针对验证快照，不适用于主题改造后的当前工作区。需在主题改造静默后重新执行 §3/§4 检查（尤其表格行/固定列背景、侧栏/弹出层、390/200% 与键盘）。

---

## 5. A17 可自动化项与未覆盖边界

**本轮已自动验证（最终基线 13:42:11，13:47:34～13:49:21 复跑）：**
- 键盘：Tab / Shift+Tab / Esc / Enter —— 通知公告弹层、账户菜单、模板弹窗（全员通过）；另教师免测审核/学生训练弹窗以 Esc 关闭验证。
- 200% 缩放等价：720×450 CSS 视口（1440/2）下模型控制台、模板弹窗、免测审核弹窗、训练计划空态/mock 弹窗均无横向溢出/控件越界。
- 当前 Edge 构建（159.0.4402.78）实测；1440/768/390 三档。
- 表格行/固定列背景、长文本断行、移动端表单项、替代模板长选项换行的 DOM 实测；最终 9/9 PASS，无 console/404/5xx/业务写。
- 前端静态检查：typecheck exit 0、Vitest 45 文件/265 项、build exit 0（13:44:10～13:45:09）。

**未做（不写成通过）：**
- 物理打印/PDF 输出、真实屏幕阅读器播报、像素级对比度/灰度/色觉、Firefox/Safari/真实手机；
- 真实浏览器 200% 菜单缩放 UI（以等价 720×450 视口替代）、真实高德/真实外部模型；
- 全站每张表格/每个弹窗的逐页像素级回归（overlay 614 张为 12-27/28 快照对照，本任务为受影响页定向实时核查）；
- 决策门控项（不启动/不验证）；
- 13:28 后另一会话新增的 NotificationPreference/V22、通知偏好弹窗、AppLayout 菜单分组等改动（非本任务 5 文件范围；其测试/构建由该会话负责；本任务最终静态数字 45/265 已包含其当时新增测试，但未对其功能做专项验收；若其后续再改，需重跑）。
- **13:49:39～13:50:02 的主题/浅色侧栏/圆角改造**（`main.css` 67 行令牌改动、`App.vue`、`main.ts`、`useTheme.ts`）：验证结束后才发生，**未覆盖**；表格行背景/固定列、对比度、侧栏与弹层在浅色主题下的观感、390/200% 与键盘均需在主题改造稳定后复核。

---

## 6. 证据与复现

- 脚本：`docs/evidence/final-freeze-20261228/ui-polish-check.mjs`（可重复；只读/mock，无业务写）
- 首轮日志（13:25/13:30 快照，已保留）：`logs/first-run-1325/{typecheck,vitest,build,browser-check,probe,probe2}.log`、`browser-checks.json`
- 最终日志（13:44～13:49）：`logs/typecheck.log`、`logs/vitest.log`、`logs/build.log`、`logs/browser-check.log`、`logs/browser-checks.json`、`logs/source-state-final-{before,after}.txt`
- 环境中断保留：`logs/attempt2-backend-restart-1344/{browser-check.log,browser-checks.json}`（18080 重启导致 5/9；不计产品失败）
- 截图（28 张）：`screenshots/model-console-*.png`、`templates-dialog-*.png`、`teacher-review-*.png`、`student-plan-empty-*.png`、`student-plan-log-*.png`、`student-plan-adjust-*.png`、`keyboard-*.png`
- 命令（`frontend/`）：`npm run typecheck`；`npm test -- --run`；`npm run build`（Node/npm 路径见 §3；TEMP 指向 `frontend/.tmp-build/final-freeze-task26`）
- 复现浏览器：`node docs/evidence/final-freeze-20261228/ui-polish-check.mjs`（从仓库根或任意目录，内部用绝对路径加载 `tests/e2e/node_modules/playwright-core`）
- overlay 核对数据：`git status --short -- docs/evidence/ui-audit/fix-2026-12-27/overlays`（206 折叠条目）；`--untracked-files=all`（484）；JSON：`routes/final.json`、`routes/added.json`、`actions.json`、`supplement.json`、`mock-training/{before,after,check}`
- **当前 vs 验证快照**：`logs/source-state-final-{before,after}.txt` 为验证快照（`main.css` `15FCCC17…`、`AdminExtModelConsole` `197961E3…` 等）；13:50 后当前 `main.css` 已变为 `102F9384…` 并新增 `useTheme.ts`、改 `App.vue`/`main.ts`；重跑前请重新记录指纹。
