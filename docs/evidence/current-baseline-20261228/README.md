# 当前工作区与未提交 UI 修复审计（in-progress snapshot）

| 项 | 内容 |
|---|---|
| 抓取时间 | **2026-12-28 13:39:02（Asia/Shanghai）**；本报告写于 13:40 前后 |
| 性质 | **in-progress snapshot，不是最终冻结基线**。工作区在审计期间持续被并行会话修改（V22 通知偏好增强、AppLayout 侧栏分组、UI 修复证据重拍、a17/final-freeze/exam03 等），本报告只记录抓取时点事实与已完成审计结论 |
| HEAD | `8e9c10e`（`8e9c10e812c7aaefba50fb39eb1fc1861cca2863`，2026-12-28 03:24:19，`feat: EXAM-03 成绩确认公示申诉、FR-07/08、通知偏好/SSE 与全链路证据收口`）；**未提交、未 push、无 staged** |
| 工作区 | `modified tracked = 177`（其中 overlay 图 157、非 overlay 20）；`untracked = 501`（其中 overlays 315、其他约 186）。collapsed 视图约 165 M / 51 ??（含目录条目） |
| 本轮动作 | **只读审计 + 运行态只读探针 + overlay JSON 核对**；按 lead 13:37 指示，**未启动任何前端 typecheck/Vitest/build 或后端 Maven 全量**（抓取时仍有并发 Maven/Vitest/浏览器）；**未修改源码、未覆盖证据、未 commit/push、未清理开发库**。本目录仅新增本 README |
| 边界 | 测试数字全部标注来源；未运行项明确列为未覆盖；并行会话的 `a17-*`、`final-freeze-*`、`baseline-current-*`、`exam03-*`、`final-check-*` 等目录均未改动、未混写 |
| 抓取后变化（写报告期间，13:39–13:41） | 工作区继续变动：`frontend/src/layouts/AppLayout.vue` 13:39:59、`tests/e2e/notification_hardening_flow.mjs` 13:40:08、`docs/evidence/ui-audit/notification-hardening-20261228/hardening-*.png` 13:40:24–33；untracked 由 501 增至 505。进一步证实 V22/侧栏分组处于 in-progress，**均未纳入本快照**；最终状态以 lead 汇总时点为准 |

---

## 1. 一句话结论

1. **5 个 UI 修复文件自成一组、自洽、可审计**（纯 CSS/文案/表单布局，无 API/字段/业务逻辑变化），且已有 `overlays/README.md` 与 `mock-training/README.md` 的 before/after 证据与 44/253 测试记录支撑；**建议作为独立一组提交**。但存在 **1 处 P1 证据/代码不一致**（见 §3.3），修正前不得宣称该项已修。
2. **工作区已不止 5 个 UI 文件**：13:28:42 起并行会话写入 **V22 通知偏好增强**（DND 时间窗 + 渠道偏好，9 文件 +944/−49 + 新迁移/新测试），13:31 起又写入 **AppLayout 侧栏分组折叠**（+约 240 行 + 新测试）。两者在抓取时仍在变动（AppLayout 13:38:41、测试 13:38:57），观测到中途失败后修改，**不能作为基线，也未被我复跑验证**。
3. 已提交的 V21 基线证据（`8e9c10e`，21 类 196 项 / 44 文件 253 项 / D1·D2 61/61）仍然有效，但**截至抓取时点尚未被安静窗口复跑**；**23 类 198 项是 FR-08 历史口径**（含性能基准与旧残留 `ResolverProbeTest`），不得与 21/196 混写（见 §5）。
4. 运行态在 13:37 后发生变化：`5173` 持续服务当前前端源码；`18080` 于 13:37:49 被外部会话改用 `.runtime/notify-hardening-build-20261228` 的 V22 加固构建重启，开发库 `health_check` 已迁移至 **V22**（43 表）；此前 13:02:32–13:37 期间 `18080` 为 `8e9c10e`/V21（见 §6）。**不能把当前 18080 表述为 8e9c10e/V21，也不能把 V22 表述为已验收**。

---

## 2. 抓取时点未提交改动清单与判断

### 2.1 A 组：5 个 UI 修复文件（13:01–13:11，稳定，建议纳入）

