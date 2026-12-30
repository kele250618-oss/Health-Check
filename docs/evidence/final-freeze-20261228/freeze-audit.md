# 最终收口 D：脏工作区 / 提交分组 / 文档数字一致性审计

- 审计时间：2026-12-28 13:25（Asia/Shanghai；动态快照）
- 审计性质：只读；未执行 `git add/commit/push/reset/checkout/stash/clean`，未改业务代码、迁移、数据库或文档（仅新建本文件）。
- 审计范围：`HEAD=8e9c10e` 后的 13:01～13:11 UI 收口、`docs/evidence/ui-audit/fix-2026-12-27/overlays` 巡检证据、README/待开发 README/需求实现文档/需求分析交接文档、`frontend/pnpm-lock.yaml`、`docs/evidence/final-freeze-20261228` 进行中产物。
- 重要：本审计与 task-26（UI 验证）、task-27（后端回归）、task-28（证据矩阵）并行；`overlays`、`final-freeze` 数字仍在变化。**冻结前必须重新 `git status` 并等待 task-26/27/28 收口。**

## 0. 结论摘要

1. **任务描述中的“216 项 / 206 张 overlay”已过期。** 13:25 实际为 **496 项 dirty（165 M + 331 未跟踪）**；`overlays` **484 项 dirty / 实际 636 个文件（45.7 MB）**。其中 **核心 overlay 204 项 dirty（356 文件 / 26.8 MB）** 与“206”接近；另有 **mock-training 162 + mock-popovers 118 = 280 个文件 / 18.9 MB** 不在 206 口径内且未在 `overlays/README` 登记。
2. **`HEAD=8e9c10e`、Flyway V21、43 张业务表、前端 44 文件/253 项**与当前一致。
3. **后端“23/198”与“当前实跑 196”不一致**：`docs/evidence/final-freeze-20261228/backend-full.log`（13:25）为 **196 项**；`backend/target/surefire-reports` 共 23 个报告、数值合计 198，其中包含独立 `AnalyticsPerformanceBenchmark`（1）和已无源文件的旧 `ResolverProbeTest`（1）；**默认 `mvn test` 实为 21 个测试类/196 项**。README、需求分析交接、待开发 README、test-record §73、progress §103 的 23/198 需统一修正或加脚注。
4. **03:27 交接快照已过时**：`docs/需求分析交接文档.md` 写“生成前仅有未跟踪 `frontend/pnpm-lock.yaml`”，当前有 5 个 UI 源码、3 个文档、1 个新交接文档、484 个 overlay 等未提交；`docs/待开发与未完成功能/README.md` 仍保留“HEAD=fac5781 / 105 项 / EXAM-03 未提交”等历史句子，虽有 03:27 补记，仍易误读。
5. **建议不把 `frontend/pnpm-lock.yaml` 纳入本次提交**：项目实际使用 npm（`frontend/package-lock.json` 已跟踪；`package.json` 无 `packageManager`；README/脚本均 npm）。该文件是 72,856 B 的 pnpm 9 锁文件，来源未确认；保留本地/ignore，避免双锁。
6. **核心 overlay 建议随 UI 收口纳入证据提交**；**mock-training/mock-popovers 暂不混入核心提交**（补 README/索引后再单独处理，否则保留本地/ignore）。`overlays/README` 的 44/253 是当前值；外层 `fix-2026-12-27/README` 的 35/162 已过时。
7. **最终冻结证据的 `.log` 被 `*.log` 忽略**：`docs/evidence/final-freeze-20261228/*.log` 当前不会入库；必须 `git add -f` 或加 `!docs/evidence/final-freeze-20261228/*.log` 例外，并与 `freeze-audit.md` 等 Markdown 一起提交。

## 1. 当前事实基线（13:25 动态快照）

