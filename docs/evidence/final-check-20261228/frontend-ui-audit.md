# 前端验证与 UI overlay 证据审计（2026-12-28）

- 审计人：frontend-ui-auditor（task-2）
- 审计对象：未提交的 13:00 UI 收口（弹窗/长文本/固定操作列/训练计划与教师审批）及其证据，以及当前前端基线
- 源码截止：`HEAD=8e9c10e`（2026-12-28 03:24:19 +08:00）；本次审计的 13:00 UI 修复工作区状态为
  `main.css`、`AdminExtModelConsole.vue`、`AdminGrowthTemplates.vue`（13:01:23）、`TeacherBatch.vue`（13:10:23）、`StudentGrowthPlan.vue`（13:11:22）；
  证据产生于 13:02～13:15；`overlays/README.md` 13:04:54、`mock-training/README.md` 13:12:22。
- 并行变化说明：13:28:43 起另一会话加入 V22 通知渠道/免打扰改动，13:29:23～13:32:27 修改了
  `api/notification.ts`、`components/NotificationPreferencesDialog.vue`、`components/__tests__/NotificationPreferencesDialog.test.ts`、
  `layouts/AppLayout.vue`，并新增未跟踪 `layouts/__tests__/AppLayoutSidebarGroups.test.ts`（13:32:27）。
  本报告把 **13:00 UI 收口** 与 **13:28 后 V22/并行改动** 严格分开；13:00 的 5 个 UI 文件在本次审计期间未被并行改动（mtime 见上）。
- 未修改任何源码、现有文档、截图或数据；未提交；未启动/重启/停止 5173、18080、后端、E2E 或浏览器实例。
- 结构化复核产物（本次生成，非证据原件）：`.runtime/final-check-20261228/frontend/audit/evidence-summary.json`、
  `image-sanity.json`、`git-status-frontend-src.txt`；命令日志见 `.runtime/final-check-20261228/frontend/`。

## 1. 结论摘要

1. **证据主体自洽**：`overlays` 目录下 636 个文件（含 mock）在数量、宽度档位、路由次数、401/409 次数、操作列透明背景 16→0、
   mock-training 76 对截图与逐行指标变化上均能与 README 对应；未发现空文件、占位图或损坏 PNG（见 §2）。
2. **有 4 处 README/数据/实现不一致或不受支持**：
   - `overlays/README.md` 写“模型操作列最小宽度 **250→156**”，实际是 **156→250**（`before/actions.json` 156 → `actions.json` 250；源码 `min-width="250"`；followup README 亦为 156→250）。
   - `overlays/stress.json`（根目录，mtime 23:20:49）仍记录 `admin_stress_ext-model-console_1` 的 `wide:["cell-main"]`、`actions:[[156,324]]`，
     与最终源码（`overflow-wrap:anywhere`、操作列 250）、`actions.json`、`supplement.json` 的 134/134 相矛盾；根目录同名截图已于 13:04:38 重拍，但 JSON 未更新。
   - 训练模板“最终 390 下 367/367、768 下 720/720”和“水平滚动 55px 后”两个数字没有落盘 JSON 支撑；`dialogs.json`（首次复测）在模板 390 行仍有 `wide`，README 已说明以“最终截图及上表最新测量”为准，但最终测量数据未保留。
   - 外层 `docs/evidence/ui-audit/fix-2026-12-27/README.md` 仍是旧的“35 文件 162 项”与“5×401+1×409”（mtime 23:12:51），未随 `overlays/README.md`（44/253、7×401+1×409）更新；编号 180 次仅覆盖该外层旧轮，不能与新 196 次混用。