| 文件 | mtime | 大小 / git hash | diff | 判断 |
|---|---|---|---|---|
| `frontend/src/styles/main.css` | 13:01:23 | 15,774 B / `3dd51afa87` | 1 行：`.el-table` 的 `--el-table-tr-bg-color` 由 `transparent` 改为 `var(--color-bg-surface)` | 固定操作列/表格行背景正确性；纯令牌，自洽 |
| `frontend/src/views/admin/AdminExtModelConsole.vue` | 13:01:23 | 34,293 B / `f96f53b2d5` | +2 行：`.cell-main` 增 `overflow-wrap:anywhere; white-space:normal` | 模型长文本任意断行；对应 overlay 压力图 `admin_stress_ext-model-console_1_{390,768}.png` 已重拍（13:04:38） |
| `frontend/src/views/admin/AdminGrowthTemplates.vue` | 13:01:23 | 17,466 B / `6b9afd1491` | +16/−1：新增 `@media (max-width:480px)` 表单项 `width:100%;min-width:0`、select/textarea `max-width:100%`；补文件末尾换行 | 窄屏训练模板表单不溢出；与 `admin_growth-templates_1_{390,768}.png`（13:02:56/58）和 `actions.json` 对应 |
| `frontend/src/views/student/StudentGrowthPlan.vue` | 13:11:22 | 53,891 B / `2d4117981c` | +36/−3：`session-form` class + 标签宽 156；RPE 标签文案改「主观疲劳（0–10 分）」；`fit-input-width` + 选项换行；`≤520px` 表单项纵向堆叠/单选内距/提示行高 | 仅展示与移动端排列；字段/接口不变；`mock-training/README.md` 记录 76 张 before/after、四档复测 0 溢出，覆盖该项 |
| `frontend/src/views/teacher/TeacherBatch.vue` | 13:10:23 | 90,508 B / `6865783d17` | +1 行：`.review-target div` 增 `flex-wrap: wrap` | 免测审核姓名/账号在超长时换行；`mock-training/README.md` 记录账号高度 72/36px→18px |

- **合计**：5 文件 `+58/−6`（`git diff --stat`：`main.css 2±`、`AdminExtModelConsole 2+`、`AdminGrowthTemplates 16+/1−`、`StudentGrowthPlan 36+/3−`、`TeacherBatch 1+`）。
- 未改动任何 API、DTO、路由、计算逻辑、权限或测试断言；无硬编码色值；仅用现有设计令牌。
- 抓取时这 5 个文件自 13:11:22 起未再变（稳定约 28 分钟）。

### 2.2 B 组：文档与交接入口（部分仍在被其他会话修改）

| 文件 | 状态 | 变化 | 判断 |
|---|---|---|---|
| `README.md` | M | +3 行：新增 `docs/需求分析交接文档.md` 入口（03:27 快照）与文档索引 | 自洽；可随 UI 组或文档组提交 |
| `docs/需求实现文档.md` | M | +2 行：同一交接入口说明 | 自洽；**但文件本身仍被并行会话写入**（13:34 后仍有 `api.md` 等改动） |
| `docs/待开发与未完成功能/README.md` | M | +2 行：03:27 状态补记（说明 `8e9c10e` 已收口 105 项未提交） | 与交接文档一致；13:37:43 又被修改，提交前需复核 |
| `docs/需求分析交接文档.md` | ??（未跟踪，03:27 创建） | 新交接入口：当前提交/工作区、需求结论、待签决策、下一步、启动提示词 | 内容为文档/提示词；**13:37:43 仍在改**；是否纳入由 lead 定 |
| `docs/通知渠道适配与实时推送边界_2026-12-28.md` | ??（未跟踪，13:31:21） | 边界与方案文档；明确 V22 为「实现中（并行）、尚未验收」、外部渠道仅偏好不发送、WebSocket 未实现 | 与 V22 状态一致；建议随 V22 批次或文档批次提交 |
| `docs/决策确认单_2026-12-28_通知渠道与实时推送.md` | M（+11/−?） | 补 V22 并行实施/验收边界说明 | 决策门控口径未由我改动；由 lead/decision 负责 |
| `docs/api.md` | M（13:34:48） | 接口文档增量（V22 相关） | 仍随 V22 变动，未定稿 |
| `docs/证据与决策包执行报告_2026-12-28.md` | ??（未跟踪，13:37:35） | 汇总报告（他会话产出） | 未审计；按需由 lead 决定是否入库 |

### 2.3 C 组：UI Overlay 证据（157 改 + 315 新增，未跟踪/已跟踪混合）

- 目录：`docs/evidence/ui-audit/fix-2026-12-27/overlays/`。
- 新增未跟踪：`README.md`、`actions.json`、`supplement.json`、`routes/{added,final}.json`、`mock-popovers/`（106 文件：before/analysis/metrics + 4 视口截图）、`mock-training/`（162 文件：before/after/check + README/metrics/extra/popup）、`routes/` 新增路由截图（account*、admin_announcements* 共 16 张）、新增动作/弹窗截图（`admin_actions-*`、`admin_extra_*`、`admin_audit_1_*`、`student_extra_growth-plan_1_*`、`student_exempt_*`、`teacher_actions-batches-2_*` 等）。
- 重写已跟踪 157 张：12-27 23:2x 旧图被 13:02–13:04 新图覆盖（含 routes 45×4 视口、actions、stress、growth-templates、model-console 等）。
- **JSON 自洽性核对（我实际解析）**：
  - `routes/final.json`：180 行 = 45/视口 × 4（390/768/1440/1920）；`wide=[]`、`x=0` 全为 0；`errors` 5 条 = 4×401 + 1×409。
  - `routes/added.json`：16 行 = 4/视口 × 4；`wide=[]`、`x=0`；`errors` 3 条 = 3×401。
  - 合计每档 **49 次**（45+4）；`401` 共 7 次、`409` 1 次，与 `overlays/README.md` 第 17 行描述一致；无页面越界/非预期跳转/JS 异常行。
  - `actions.json` 16 条（8 页面 × 390/768）：`bg=rgb(255,255,255)`、`cut=false` 全部成立；`supplement.json` 4 条（`student_exempt` 390: w/sw=367，768: 520；`model` 390/768: w/sw=134）与 README「学生丁免测和模型长文本复测」一致。
  - `mock-training/README.md`：before/after 各 76 张；52 次成长业务弹窗 + 20 次成绩弹窗 + 4 次次级浮层；390/768 各 20、1440/1920 各 18；复测 76 次，整页横向溢出/弹窗正文溢出/按钮越界/脚本异常 0；typecheck/Vitest 44/253/build 0，输出 `.tmp-build/ui-mock-training-popup`（8.65 s）。