| 项 | 当前事实 | 说明 |
| --- | --- | --- |
| Git | `HEAD=8e9c10e`（origin/main）；工作区 496 项（165 M + 331 ??） | task-26/27/28 尚在写；`git status` 会继续变 |
| 前端测试 | 44 个测试文件；文档记录 44 文件/253 项 | 当前 `final-freeze/vitest.log` 仍为 3 B（进行中），不要引用未完成日志 |
| 后端测试 | 默认 **21 类/196 项**；surefire 目录 23 报告/198（含 perf 1 + 旧 `ResolverProbeTest` 1） | 最新 `final-freeze/backend-full.log` 为 196 项，BUILD SUCCESS；23/198 不是默认 `mvn test` 数 |
| 迁移/表 | V1～V21；`CREATE TABLE` 43 处；文档 V21/43 表一致 | 只查迁移脚本，未查运行库 |
| UI 源码 | 5 文件：`main.css` + 4 个 Vue；13:01～13:11 | 见 §2.1；当前 task-26 做定向验收 |
| UI overlay | 实际 636 文件/45.7 MB；dirty 484（157 M + 327 ??）；核心 356 文件/26.8 MB（dirty 204）；mock 280 文件/18.9 MB | 13:00～13:12 有 390 个文件更新；mock 为 13:12 后新增 |
| 文档 | 3 个 modified：README、待开发 README、需求实现文档（基本只加 03:27 交接链接）；1 个 untracked：需求分析交接文档 | 03:27 快照未反映当前 dirty |
| Lock | `frontend/pnpm-lock.yaml` 72,856 B untracked；`package-lock.json` 117,925 B tracked | 项目无 pnpm 配置/脚本；建议不纳入 |
| 最终冻结证据 | `docs/evidence/final-freeze-20261228/`：`backend-full.log` 196、`typecheck.log`、`vitest.log` 3 B、`build.log` 3 B；`freeze-audit.md` 为本文件 | 所有 `*.log` 被 `*.log` 忽略；task-26/27/28 的 md 尚待产出 |
| 阶段 D 证据 | `fullchain_auth_flow` 61/61、`fullchain_pages_flow` 61/61（约 03:13，V21 构建） | 早于 13:01～13:11 UI 改动；未在 UI 收口后重跑，不能直接当最终回归 |

## 2. 未提交变更分类

### 2.1 UI 源码收口（5 文件，应作为独立源码提交）

| 文件 | 13:xx | 变更内容（只读 diff） | 判断 |
| --- | --- | --- | --- |
| `frontend/src/styles/main.css` | 13:01 | `.el-table` 的 `--el-table-tr-bg-color` 由 transparent 改为 `var(--color-bg-surface)` | 固定操作列/行背景可读性；非业务逻辑 |
| `frontend/src/views/admin/AdminExtModelConsole.vue` | 13:01 | `.cell-main` 增加 `overflow-wrap:anywhere; white-space:normal` | 长文本换行；非业务逻辑 |
| `frontend/src/views/admin/AdminGrowthTemplates.vue` | 13:01 | 新增 `@media (max-width:480px)` 表单宽度约束；补文件末尾换行 | 窄屏弹窗；非业务逻辑 |
| `frontend/src/views/teacher/TeacherBatch.vue` | 13:10 | `.review-target div` 增加 `flex-wrap:wrap` | 长姓名/账号换行；非业务逻辑 |
| `frontend/src/views/student/StudentGrowthPlan.vue` | 13:11 | 训练反馈/调整表单 label 宽度、中文疲劳标签、长模板选项换行、390 表单纵向排列、`fit-input-width` | 弹窗/移动端；非业务逻辑 |

结论：均属 **13:01～13:11 UI 收口**，非破坏性、无路由/接口/状态机改动；但需等 task-26 的 typecheck/Vitest/build 与 1440/768/390 定向检查（含键盘/200%/无溢出）收口后，再作为一组提交。不要与 overlay 证据、文档、pnpm-lock 混在同一 commit。

### 2.2 UI overlay 证据（核心 204 项 dirty；mock 280 项另计）