3. **`mock-popovers/` 是未登记的半成品**：118 个文件（116 PNG + 2 JSON），只有 `before/`，无 README、无 `after/`，且 120 条测量中 31 条（12 个前缀）在 390/768/1440/1920 仍有 `r > viewport` 或 `clip`；不计入任何“overflow 0”结论，也不应随核心 overlay 证据一起提交。
4. **文档缺口明确**：`docs/progress.md`、`docs/test-record.md` 均停在 03:14（最新 §105 / §75），没有 13:00 UI overlay/mock-training 修复记录；除证据 README 外，docs 无任何 mock-training / mock-popovers / overlay 修复引用。
5. **当前基线因并行 V22 处于变动窗口**：
   - 13:00 UI 基线（含 freeze 13:25 快照）：typecheck 0、Vitest **44 文件 253 项全部通过**、build 2435 modules/18.03s 均成立；
   - 本人在 13:29:58 的首轮 Vitest 撞上 V22 在写文件 + 机器高载：44 文件 253 项中 3 项失败（2 项 NotificationPreferencesDialog 因 13:29:54/13:30:30 在改源码/测试，1 项 router 30s hook 超时）；
   - 13:32:28 重试时 V22 已新增 1 个测试文件：**45 文件 264 项，4 项失败、260 项通过、2 个 rAF unhandled error**（全部为 V22 `AppLayoutSidebarGroups` 新特性/新测试，与 13:00 UI 修复无关）；重试已无超时。
   - 因此 **不能把 44/253 或 45/264 写成“当前冻结基线”**；44/253 只对应 13:00 UI 收口 + 13:25 冻结快照，45/264 是 V22 进行中的中间态。

## 2. 证据数量、档位、日期与真实性

计数口径：`docs/evidence/ui-audit/fix-2026-12-27/overlays`。

| 区块 | 文件/数据 | 核对结果 |
|---|---|---|
| `overlays` 根 | 83 文件（78 PNG + README/actions/dialogs/stress/supplement） | 78 PNG = 390×844 39 张 + 768×1024 39 张；另有 3 张为全页高截图（887/1321/1128），非异常 |
| `overlays/before` | 74 文件（70 PNG + actions/dialogs/extra/stress JSON） | 70 PNG = 390/768 各 35；与根目录同名 PNG 共 70 对 |
| `overlays/routes` | 199 文件（196 PNG + final/added/metrics JSON） | 196 PNG = 4 档各 49；与 final(180)+added(16) 行一一对应，0 缺失 |
| `overlays/mock-training` | 162 文件（before 79 + after 79 + check 3 + README 1） | 每阶段 76 PNG；390/768 各 20、1440/1920 各 18；76 行全覆盖、文件名一一对应；`check/` 另 2 张 390 调试图 |
| `overlays/mock-popovers` | 118 文件（before 114 + 子目录 `teacher_batches/` 4） | 116 PNG（29 前缀 × 4 档）+ metrics/analysis 2 JSON；只读 before |
| 合计 | **636 文件** | 与 freeze-audit 的 636 一致；此前“overlays 484 dirty”为 dirty 口径，不是文件总数 |

- PNG 真实性：共 **614 张 PNG**（root 78 + before 70 + routes 196 + mock-training 152 + check 2 + mock-popovers 116）。全部有合法 PNG 签名、IHDR 宽度与文件名档位一致；Pillow 统计 608 张主目录图无近空白图（routes 最低 std 9.0/376 色，overlays 最低 std 13.4/1096 色，mock-training 最低 48.2，mock-popovers 最低 11.1/602 色）；无 0 字节或 1×1 占位文件。
- 日期：`before/` 与旧轮截图集中在 2026-12-27 23:16～23:21；13:00 轮重拍/新增在 12-28 13:02～13:15；mock-training 为 13:07:19～13:11:34；mock-popovers 为 13:14:54～13:15:56。时间与 README 的“12-27 至 28 日”一致。
- 配对真实性：overlays 70 对中 **21 对字节完全相同、49 对不同**；mock-training 76 对中 **29 对相同、47 对不同**（390 反馈/调整/浮层、免测姓名等均包含在变化集内）。相同对说明并非所有页面都受本次修复影响（如 768 下的部分页面/普通历史抽屉），不构成造假，但“前后对照”不能理解为 76 张全部有视觉差异。
- 截图内容未做像素级目视复核（本模型不支持图片输入）；仅做结构、尺寸、非空、哈希差异与 JSON 交叉核对。mock-training README 中“教师成长审核意见框填写模拟长文本”无对应 JSON 字段，无法从数据独立确认。

## 3. 逐项声称核对

### 3.1 路由巡检（180 + 16，每档 49 次，401×7 + 409×1）