- **限制**：README 自述「前后两阶段间工作区版本发生变化，截图中的其他界面差异不能全部归因于本次修复」；证据由并行会话重拍，我未逐图人工目视，只做了文件/计数/JSON/README 口径核对；`before/` 未变。

### 2.4 D 组：V22 通知偏好增强（**in-progress，禁止纳入当前基线**）

- 观测时间：**13:28:42–13:34:12 写入**，13:36 后仍有测试/验证活动；抓取时最后修改 `NotificationPreferencesDialog.vue` 13:34:12、`docs/api.md` 13:34:48。
- 新文件：
  - `backend/src/main/resources/db/migration/V22__notification_preferences_dnd_and_channels.sql`：`notification_preferences` 增 `dnd_start_time`、`dnd_end_time`、`channel_in_app/email/sms/wechat`（默认 1/0/0/0；外部渠道仅保存偏好，无发送实现）。
  - `backend/src/test/java/com/healthcheck/service/NotificationDndWindowTest.java`（DND 时间窗 6 项，含跨午夜/仅一端时间/全天空等边界）。
- 修改（9 文件 +944/−49，`git diff --stat` 于 13:31 观测）：
  - 后端：`NotificationPreference.java`、`NotificationPreferencesRequest/View.java`、`NotificationPreferenceMapper.java`、`NotificationPreferenceService.java`（+166，DND 时间窗与渠道逻辑）、`NotificationImportExportIntegrationTest.java`（+241，新增偏好/DND/渠道断言；测试数 15→17）。
  - 前端：`api/notification.ts`（+24：`NotificationChannels`、`dndStartTime/dndEndTime/dndActive`、`channels/availableChannels/unavailableChannels` 等）、`NotificationPreferencesDialog.vue`（+313/−?：DND 时间窗、渠道开关、不可用渠道提示）、`NotificationPreferencesDialog.test.ts`（+196）。
- **我的验证状态**：**未验证、不可作为基线**。观测到的他会话中间结果仅作参考：13:29:58–13:31:28 的 `final-check` Vitest 曾 3 项失败（`NotificationPreferencesDialog.test.ts` 2 项：`expected 8 to be 4`、`expected false to be true`；`router.test.ts` 1 项因并发导致的 30s Hook 超时）；随后前端文件 13:32–13:34 被修改；13:32–13:34 的 `final-check` 后端全量曾报 **22 类 204 项通过**（21/196 + `NotificationDndWindowTest` 6 + `NotificationImportExportIntegrationTest` +2，日志 `.runtime/final-check-20261228/backend/backend-full.log`，13:34:14 BUILD SUCCESS），但源码与测试此后仍在改动，**不能引用 204 作为结论**。
- 风险：DND 跨午夜、仅一端时间、渠道偏好持久化、消息过滤是否影响强制类型/教师待办，需在稳定后由 V22 会话给出定向+全量结果与文档；`health_check` 与 `health_check_test` 已被迁移到 V22（`health_check_test_chain` 仍 V21）。

### 2.5 E 组：AppLayout 侧栏分组折叠（**in-progress，禁止纳入当前基线**）

- `frontend/src/layouts/AppLayout.vue`：抓取时 diff **+387/−?（约 +240 行）**，mtime 13:34:34、13:38:41 仍在改；新文件 `frontend/src/layouts/__tests__/AppLayoutSidebarGroups.test.ts`（13:32:27 创建，13:38:57 仍在改）。
- 内容（只读审计）：将菜单按角色分组——学生「我的体测/综合提升/健康指导」+ 独立「授权设置」；教师「教学与成长/训练治理」；管理员「总览与统计/基础与权限/系统运维/训练与营养治理/教学视角」；每组标题为 `<button>`（`aria-expanded`/`aria-controls`/Enter·Space 切换），分组面板 `role="group"`+`aria-labelledby`；按角色 `localStorage`（`hc.sidebar.groups.<ROLE>`）持久化；首屏只展开当前路由所在分组，路由变化自动展开目标分组；桌面整体折叠态改为平铺全部入口（不渲染分组标题）；分组内项 `padding-left:24px`，激活态/徽标保留；`prefers-reduced-motion` 已有规则沿用。
- 判断：代码结构完整、可访问性考虑充分；但**改变了三端菜单顺序与视觉结构**，属于用户可感知的导航变更。审计中观测到其测试 13:32:50 时 4 项全失败（`AppLayoutSidebarGroups.test.ts` 4 项；总 45 文件/264 项），随后源码/测试在 13:34–13:38 连续修改，**最终是否通过未知**。
- 影响：现有 D1/D2（61/61，03:13）与 `browser_flow`（25 步，旧）证据均早于该改动；菜单分组/顺序变更后，导航类 E2E 与截图证据需要重跑或标注历史；`docs/progress`/`test-record`/`demo-script` 尚无该功能记录（待其作者/lead 补）。