| 集合 | 规模 | 状态 | 建议 |
| --- | --- | --- | --- |
| 核心 overlay（`overlays/routes`、`before`、`after`、`check`、root actions/extra 等） | 356 文件 / 26.8 MB；dirty 204（157 M + 47 ??） | 13:00～13:12 生成；`overlays/README.md` 记录 routes/final 180 + added 16、actions/supplement、44/253；**外层 `fix-2026-12-27/README` 仍写 35/162** | **建议提交**，作为 UI 收口证据；提交前把外层 README 的 35/162 更新为 44/253；与源码分组但可单独 commit |
| `overlays/mock-training` | 162 文件，含 README、before/after、check；说明 44/253 | 全部 untracked；13:12 后 | 新增的 Mock 训练/审批弹窗专项；**不在“206 核心”内**；建议补入 `overlays/README` 索引后再决定单独提交，或先保留本地/ignore |
| `overlays/mock-popovers` | 118 文件（`before` 114 + 其他） | 全部 untracked；**无 README** | 不进入核心提交；先补 README/索引，否则保留本地/ignore |
| `overlays` 合计 | 636 文件 / 45.7 MB；dirty 484（157 M + 327 ??） | 与 task 描述 206/216 差距大 | 以本审计实际数为准；不要为了凑“206”而选择性删除/重命名 |

### 2.3 文档（3 modified + 1 untracked）

- `README.md`：仅新增“最新需求分析交接入口（03:27，8e9c10e 后）”与文档索引补链（+3 行）；**未反映 13:01～13:11 UI 收口、overlay 与 196 项实跑**。
- `docs/待开发与未完成功能/README.md`：在 03:15 快照上追加 03:27 补记（+2 行）；正文仍有 `HEAD=fac5781 / 105 项未提交 / EXAM-03、FR-07、FR-08 尚未提交`（例如第 4、5、22 行），与 `8e9c10e` 冲突。
- `docs/需求实现文档.md`：追加 03:27 交接入口链接（+2 行）；顶部仍有 03:27 前历史快照，需与本轮状态区分。
- `docs/需求分析交接文档.md`：**untracked**，03:27 快照；写“生成前仅未跟踪 pnpm-lock”，当前为 496 项 dirty；23/198、03:13 D 61/61 等需更新/限定；应随文档组提交，但**提交前先更新顶部状态**。

### 2.4 Lock 与临时/保留项

- `frontend/pnpm-lock.yaml`：**不建议提交**。它未被 `.gitignore` 忽略，但不是项目构建锁；保留本地或加入 ignore；不要与 `package-lock.json` 并存产生双锁。
- `frontend/package-lock.json`：已跟踪，继续作为 npm 锁文件。
- 当前未见 `Previous materials/`、`__pycache__/`、`header_hints*`、`scan_*.py` 等旧临时项（已在早前清理/提交）；如后续出现按旧规则忽略。
- `.workbuddy/`、`.runtime/`、`outputs/`、`开题材料/` 等仍属本地保留，不提交；不要 `git clean -fdx`。
- `docs/evidence/final-freeze-20261228/*.log`：**被 `*.log` 忽略**；`backend-full.log` 已实跑 196，但不会随普通 `git add` 入库；需 `git add -f` 或 `.gitignore` 例外。`freeze-audit.md` 与 task-26/27/28 的 md 不受忽略。
- `overlays/mock-*` 若不入库，需明确 `gitignore` 或保留本地；不能在最终冻结时又作为“已提交证据”引用。

## 3. 过期/矛盾清单