- `routes/final.json`：180 行，390/768/1440/1920 各 45；`added.json`：16 行，各 4；合计 196 行、**每档 49**、**49 个唯一 role+path**（含 `/account` 三角色与 `/admin/announcements`），49 个组合均覆盖 4 档 → 与 README 完全一致。
- 196 张截图与 196 行一一对应；`x` 非 0 = 0 行；`wide` 非空 = 0 行；`url != path` = 0 行（无未预期跳转/登录回跳）。
- `errors`：final 4×401 + 1×409，added 3×401 → **401 共 7 次、409 共 1 次**，与 README 一致。无 pageerror/JS 异常条目，但 JSON 无独立 JS-error 字段，只能按 `errors` 未出现非资源错误间接认定。
- 旧基线 `routes/metrics.json`（23:21:41，180 行）显示：`x!=0` 0；37 行 `wide` 均为 `echart__sr-only`(hidden) 或内部滚动容器(`overflow-x:auto`，如 `item-table-wrap`)，即“可见越界 0、内部滚动保留”在旧轮成立。`final.json` 删除了 `codes/links/innerScroll/err` 字段，因此“JS 错误 0”“内部表格滚动仍保留”在最终数据中缺少对应字段（视觉截图仍在）。
- `routes/metrics.json` 未在 README 中登记，属于未说明的旧基线文件。

### 3.2 弹窗/抽屉宽度

- `before/dialogs.json`（40 行）：390 下宽度 460、500、520、540、560、620、640、720、840 等；`dialogs.json`（42 行）390 下统一 **366.59**（≈367），right=378.30，`wide=[]`；768 下保持原宽（460～640），840 的检索弹窗收为 **721.91（≈722）** → 与“固定宽 460～840 改为 min(原宽, 94vw)、390 约 367、768 检索框约 722”一致。
- 源码复核：`grep 94vw` 命中 AdminUsers/AdminClasses/AdminItems/AdminRules/AdminGrowthTemplates/AdminGrowthCanteen/AdminGrowthFoodLibrary/AdminExtModelConsole/TeacherHome/TeacherGrowthTemplates/TeacherTest/StudentHistory 等全部登记文件，且 `StudentGrowthPlan` 四个弹窗均为 `min(原宽, 94vw)`。
- `dialogs.json` 是“首次复测”：`admin_growth-templates_1 @390` 仍有 `wide=["el-dialog__body","el-form …","tpl-form__row","tpl-form__row"]`，README 已声明模板以最终截图/最新测量为准，不隐瞒。
- **未落盘**：模板最终 367/367、720/720；`admin_growth-templates_1_390.png` 确于 13:02:56 重拍（较旧图更新），但无最终测量 JSON。`supplement.json` 只含免测与模型文本。

### 3.3 固定操作列（8 页 × 2 档、透明 16→0、最小宽度）

- `before/actions.json` 16 行，16 个固定操作单元格 `bg="rgba(0, 0, 0, 0)"`；`actions.json` 16 行全部 `bg="rgb(255, 255, 255)"`、`cut=false` → **透明背景 16→0 成立**；8 个页面（users、batches/2、items、rules、growth/templates、growth/canteen、growth/foods、ext/model-console）× 390/768 = 16 条，成立。
- 宽度 before→after：`batches/2` 190→250、`rules` 190→210、`growth/templates` 150→180、`ext/model-console` **156→250**；users 190、items 96、canteen 90、foods 72 不变。当前源码操作列 width 与 after 值逐一吻合（TeacherBatch 主表 250、AdminRules 210、Templates 180、Foods 72、Canteen 90、Items 96、Users 190、ExtModel 250）。
- **不一致**：README 写“模型操作列最小宽度 250→156”，方向写反；应为 156→250。`stress.json` 中 `actions:[[156,324]]` 是旧值残留。
- “水平滚动 55px 后”未存入任何 JSON（`actions.json` 无 scroll 字段），仅 README 文字，无法复核该条件。
- 机制：`main.css` 将 `--el-table-tr-bg-color` 由 `transparent` 改为 `var(--color-bg-surface)`，与 16 个单元格由透明变白一致；全局表格行背景受此变量影响，属全局视觉变更（见 §5 风险）。

### 3.4 长文本与 mock-training 专项