### 2.6 F 组：明确不应纳入本次（UI 修复）提交的项

| 路径 | 原因 |
|---|---|
| `frontend/pnpm-lock.yaml` | 项目为 npm（`package-lock.json` 已跟踪、README 用 `npm ci`）；pnpm 试探残留，来源未确认；不删除、不提交 |
| `docs/evidence/a17-current-20261228/`（61 文件）、`a17-automation-20261228/`（60 文件） | task-7/A17 仍在运行中的证据，未完成 |
| `docs/evidence/final-freeze-20261228/`（28 文件，含 `backend-full.log` 196/21、`analytics-perf-5000.json`、`backend-full-v22.log`、`freeze-audit.md`、`screenshots/`） | 外部 final-freeze 会话产物；只作引用，不混写/不代提交 |
| `docs/evidence/baseline-current-20261228/`（preflight 3 文件） | 另一个会话/早先尝试的 preflight（非本报告目录）；不纳入、未改动 |
| `docs/evidence/final-check-20261228/`（`freeze-readiness.md` 等）、`finalize-readiness-20261228/`、`noncode-readiness-20261228/`、`handover-audit-20261228/`、`full-chain-20261227/team/v21-audit-20261228/README.md` | 并行任务（final-check / task-8 / task-9 等）报告，待 lead 汇总 |
| `docs/evidence/exam03-v21-20261228/`（7 文件） | exam03 隔离验证会话产物（含 backend pid/log）；不纳入 |
| `docs/evidence/.edge-probe-profile2/` | 13:33:51 曾出现的 Edge 探针缓存目录（未跟踪）；13:38:41 复核已不存在；若再出现不得提交 |
| `docs/证据与决策包执行报告_2026-12-28.md`、`docs/通知渠道适配与实时推送边界_2026-12-28.md` | 新文档；前者待 lead 审阅，后者随 V22/文档批次 |
| `frontend/src/layouts/AppLayout.vue`、`AppLayoutSidebarGroups.test.ts`、V22 相关 11 个文件 + V22 迁移 | 未稳定/未验收，见 §2.4/§2.5 |

---

## 3. 审计发现

### 3.1 UI 修复自洽性（通过）
- 5 文件均为展示层最小改动；`main.css` 仅改 1 个既有令牌变量，无新增色值；其余为组件 scoped CSS/文案；`StudentGrowthPlan` 表单项 `rpe`、`outcome`、`actualMinutes` 等 v-model 与提交逻辑未动，仅标签宽度/文案/样式；`TeacherBatch` 只加 `flex-wrap`。
- 与证据对应：`overlays/README.md` 第 7–11 行 5 项问题逐条有 before/after/JSON 支撑；`mock-training/README.md` 覆盖 `StudentGrowthPlan`/`TeacherBatch` 两项后补修复；`routes`/`actions`/`supplement` 计数与 README 一致。
- 与测试数字：`overlays/README.md` 与 `mock-training/README.md` 均记「typecheck/44 文件 253 项/build 通过」，与 `docs/evidence/final-freeze-20261228/logs/vitest.log`（13:25:44，44/253）时间线吻合（均早于 V22/AppLayout 分组改动）。

### 3.2 文档链接（通过，但仍在变动）
- README/需求实现文档/待开发README 对 `docs/需求分析交接文档.md` 的引用路径存在且标题一致；交接文档自述 03:27 快照、`8e9c10e` 后状态，并明确 03:15 文件夹的 `HEAD=fac5781/105 项未提交` 为历史时点。
- 风险：`docs/需求分析交接文档.md`、`docs/待开发与未完成功能/README.md`、`docs/需求实现文档.md`、`api.md` 在 13:34–13:37 仍被修改；提交前需以最终版本为准，避免提交半截文档。