| ID | 位置 | 文档/旧说法 | 当前事实 | 建议 |
| --- | --- | --- | --- | --- |
| C1 | task-29 描述；`overlays` 现状 | “216 项脏工作区 / 206 张 overlay” | 13:25 实际 **496 项 dirty**；overlay **484 dirty / 636 实际**；核心 204 + mock 280 | 以本审计实际数为准；更新 task/交接；不要把 206 写成总数 |
| C2 | README:20、197；需求分析交接:29、154；待开发 README:19；test-record:907、925；progress:2063、2092 | “后端 23 类/198 项”与“21 类/196 项”并存 | 最新 `final-freeze/backend-full.log` **196**；`surefire` 23 报告合计 198，含 perf 1 + 无源旧 probe 1；默认 21 类/196 | 统一写“默认 21 类/196；23 报告/198 含独立性能基准与旧 probe”；更新 23/198 的当前位置或加脚注 |
| C3 | 需求分析交接:5、27、53；待开发 README:4、5、8、22 | 03:27 仅 `pnpm-lock` 未跟踪；03:15 HEAD=fac5781/105 项；“EXAM-03 等尚未提交” | `HEAD=8e9c10e`；当前 496 项 dirty，含 5 源码/484 overlay/3 文档/1 新文档/lock | 更新交接顶部为“03:27 后 13:01～13:11 UI 收口 dirty”；把 03:15 段落明确标历史 |
| C4 | `docs/evidence/ui-audit/fix-2026-12-27/README.md` | 35 文件 162 项 | 当前 overlay README/测试为 **44 文件 253 项** | 更新外层 README，或标注“03:15 历史值”；与 `overlays/README` 一致 |
| C5 | `overlays/README.md`；mock 目录 | 只列 206 核心范围，未提 mock-training/mock-popovers；mock-popovers 无 README | mock 280 文件/18.9 MB 已存在；mock-training 有 44/253 README；mock-popovers 只有 before | 核心与 mock 明确分开；mock 补 README/索引后再提交，否则 ignore/本地 |
| C6 | `README`/`需求实现`/`需求分析交接` | 03:27 快照、03:13 阶段 D 61/61；未提 13:01 UI 改动 | UI 源码 5 文件在 13:01～13:11 修改；`fullchain_*` 61/61 早于这些改动 | 最终冻结前按 UI 收口后重跑阶段 D/受影响页面，或明确写“D 结果早于 UI 收口”；不要写成 UI 后回归 |
| C7 | `docs/需求分析交接` | 23/198 为“最近完整记录” | 当前实跑 196；23/198 是 report 汇总口径 | 更新为 21/196，并保留 23/198 的报告口径说明 |
| C8 | `.gitignore` / `docs/evidence/final-freeze` | 文档把 `backend-full.log` 当证据引用 | `*.log` 忽略；当前 `final-freeze/*.log` 未跟踪 | 加 `!docs/evidence/final-freeze-20261228/*.log` 或 `git add -f`；确保日志入库；`freeze-audit.md` 一起提交 |
| C9 | `frontend/pnpm-lock.yaml` | 交接称“不能确认来源前不要提交”；当前未忽略 | 项目使用 npm；无 `packageManager`；有 `package-lock.json` | 不纳入；保留本地或加入 `.gitignore`；冻结后确认归属再清理 |
| C10 | `docs/evidence/final-freeze` 证据 | task-26/27/28 尚在运行 | 当前仅 4 个 log（`vitest.log`/`build.log` 3 B，`typecheck.log` 68 B，`backend-full.log` 196 项完成）；`ui-polish-verify.md`/`backend-regression.md`/`evidence-gap-matrix.md` 尚未出现 | 等三任务收口后再冻结；不要引用未完成日志；本 `freeze-audit.md` 与后续 md 一起提交 |
| C11 | `README`/`待开发 README`/`需求实现` | 文档修改仅为 03:27 链接 | 未覆盖当前 13:01～13:11 UI 收口、overlay、196 实跑 | 文档组提交前补“最终冻结/13:xx UI 收口”说明，或明确 03:27 为历史快照 |
| C12 | `overlays` 计数 | 13:00～13:12 390 文件；当前 636 实际 | 13:12 后 mock 增加；overlay 仍在变 | 冻结前再次 `git status`；固定清单后再 add |