- `mock-training`：`before/`、`after/` 各 **76 张同名截图**；`metrics.json` 52 行（每档 13）、`extra.json` 20 行（每档 5）、`popup.json` 4 行（仅 390/768 各 2），合计 76 行，与 76 张截图一一对应；6 个 JSON `errors` 均为 `[]` → “52+20+4=76 次”成立。
- `after` 全量检查：`x=0`、`wide=[]`、`dx=0`、`right<=width`、`bottom/footer<=height`、浮层完全在视口内、errors=0 → “复测 76 次，整页横向溢出、弹窗正文溢出、浮层/底部按钮越界、脚本异常、控制台错误均为 0”有数据支撑（`before/popup.json` 的 2 条 `popupOver=true` 正是被修项）。
- 逐项变化与 README 对应：
  - 反馈标签超高：`student_plan-1` 在 **四档** `labels` 由 2 → 0（“四档反馈标签超高由每档 2 个降至 0”成立）；
  - 390 两行→一行：`student_plan-1/3/4/5_390` 的 `groups` 由 `[2]` → `[1]`（反馈 + 三种调整，共 4 场景成立）；
  - 免测姓名/账号分行：`teacher_exempt-1/2` 在 390 `loginHeight` 72→18、768/1440/1920 36→18（8 行，README 数字完全吻合）；
  - 替代模板浮层：`student_popup_plan-2` 浮层宽 1079.09 → **335@390 / 358@768**，`x` 689/311→0，`popupOver` true→false；改期日历宽 **324**（两档），x=66/228，均在视口内 → README 数字全部吻合；
  - 源码：`StudentGrowthPlan.vue` 的 156px 反馈标签、`主观疲劳（0–10 分）`、≤520px 纵向表单、`fit-input-width`、`.session-form__alternative` 换行；`TeacherBatch.vue` 的 `.review-target div { flex-wrap: wrap }`；`AdminExtModelConsole.vue` `.cell-main { overflow-wrap:anywhere; white-space:normal }` —— 与专项描述一一对应。
- `check/` 有 2 张 390 调试图与 `popup.json`（未计入 76），JSON 仅 `req` 列表、无 `rows`，属调试中间产物，README 未说明但不影响计数。
- **未独立验证**：“教师成长审核复测意见框填写模拟长文本”无结构化字段；`metrics.json` 中 `teacher_reviews-2/3` 只有标题/边界数据，未见意见文本长度。
- 数据完整性小瑕疵：`before/popup.json` 与 `after/popup.json` 的 `req` 列表含重复项/顺序不同（非指标），`before/metrics.json` 的 `req` 仅 27 项；不影响布局指标。

### 3.5 食物名/别名提示、历史抽屉、模型 120 字符

- `AdminGrowthFoodLibrary.vue` 第 515～516 行对 `row.name` 与 `row.aliases` 均设置 `:title` → “食物名和别名增加原文提示”有源码支撑；无专项 JSON，属于代码+截图证据。
- `StudentHistory.vue` `.drawer-head { overflow-wrap: anywhere }`（1477～1480 行）→ 长批次名换行有源码支撑；`student_stress_history_1` 前后哈希不同、`dialogs.json` 中 `student_history_1` `wide=[]`；`before/stress.json` 无 `student_history` 专项行，故“关闭按钮不被挤出”仅有截图与源码，无专项测量。
- 模型长文本：`supplement.json` 记录 `model w=134, sw=134`（390/768）→ “120 字符连续串实测 134/134”的**结果值**有据；120 字符输入本身与“连续串”长度未落盘。
- 免测弹窗：`supplement.json` `student_exempt` 390 w=367/sw=367/right=378.30、768 w=520/sw=520 → 与“学生丁免测（只打开未提交）”及 367/520 一致；截图 `student_exempt_390/768.png` 存在（13:04:35）。

## 4. 前端基线（实跑）

环境：DSH Node `v24.21.0`；`TEMP/TMP/TMPDIR=C:\Users\ASUS\Desktop\Health Check\.runtime\final-check-20261228\frontend\tmp`；工作目录 `frontend/`；未覆盖 `frontend/dist`。
日志目录：`.runtime/final-check-20261228/frontend/`。