### 3.3 **P1：overlays README 与代码/数据不一致（不得据此宣称已修）**
- `docs/evidence/ui-audit/fix-2026-12-27/overlays/README.md:10` 称：「…既有表格行背景变量改用 surface，**模型操作列最小宽度 250→156**。」
- 实际：`frontend/src/views/admin/AdminExtModelConsole.vue:398` 为 `<el-table-column label="操作" min-width="250" fixed="right">`，**HEAD 同为 250**（未提交 diff 只改 `.cell-main` 换行）；`git log -S 'min-width="156"' -- frontend/src` 无任何记录；`overlays/actions.json` 中 `admin/ext/model-console` 的 `w=250`、`cut=false`；全仓 `frontend/src` 无 `min-width="156"`。
- 结论：**「模型操作列 250→156」在代码与证据数据中均不成立**；可能为计划未落地或 README 笔误。**不得据此宣称该项已修复**；本轮未改源码/README，需 lead 让 UI 会话核实后改 README 或补代码（若实际需要收窄，须另行改动并重拍证据、重跑测试）。
- 其余 README 数值（routes 49/档、401×7、409×1、mock-training 76 张、44/253）经核对一致。

### 3.4 运行时行为观察（对基线的影响）
- 观测到并发环境导致的中途失败（非代码定论）：
  - `.runtime/final-check-20261228/frontend/vitest.log`（13:29:58–13:31:28）：45 文件 / 264 项，**3 失败**（`NotificationPreferencesDialog.test.ts` 2 项、`router.test.ts` 1 项 30s Hook 超时）；随后 `vitest-retry.log`（13:32:50）：**45 文件 / 264 项，4 失败**（全部 `AppLayoutSidebarGroups.test.ts`）；之后 AppLayout/测试继续修改。
  - `.runtime/final-check-20261228/backend/backend-full-attempt1-concurrency-failure.log`（13:29:08）：首次后端全量因并发失败；13:34:14 重跑 204 项通过（V22 增量）。
  - 结论：在并行写入/构建/浏览器环境下，测试结果会受并发污染（超时、半成品源码、target 被清理）；**最终数字必须在静默窗口重跑取得**。

---

## 4. 已完成/未完成的验证动作（诚实边界）

| 动作 | 状态 | 说明 |
|---|---|---|
| 只读 diff 审计（5 UI 文件、文档、V22、AppLayout 分组、overlay JSON） | **已完成** | 见 §2、§3 |
| 工作区/运行态/端口/DB/进程抓取 | **已完成** | 抓取 13:39:02，见 §6 |
| `5173` 反映当前源码（HTTP 只读探测） | **已完成** | 13:28–13:29：`GET /` 200；`/src/styles/main.css` 含 `--el-table-tr-bg-color: var(--color-bg-surface)`；`StudentGrowthPlan.vue` 主模块含 `session-form`/`主观疲劳（0–10 分）`/`fit-input-width`，style 模块含新 CSS；`TeacherBatch.vue` style 含 `flex-wrap:wrap`；`AdminGrowthTemplates.vue`/`AdminExtModelConsole.vue` style 含新 CSS。AppLayout 在 13:34–13:38 又改，Vite HMR 应即时生效，未再逐项复测 |
| `18080`/`18084` 探测 | **已完成（只读）** | 见 §6；`/api/v1/me` 等未登录返回 401 |
| 前端 `typecheck` / `Vitest` / `build`（本会话独立执行） | **未执行** | lead 13:37 指示不启动；抓取时存在并发 Maven/Vitest/浏览器且源码仍在变。引用他会话 13:25 的 44/253、build 13:26:18 作为 V21 基线，**非我复跑** |
| 后端全量（隔离 `health_check_test_chain`） | **未执行** | 同上；13:36:23 起外部在跑 V22 性能基准（`health_check_test`），且 V22/AppLayout 未稳定。引用 13:25 的 21/196 作为 V21 基线 |
| D1/D2 浏览器 | **未重跑** | 按 lead 要求；已有 61/61 记录为 03:13 V21 构建，早于 13:0x UI/侧栏/V22 改动，仅作历史证据 |
| 真实模型/外部渠道/高德 | **未调用** | 无真实数据、无真实密钥 |

---

## 5. 已提交基线证据（V21 / `8e9c10e`）与数字口径

> 以下均为**他处已落盘证据**或任务背景已确认数字，我做了日志/文件核对；本轮未复跑，故不能替代静默窗口的最终复跑。

### 5.1 后端：21 个测试类 / 196 项（默认全量）
- `docs/evidence/final-freeze-20261228/backend-full.log`（13:25:32 结束）：`Tests run: 196, Failures: 0, Errors: 0, Skipped: 0`，`BUILD SUCCESS`，`Total time: 58.052 s`，`Finished at: 2026-12-28T13:25:31`。
- 13:24 全量运行前确认无并行 Maven；本次 `target/surefire-reports` 仅出现 21 个当前测试类（见 §5.3）。
- 任务背景记录：03:18 本会话实跑同为 **21 类 196 项**；`docs/evidence/baseline-current-20261228/backend-full-test.log`（13:30:53，242 KB，他会话）为同基线另一次落盘。
- **V22 增量**：13:32–13:34 在 V22 工作树上全量观测到 **22 类 204 项通过**（21 个既有类 + `NotificationDndWindowTest` 6 项；`NotificationImportExportIntegrationTest` 15→17），见 `.runtime/final-check-20261228/backend/backend-full.log`（13:34:14 BUILD SUCCESS）；但源码/测试随后继续变动，**204 不是最终数字**。