已核实正确、无需改的：`HEAD=8e9c10e`；V21/43 表；前端 44 文件/253 项；`AnalyticsPerformanceBenchmark` 为独立类；`fullchain_auth_flow`/`fullchain_pages_flow` 61/61 的时点为 03:13（需标明早于 UI 收口）。

## 4. 建议提交分组与顺序

> 原则：源码/证据/文档/lock 分组；不 `git add .`；不提交 mock/pnpm；不把未收口 task 的结果写进 commit message。

**组 1：UI 源码收口（首选，等待 task-26）**

- `frontend/src/styles/main.css`
- `frontend/src/views/admin/AdminExtModelConsole.vue`
- `frontend/src/views/admin/AdminGrowthTemplates.vue`
- `frontend/src/views/student/StudentGrowthPlan.vue`
- `frontend/src/views/teacher/TeacherBatch.vue`
- 建议 message：`fix(ui): 表格行背景/长文本换行/窄屏表单与训练反馈表单收口`
- 前置：task-26 的 typecheck、Vitest 44/253、build、1440/768/390 定向与键盘/200% 结果通过；**无业务逻辑/接口/迁移**。

**组 2：核心 UI overlay 证据（可紧接组 1）**

- `docs/evidence/ui-audit/fix-2026-12-27/overlays/**` 中**核心集合**（当前 dirty 204，约 356 文件/26.8 MB；含 README/actions/supplement/before/after/routes）
- 更新 `docs/evidence/ui-audit/fix-2026-12-27/README.md` 的 35/162 → 44/253（或注明历史）
- 建议 message：`test(ui): 补充弹窗/抽屉/固定操作列/长文本 overlay 与前后对照证据`
- **不包含** `mock-training`/`mock-popovers`；不包含 `docs/evidence/final-freeze` 日志。

**组 3：文档/交接（组 1/2/4 数字稳定后）**

- `README.md`、`docs/待开发与未完成功能/README.md`、`docs/需求实现文档.md`、`docs/需求分析交接文档.md`
- 更新：03:27 快照 → 当前 13:xx UI 收口/最终冻结状态；23/198 → 默认 21/196（保留报告口径脚注）；03:15 HEAD=fac5781/105 标历史；层叠 README 35/162 → 44/253；`pnpm-lock` 状态；链接 `final-freeze`。
- 建议 message：`docs: 最终冻结状态与 196 后端/253 前端口径同步`

**组 4：最终冻结证据（task-26/27/28 收口后）**

- `docs/evidence/final-freeze-20261228/freeze-audit.md`、`ui-polish-verify.md`、`backend-regression.md`、`evidence-gap-matrix.md`
- `backend-full.log`、`typecheck.log`、`vitest.log`、`build.log`（**force-add** 或 `.gitignore` 例外）
- 建议 message：`test: 归档最终冻结回归/UI 验证/证据缺口审计`
- 不把旧 `docs/evidence/full-chain` 日志重复搬入。

**组 5（不入库）**：`frontend/pnpm-lock.yaml`；`overlays/mock-training`/`mock-popovers`（除非补 README/索引后另立 mock 证据提交）；`*.miora`/本地文件。

**建议顺序**：等 task-26/27/28 完成 → 确认源码静默 → 组 1（源码）→ 组 2（核心证据）→ 组 4（最终证据，含日志 force-add）→ 组 3（文档按最终数字）→ 重新 `git status` 核对。若要求“一个最终冻结 commit”，可把组 1+2 合并、组 3+4 合并；但**不要**把 lock/mock 混入。

## 5. ignore / force-add 清单

- **建议加入 `.gitignore`（或保留本地）**：
  - `frontend/pnpm-lock.yaml`（当前无 ignore；项目未使用 pnpm）
  - `docs/evidence/ui-audit/fix-2026-12-27/overlays/mock-training/`
  - `docs/evidence/ui-audit/fix-2026-12-27/overlays/mock-popovers/`
  - 若后续出现 `Previous materials/`、`__pycache__/`、`header_hints*`、`scan_*.py` 等继续忽略。