| 步骤 | 命令 | 结果 | 日志 |
|---|---|---|---|
| 并发预检 | `Get-CimInstance Win32_Process`（无 vitest/build/vue-tsc） | 13:29 前后无 Vitest/build；仅 5173 dev 与 18080 后端常驻 | `precheck-processes.txt` |
| typecheck（首次，误操作） | 在仓库根目录执行 `node frontend/node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | **exit 1**：根目录无 tsconfig，输出 tsc 帮助；属调用目录错误，非项目失败 | `typecheck-attempt1-cwd-root.log` |
| typecheck（正确） | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit`（cwd=frontend） | **exit 0**，37.35s，13:29:52 完成 | `typecheck.log`、`typecheck.meta.txt` |
| Vitest 首轮 | `node node_modules/vitest/vitest.mjs run`（13:29:58 起） | **exit 1**：44 文件 / 253 项，**3 失败 / 250 通过**；2 项 NotificationPreferencesDialog（V22 在 13:29:54/13:30:30 正在改组件/测试，断言 4 vs 8）、1 项 router hook 30s 超时（高载，collect 1583s vs 冻结 214s） | `vitest.log` |
| Vitest 重试一次（13:32:28 起） | 同上；重试时源码已新增 `AppLayoutSidebarGroups.test.ts`（13:32:27） | **exit 1**：**45 文件 / 264 项，4 失败 / 260 通过，2 个 unhandled error**；失败全部为 V22 新 `AppLayoutSidebarGroups`（4 项断言），unhandled 为 `requestAnimationFrame is not defined`；首轮的 NotificationPreferencesDialog 与 router 超时均未复现 | `vitest-retry.log`、`vitest-retry.meta.txt` |
| 临时目录 build | `node node_modules/vite/bin/vite.js build --outDir C:\...\.runtime\final-check-20261228\frontend\build --emptyOutDir` | **exit 0**，45.97s（Vite 43.40s），2435 modules，126 个输出文件；`frontend/dist` 未变（仍为外部冻结会话 13:26:18 产物） | `build.log`、`build.meta.txt` |

对照与解读：

- 13:25:44 外部冻结会话日志（只读引用）为 **44 文件 / 253 项通过，19.16s**；其 build 为 2435 modules / 18.03s，typecheck exit 0。与本审计 13:00 UI 基线的 44/253 一致；说明 13:00 UI 收口本身通过既有测试与构建。
- 我首轮的 3 项失败不是 13:00 UI 修复引起：2 项发生在 V22 正在写入的 NotificationPreferencesDialog 组件/测试上（测试文件 13:30:30 被改写，重试时已通过）；router 为机器高载下 hook 超时（重试通过）。
- 重试的 4 项失败属于 V22 的 `AppLayoutSidebarGroups`（新测试 + 13:31:54 刚改的 AppLayout），是 V22 进行中状态，**不能**归因于 13:00 UI 修复，也不能代表 13:00 基线。
- 我的 build 在 13:33:36 结束；外部下一轮 build（PID 51920，`--outDir .tmp-build`）13:34:02 才启动，未与我重叠。13:26～13:33 期间 V22 仍在改 AppLayout，故我的 build 是“13:00 UI + V22 中间态”的产物（2435 modules 与冻结一致，但耗时 43.4s 受并行负载影响）。
- 本报告不把 44/253 或 45/264 写成最终冻结值：44/253 为 13:00 UI + 13:25 快照；45/264 为 V22 进行中快照。

## 5. 未提交 UI 修复风险

1. **无自动化覆盖**：13:00 的 5 个文件改动全是布局/样式/模板结构，没有新增单测；现有 253 项通过只能说明“未回归既有行为”，不能证明弹窗/长文本修复本身正确。验证依赖一次性的 Playwright 截图与未入库脚本。
2. **全局样式影响**：`main.css` 把 `--el-table-tr-bg-color` 从 transparent 改为 `--color-bg-surface`，影响所有 `el-table` 行；虽有 8 页 actions 截图，但未覆盖全站所有表格（如规则版本、审计、成绩等）。固定列/滚动列的视觉回归需在真实浏览器复核。
3. **模板窄屏规则边界**：`AdminGrowthTemplates.vue` 新增 `@media (max-width: 480px)`，而既有标签换行规则在 `max-width: 520px`；481～520px 区间是否仍有行内控件溢出未验证（证据只有 390/768）。
4. **文案改动**：`主观疲劳 RPE（0–10）` → `主观疲劳（0–10 分）` 是对用户可见文案的改动（更中文），未同步到任何术语文档/测试快照；若其他页面/报告仍用 RPE 表述，需确认一致性。
5. **长文本断行**：`overflow-wrap:anywhere` 会打断 URL/API Key/编码等连续标识；对 AdminExtModelConsole 是预期，但若其他区域复用 `.cell-main` 需确认不会破坏可读性。
6. **证据不可复现**：overlays/mock-training/mock-popovers 的采集与测量脚本均未留在仓库或 `.runtime`（已检索 `*.mjs/*.js/*.json`），无法一键重跑；`before/` 与 `after/` 的截图时间在 overlays 中交错（23:16～23:21 内既有 before 也有旧 after，13:02～13:04 为最终重拍），只能按 README 的“两阶段工作区版本变化”理解，不能当作严格同版本对照。
7. **JSON 未清理**：`overlays/stress.json` 旧值、`routes/metrics.json` 旧基线、外层 README 旧数字并存，若直接提交会误导后续审计；建议提交前更新或移入 `before/`、在 README 增加索引。
8. **mock-popovers 未收口**：31 条越界/裁切记录未修复、无 README、仅 before；如随核心证据提交会被误读为“已修复/已验收”。