### 5.2 前端：44 文件 / 253 项
- `docs/evidence/final-freeze-20261228/logs/vitest.log`：`Test Files 44 passed (44)`、`Tests 253 passed (253)`（13:25:44 结束，19.16 s）。
- `docs/evidence/final-freeze-20261228/logs/typecheck.log`（13:25:24，`vue-tsc --noEmit`，无错误输出）；`logs/build.log`（13:26:18，`✓ built in 10.83s`）。
- 与 `progress §103`/`test-record §73` 的 03:04–03:07 记录（44 文件 253 项、typecheck/build 0）一致；`overlays/README.md` 与 `mock-training/README.md` 的 44/253 亦有 03:13 前记录。
- **V22/侧栏分组后**：13:32:50 `final-check` 为 45 文件 / 264 项（新增 `AppLayoutSidebarGroups.test.ts`、`NotificationPreferencesDialog.test.ts` 扩项等），**4 失败后源码继续修改**；截至抓取未再看到通过记录，**不可作基线**。

### 5.3 23/198 与 21/196 的口径（重要，勿混写）
- 当前 `backend/src/test/java` 共 **22 个测试类文件**：**21 个 `*Test.java`** + 1 个 `perf/AnalyticsPerformanceBenchmark.java`（类名不以 `Test` 结尾，默认 `mvn test` 不执行）。
- 默认全量 = **21 类 / 196 项**（13:25、03:18 均如此）；显式加性能基准 = **22 类 / 197 项**。
- `progress §103` 的 **23 类 / 198 项**（FR-08 实跑 03:04–03:06，`-q test`）多出的 1 类/1 项来自当时 `target/test-classes` 中**旧残留 `ResolverProbeTest`**（源码已不存在；`backend/target/surefire-reports/TEST-com.healthcheck.service.ResolverProbeTest.xml` 为 12-25 17:09 旧文件），另含 `AnalyticsPerformanceBenchmark` 1 项 → 196+1+1=198。
- 结论：**默认全量应报 21 类/196 项；含性能基准 22 类/197 项；23/198 仅作历史口径说明**。建议由 lead/H-03 在 progress/test-record/交接文档统一措辞（当前 `docs/需求分析交接文档.md` 已提示「不要混用」）。

### 5.4 浏览器与性能（V21，历史时点）
- D1 `fullchain_auth_flow.mjs` **61/61**、D2 `fullchain_pages_flow.mjs` **61/61**：03:07–03:13 在 V21 当前构建上复跑（`progress §105`、`test-record §75`：`docs/evidence/full-chain-20261227/team/current-build-d1/`、`stageD-pages-current-build3.log`）；`browser_flow.mjs` 25 步为更早历史主链路。**均早于 13:0x UI 修复、AppLayout 菜单分组与 V22**，不能代表抓取时点工作区。
- 性能：13:28:42 落盘 `docs/evidence/final-freeze-20261228/analytics-perf-5000.json` + `backend-perf.log`（V21 复测；另有 13:36:23 启动的 V22 性能基准写入 `analytics-perf-5000-v22.json`，抓取时未完成/未核对）。本轮不引用性能数字作结论，具体口径待 perf 报告作者与 lead 统一。

---

## 6. 抓取时点运行态（13:39:02，只读核对）

| 项 | 抓取时点事实 | 备注 |
|---|---|---|
| 5173 | Vite dev（PID 7292，13:02:27 启动） | 服务当前工作区前端源码；13:28–13:29 探测已确认 5 个 UI 修复生效；13:34–13:38 AppLayout 又改，HMR 应生效，未再逐项复测 |
| 18080 | **PID 24816，13:37:49 启动**，命令为 `jdk-17 … -jar .runtime/notify-hardening-build-20261228/backend/target/health-check-backend-1.0.0.jar`；`/api/v1/me` 401 | **13:02:32–13:37 期间** 18080 为 PID 29076（JDK 25，`backend/target` 03:03:40 的 33.8MB fat jar，含 V18–V21、`TeacherWorkloadService`、`NotificationStreamService/Preference`，无 V22）；**13:37:49 起被外部会话换成 V22 加固构建**。不可再表述为「18080 = 8e9c10e/V21」 |
| 18084 | PID 45312，13:32:57 启动，运行仓库 `backend/target/health-check-backend-1.0.0.jar`（13:35:41，**1,279,426 B**，含 `V22__…sql`）；`/api/v1/me` 无响应/未确认 | 仓库 `target` 下 jar 已变为 1.28MB（疑为未 repackage/重打包中），与 13:35:41 的构建活动相关；非 18080 使用 |
| 开发库 `health_check` | **V22**，43 张业务表（表数未变，V22 仅 ALTER `notification_preferences`） | 13:28 时为 V21；抓取时已由外部会话迁移到 V22。**未清理、未改数据** |
| 测试库 | `health_check_test` = **V22**（13:36 起的性能/全量用）；`health_check_test_chain` = **V21**（本轮未使用，保持原状） | `health_check_exam03_v21_20261228` 为 exam03 会话独立库 |
| 其他端口 | 仅 5173/18080/18084（探测时）；`a17-qa` 只读浏览器探针在跑（非外部写源码） | — |
| 后台进程 | 抓取时 Maven 性能基准（13:36:23 起）、a17 探针、V22 构建/验证活动并存；未杀任何进程 | — |