- **必须 force-add / 例外**：
  - `docs/evidence/final-freeze-20261228/*.log`（当前被 `*.log` 忽略；`backend-full.log` 196 是最终后端证据）
  - 已有 `.gitignore` 中 `*.log` 对 `docs/evidence/final-freeze` 的影响；建议加 `!docs/evidence/final-freeze-20261228/*.log`，避免每次 force-add。
- **无需 force-add**：核心 overlay png 未被 ignore；直接 `git add` 核心集合即可；`freeze-audit.md` 未被 ignore。
- **不要** `git add -f` `frontend/pnpm-lock.yaml`、mock 目录、旧 `task*.log`、`outputs/`、`.runtime/`、`开题材料/`、`开题报告/`、`开题答辩PPT/`。

## 6. 提交前验证命令（建议在隔离环境串行）

```powershell
# 1) 工作区与分组
git status --short --branch
git diff --stat
git diff --check
git diff --name-only
git ls-files --others --exclude-standard
git check-ignore -v docs/evidence/final-freeze-20261228/backend-full.log frontend/pnpm-lock.yaml
git add -n README.md docs/需求分析交接文档.md          # 试运行，不实际提交
git diff --cached --name-only                        # 分组后才执行；核对不含 lock/mock
```

```powershell
# 2) 前端（task-26 已跑则核对日志；否则重跑；Node 直调，TEMP/TMP 用独立目录）
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
node node_modules/vitest/vitest.mjs run              # 期望 44 文件/253 项
node node_modules/vite/bin/vite.js build --outDir .tmp-build\final --emptyOutDir
```

```powershell
# 3) 后端（隔离 health_check_test；确认无并行 Maven/Surefire；不要与 E2E 并行）
cd backend
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test   # 期望默认 21 类/196 项
# 如需要性能：单独运行 AnalyticsPerformanceBenchmark，不计入默认 196；记录 p95/环境/时间
```

```powershell
# 4) 阶段 D / UI 收口后回归（如最终声明覆盖）
# 任务 26 定向：受影响的 /admin/ext/model-console、/admin/growth/templates、
# /student/growth/plan、/teacher/batches/1 等，1440/768/390 + 键盘/200%/无溢出；
# 再按现有 runbook 跑 fullchain_auth_flow / fullchain_pages_flow（61/61 为 03:13 旧快照）
# 禁止对开发库/真实数据做破坏性操作；不调用真实模型/高德作为通过条件。
```

**冻结前必须确认**：task-26/27/28 已完成；`final-freeze` 四类证据 md/log 齐备；`git diff` 中 5 个源码文件与 UI 证据一致；文档数字为 **21 类/196 项、44 文件/253 项、V21/43 表、HEAD 8e9c10e**；`overlays` 核心与 mock 已分开；`pnpm-lock` 未入库；`git status` 只剩明确忽略的本地文件。

## 7. 最终建议

- **先不要按“216/206”提交**：当前是 496/484，且 task-26/27/28 还在写；先等收口，再按本报告的 5 组处理。
- **必须以实跑为准**：`final-freeze/backend-full.log` 的 196 是当前默认后端基线；23/198 只能在注明“含 `AnalyticsPerformanceBenchmark` 与旧 `ResolverProbeTest` 报告”时使用，不能作为默认 `mvn test` 数。
- **不要为了凑 206 删 overlay**：核心 204 dirty + mock 280 是两类证据；用清单和 README 说明，不用删除来对齐旧数字。
- **保留本地**：`frontend/pnpm-lock.yaml`（未确认归属前不删不提交）、`overlays/mock-*`（待索引）、`.runtime`/本地备份；**force-add**：`final-freeze/*.log`；**不提交**：lock/mock/旧临时项。
- **本文件仅审计**；未执行任何 add/commit/push/reset/clean，未改源码/DB/服务。冻结由 lead/task-26/27/28 收口后执行。