## 6. 文档缺口

- `docs/progress.md`（mtime 2026-12-28 03:14:01，356,736 B）最新为 §105（03:07～03:13），无 13:00 UI overlay/mock-training 记录。
- `docs/test-record.md`（mtime 2026-12-28 03:14:01，142,509 B）最新为 §75（03:07～03:13），同样缺失。
- `docs/` 下除 `docs/evidence/ui-audit/fix-2026-12-27/overlays/**/README.md` 外，无任何 `mock-training`、`mock-popovers`、`overlays/README`、`fix-2026-12-27/overlays`、`ui-overlay-1227`、`ui-mock-training` 的引用。
- `fix-2026-12-27/README.md`（23:12:51）仍为旧轮 35/162、5×401+1×409、180 次；未注明 13:00 轮的新数字。
- 未登记文件：`overlays/routes/metrics.json`（旧基线）、`overlays/mock-training/check/`、`overlays/mock-popovers/` 整套、`overlays/stress.json` 未在 README 的“验证与证据”清单里说明角色。
- 缺原始采集/测量脚本（见 §5.6）。
- 建议（只记录，未改文档）：在 `progress.md` / `test-record.md` 增补 13:00 UI 收口 + overlay/mock-training 条目；更新外层 README 数字；为 mock-popovers 补 README/索引或明确暂不入库；清理 stale `stress.json` 与旧 README 数字；把采集脚本纳入 `.runtime` 或 evidence 目录。

## 7. 未验证项 / 边界

- 未做像素级截图目视复核（模型不支持图片输入）；未重跑 Playwright / 未操作 5173 浏览器、未跑 E2E、未跑后端、未调用真实模型/高德。
- 未复核 1440/1920 下的弹窗/抽屉（overlays 证据仅 390/768；mock-training 覆盖四档但仅 mock 场景）。
- 未验证真实数据下的训练计划/教师审批写操作（mock-training 仅拦截 `/api/`、只打开/关闭，不提交；不替代真实业务验收）。
- 未验证 `验收` 之外的行为：键盘导航、200% 缩放、触屏、真实 SSE/DND 渠道（V22）、mock-popovers 后续修复。
- 未验证“水平滚动 55px”“120 字符连续串”“教师审核意见长文本”“模板最终 367/367、720/720”“内部表格滚动最终保留”等仅 README 声明或未落盘的细节。
- 未运行最终冻结构建；当前 V22 工作区仍在变动，最终基线须在 V22 收口后重新跑 typecheck/Vitest/build 并更新本报告。

## 8. 附：本次审计生成/引用的关键文件

- 证据：`docs/evidence/ui-audit/fix-2026-12-27/overlays/{README.md,actions.json,dialogs.json,stress.json,supplement.json,before/,routes/,mock-training/,mock-popovers/}`
- 冻结快照（外部，只读）：`docs/evidence/final-freeze-20261228/logs/{typecheck,vitest,build}.log`、`docs/evidence/final-freeze-20261228/{freeze-audit.md,evidence-gap-matrix.md}`、`docs/evidence/baseline-current-20261228/preflight-*.txt`
- 本次日志：`.runtime/final-check-20261228/frontend/{typecheck.log,vitest.log,vitest-retry.log,build.log,*.meta.txt,audit/}`