> 说明：lead 13:34 复核时「V22 尚未打包重启、18080=8e9c10e/V21、开发库 V21」在 13:28–13:36:25 成立（我 13:28 核实：jar 03:03:40 33.8MB、健康库 V21/43 表、18080 PID 29076）；**13:37:49 后外部会话已完成 V22 加固构建重启与 V22 迁移**，故本报告按抓取时点（13:39:02）如实记录，并保留变化时间线。`health_check` 的 V22 迁移与 18080 的 V22 运行**均非本会话操作、也未经本会话验收**。

---

## 7. 建议提交范围与后续步骤（供 lead 决策；本轮未提交）

### 7.1 建议（分三批，避免把 in-progress 混入）
1. **批次 1（立即可做，风险低）——5 个 UI 修复 + overlay 证据 + 文档入口**：
   - 源码：`frontend/src/styles/main.css`、`views/admin/AdminExtModelConsole.vue`、`views/admin/AdminGrowthTemplates.vue`、`views/student/StudentGrowthPlan.vue`、`views/teacher/TeacherBatch.vue`。
   - 证据：`docs/evidence/ui-audit/fix-2026-12-27/overlays/`（157 改 + 新增 README/actions/supplement/routes/mock-popovers/mock-training/新截图，共 315 新）。
   - 文档：`README.md`、`docs/需求实现文档.md`、`docs/待开发与未完成功能/README.md`（提交前复核 13:37 后是否还被改）、`docs/需求分析交接文档.md`（若 lead 接受）。
   - **前置**：先修正 §3.3 的 P1（改 README 或补代码+重拍+重测）；确认 13:37 后文档未被继续改；确认 V22/AppLayout 不被 `git add` 带入（按明确路径）。
   - **注意**：仅提交该批次时，测试数字仍为 21/196、44/253（V21 记录），不要写 V22/204/264。
2. **批次 2（待稳定+复跑后）——V22 通知偏好 DND/渠道 + AppLayout 侧栏分组 + 相关文档/测试**：
   - 需 V22 会话确认完成；AppLayout 侧栏分组确认完成；全量前端/后端在静默窗口复跑通过；补/确认 V22 验收（DND 边界、渠道偏好、强制类型、SSE 兼容）与侧栏分组测试；文档（`api.md`、`需求实现文档`、`通知渠道适配…`、`决策确认单…`、progress/test-record）同步。
   - 菜单分组属用户可感知导航变更，建议补一次浏览器核对（含 390/768 侧栏与键盘）。
3. **批次 3（证据/交接，按 lead 汇总）**：`a17-current-20261228/`、`final-freeze-20261228/`（核对后再决定入库）、`final-check-20261228/`、`noncode-readiness-20261228/`、`handover-audit-20261228/`、`exam03-v21-20261228/`、`docs/证据与决策包执行报告_2026-12-28.md` 等——由各任务负责人交 lead 审阅，不混入代码提交。
- **明确排除**：`frontend/pnpm-lock.yaml`、`docs/evidence/.edge-probe*`、`docs/evidence/baseline-current-20261228/`（非本报告目录）、`tests/e2e/docs/`（如仍在）等临时/历史残留。不要 `git add -A`。

### 7.2 后续验证清单（静默窗口，串行）
1. 等 V22 + AppLayout 侧栏分组源码/测试静默 ≥60s、无并发 Maven/Vitest（a17 只读浏览器可不计，但避免与性能基准同时跑）。
2. 前端（DSH Node，`C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe`；`TEMP/TMP/TMPDIR=frontend/.tmp-build/baseline-20261228/tmp`；build 输出 `frontend/.tmp-build/baseline-20261228/dist`，勿动 `dist/`）：typecheck → Vitest → build；记录文件/项数并与 44/253 对比新增测试。
3. 后端全量（先确认无 Maven；设 `TEST_DB_URL=jdbc:mysql://127.0.0.1:3307/health_check_test_chain?...`、`TEST_DB_USER/PASSWORD=health_app/HealthCheck@2026!`；或由 lead 指定库）：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`；记录类/项（预期 21/196 + V22 的 `NotificationDndWindowTest` 6 项 + `NotificationImportExportIntegrationTest` 增量；以实际输出为准），并单独说明 perf 基准不随默认全量执行。
4. 运行态：重启前确认 `18080` 当前用的是哪个构建（`.runtime/notify-hardening-build-20261228` vs 仓库 `target`）；确认 `health_check` V22 由谁迁移；若需基线验证，应使用独立 DB/端口，避免污染开发库。
5. 浏览器：菜单分组 + V22 通知偏好/DND 上线后，至少补一次导航/通知偏好/侧栏分组只读核对；D1/D2 61/61 作为 03:13 历史证据注明时点，或由 lead 决定是否重跑。
6. 文档：lead 统一 `progress`/`test-record`/交接文档数字：21/196（默认）、22/197（含性能基准）、23/198（历史残留口径）、44/253 → 新数字、V22/侧栏分组状态、P1 修正、运行态时间线。

### 7.3 风险
- **并发写入**：13:24–13:39 期间至少 5 类并行活动（V22、侧栏分组、A17 探针、final-freeze、exam03/final-check），已造成观测到的测试假失败/超时与 `target` 抖动；任何在非静默窗口取得的数字都不可作为最终基线。
- **证据口径**：P1（250→156）未修；`overlays/README.md` 自述两阶段工作区不同；`mock-*` 为路由 mock；A17 只读探针与真实读屏/物理打印不同；不要扩大结论。
- **运行态漂移**：`18080` 已从 8e9c10e/V21 变为 V22 加固构建；`health_check` 已 V22；`backend/target` jar 13:35:41 为 1.28MB（与 03:03:40 的 33.8MB 不同，需确认是否完整可执行）；`health_check_test_chain` 仍 V21（V22 代码测试会自动迁移它，注意隔离）。
- **文档仍在变**：交接文档/待开发README/需求实现文档/api.md 13:34–13:37 仍在改；`docs/证据与决策包执行报告_2026-12-28.md`、`通知渠道适配…` 为新文档未审计；提交前需复核最终版本。
- **未做**：本会话未跑任何测试/构建；V22、侧栏分组、D1/D2、性能、真实模型均未由本会话验证。

---

## 8. 证据与索引（本报告引用）

| 内容 | 路径 |
|---|---|
| 本报告（in-progress snapshot） | `docs/evidence/current-baseline-20261228/README.md` |
| 5 个 UI 修复 diff | `git diff -- frontend/src/styles/main.css frontend/src/views/admin/AdminExtModelConsole.vue frontend/src/views/admin/AdminGrowthTemplates.vue frontend/src/views/student/StudentGrowthPlan.vue frontend/src/views/teacher/TeacherBatch.vue` |
| Overlay 审计说明与数据 | `docs/evidence/ui-audit/fix-2026-12-27/overlays/README.md`、`actions.json`、`supplement.json`、`routes/{final,added}.json`、`mock-training/README.md`、`mock-popovers/` |
| V21 后端全量（21 类 196 项） | `docs/evidence/final-freeze-20261228/backend-full.log`（13:25:31）；另见 `docs/evidence/baseline-current-20261228/backend-full-test.log` |
| V21 前端（44 文件 253 项 / build） | `docs/evidence/final-freeze-20261228/logs/vitest.log`（13:25:44）、`logs/typecheck.log`、`logs/build.log` |
| V21 性能基准 | `docs/evidence/final-freeze-20261228/analytics-perf-5000.json`、`backend-perf.log`（13:28:42） |
| V22 中间结果（仅参考，非结论） | `.runtime/final-check-20261228/backend/backend-full.log`（13:34:14，204 项）、`docs/evidence/final-freeze-20261228/backend-full-v22.log`（13:36:17）、`.runtime/final-check-20261228/frontend/vitest.log`/`vitest-retry.log`（45/264，含失败） |
| D1/D2 61/61（03:13，V21） | `docs/progress.md` §105、`docs/test-record.md` §75、`docs/evidence/full-chain-20261227/team/current-build-d1/`、`stageD-pages-current-build3.log` |
| V22 迁移与测试（未稳定） | `backend/src/main/resources/db/migration/V22__notification_preferences_dnd_and_channels.sql`、`backend/src/test/java/com/healthcheck/service/NotificationDndWindowTest.java` |
| 侧栏分组（未稳定） | `frontend/src/layouts/AppLayout.vue`、`frontend/src/layouts/__tests__/AppLayoutSidebarGroups.test.ts` |
| 交接/决策文档（未纳入） | `docs/需求分析交接文档.md`、`docs/通知渠道适配与实时推送边界_2026-12-28.md`、`docs/决策确认单_2026-12-28_通知渠道与实时推送.md` |
| 其他并行产物（未纳入） | `docs/evidence/a17-current-20261228/`、`a17-automation-20261228/`、`final-freeze-20261228/`、`final-check-20261228/`、`exam03-v21-20261228/`、`noncode-readiness-20261228/`、`handover-audit-20261228/`、`finalize-readiness-20261228/`、`baseline-current-20261228/`（非本报告目录） |

> 本报告由 integrator（task-6）在 2026-12-28 13:39–13:41 只读审计后写入；**未提交、未 push、未删除/覆盖任何既有证据、未修改源码或共享文档（progress/test-record 等）**。如需补测或纳入提交，请 lead 在 V22/AppLayout 稳定后另行安排。
