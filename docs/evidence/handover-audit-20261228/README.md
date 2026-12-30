# 交接文档与决策口径一致性审计（2026-12-28，当前提交/工作区）

> **审计任务**：task-9（docs-sync）  
> **审计时点**：2026-12-28 13:35 前后（Asia/Shanghai）  
> **稳定事实基线**：`HEAD = 8e9c10e`（`feat: EXAM-03 成绩确认公示申诉、FR-07/08、通知偏好/SSE 与全链路证据收口`）的已提交代码/迁移/文档。  
> **工作区**：`8e9c10e` 之上另有未提交内容，且 13:28 起有并行会话正在实现 **V22 通知偏好增强**（时间窗 DND/渠道偏好）；本报告不把 V22、13:01 UI 收口、overlay 证据、13:25 起的 final-freeze 日志当作当前提交基线，也不引用 13:28 之后的瞬时测试数字作结论。  
> **边界**：只读审计；除本文件外未修改任何共享文档、代码、迁移、测试或证据；未执行测试/构建/浏览器/真实模型；未执行 git 写操作（未 add/commit/reset/checkout/clean）。  
> **配套参考**：`docs/evidence/final-freeze-20261228/freeze-audit.md`、`evidence-gap-matrix.md`（另一会话的最终收口审计，13:27 起；其中 C2/C3/C6/C7 与本报告部分重叠）。本报告聚焦**交接文档、决策口径、测试数字故事线、RES/A17 状态与 03 候选清单**。

---

## 0. 结论摘要（给 lead）

1. **最大 P0 是“测试数字故事线”错误**：`HEAD 8e9c10e` 默认后端全量实为 **21 个测试类 / 196 项**（`.runtime/final-backend-test.log` 03:18:26，196，BUILD SUCCESS；13:25 `final-freeze/backend-full.log` 在 V22 前再次 196，21 个 fresh surefire 合计 196）。**“23 类 / 198 项”不是一次真实运行**：它是 `backend/target/surefire-reports` 目录中 21 份当前报告（196）+ 12-25 旧 `ResolverProbeTest`（1）+ 12-27 独立性能基准 `AnalyticsPerformanceBenchmark`（1）的**残留目录合计**。`README`、`需求分析交接`、`待开发 README`、`04`、`05`、`06`、`07`、`需求实现文档`、`test-record §73`、`progress §103` 把它写成“FR-08 最近完整记录”“与 21/196 不同批次”，均需修正。
2. **第二类 P0 是 Git/工作区状态未更新**：`01 §E`、`04 §3`、`06 §5`、`07 §1` 仍写 `HEAD=fac5781` / 105 项未提交 / V18～V21、EXAM-03、FR-07、FR-08“未提交”；`02`、`03`、`05`、`待开发 README`、`需求实现文档 FR-08 行`、`需求分析 §3.7` 仍有“未提交”当前状态。实际这些已提交在 `8e9c10e`；`fac5781`/105 仅应作为 03:15 历史快照出现。
3. **第三类 P0 是工作区基线失真**：`需求分析交接` 写“生成前仅未跟踪 `pnpm-lock.yaml`”；实际 13:01～13:11 有 5 个 UI 源码改动、13:00～13:12 大量 overlay 证据、13:27～13:33 A17 新证据、13:25～13:28 final-freeze 证据、13:28 起 V22 代码/迁移/测试/文档。**D1/D2 61/61 是 03:13（V21 构建、UI 收口与 V22 之前）的旧结果**，当前工作区未在 UI 收口/V22 后重跑 D1/D2。
4. **RES-02 材料“未入库”表述已过时**：`docs/evidence/res02-live/` 5 个文件已在 `af4d99a` 入库（20 份 `glm-5.3-flash` 真实 MODEL 输出、20/20 COMPLETED、0 失败/回退；甲/乙盲评表为空白模板，无人工评分）；`res01-res02-handoff.md` 已在 `155c1e4` 入库。**“人工双评 0 组、权威套未定、RES-02 未完成”仍成立**，但“未跟踪/未入库”必须改。
5. **A17 口径需按 `docs/evidence/a17/README.md` 细化**：该证据为 **PASS 136 / GAP 27 / MANUAL 18 / UNVERIFIED 5**（真实读屏、物理打印/原生 PDF、Firefox/Safari/真实手机、axe-core）；键盘全程、打印媒体、灰度/色觉、390/200%、ARIA/数据表等**可自动化部分已测但有 GAP**，不能笼统写“键盘全程/灰度/200% 未验证”，也不能写“A17 已通过”。当前 `a17-current-20261228/`、`a17-automation-20261228/` 仍在 13:27～13:33 生成，未入库、未验收。
6. **03 候选清单需要更新**：`03` 的“当前没有已批准的下一项代码任务”与“V22 已获用户再次授权、并行实现中”冲突；§7 推荐顺序缺少“收口当前工作区/最终冻结/验收补链”，且把“最短可演示下一步代码”指向 `SEC-01` 或 `EXAM-02`（两者均依赖确认），建议改为“先收口与补链；新代码待确认后再选 EXAM-02/SEC-01/外部通知渠道”。
7. 决策主表本身（D1～D4、AI-09、R08/R09 的建议默认与“待签、不是已批准”）**在 `02`、`决策确认单_2026-12-27`、`需求分析交接`、`01` 之间一致**；EXAM-03 口径 A 在 `02`、`api §16`、EXAM-03 提示词 §2.12、`test-record §70`、证据 README、`StudentHistory.vue` 之间一致。

---

## 1. 稳定事实基线（HEAD 8e9c10e）与工作区进行中（不是基线）

### 1.1 HEAD `8e9c10e` 可确认事实

| 项 | 事实 | 证据/说明 |
| --- | --- | --- |
| 迁移/表 | Flyway **V1～V21**；**43 张业务表** | 迁移脚本 21 个；V16 新增 `announcements`，V18 新增 `score_confirmations`/`score_appeals`，V21 新增 `notification_preferences`；39+1+2+1=43。`V22` 未跟踪，不属 HEAD。 |
| Controller | `backend/src/main/java/**/*Controller.java` 实际 **30 个文件**（含 `AnnouncementController`、`ScorePublicityController`、`ScoreAppealStaffController`） | `api.md:5` 仍写“2026-12-27 当前工作区 27 Controller、149 注解 / 150 路径”，已过时；唯一路径数本次未重算，需最终冻结前脚本重算；`需求实现文档.md:105/588` 的 26/146/147 属 `bcbde21` 历史基线。 |
| 后端默认全量 | **21 类 / 196 项**，0 失败/错误/跳过 | `.runtime/final-backend-test.log`（03:18:26，196，BUILD SUCCESS，21 个 `Running` 类）；13:25 `final-freeze/backend-full.log` 在 V22 前复跑同为 21 类/196、BUILD SUCCESS。`surefire-reports` 现 23 报告/198 = 21 当前（196）+ 12-25 `ResolverProbeTest`（1）+ 12-27 `AnalyticsPerformanceBenchmark`（1）；后两者为残留，不是默认测试。 |
| 前端 | **44 测试文件 / 253 项**，typecheck/build 通过 | `.runtime/fr08-frontend-vitest.out.log`、13:25 `final-freeze/logs/vitest.log`（44/253）、`typecheck.log`、`build.log`；`frontend/src` 测试文件实数 44。 |
| 阶段 D1/D2 | `fullchain_auth_flow` **61/61**、`fullchain_pages_flow` **61/61** | `current-build-d1/result.json` summary `{total:61,passed:61,failed:0,skipped:0}`（03:07～03:08）；D2 03:11～03:13、`results=61`；见 `current-build-d-results.md`。**时点为 03:13、03:03:40 fat jar、V21 构建；早于 13:01～13:11 UI 收口与 13:28 V22**。 |
| EXAM-03 | 学生确认/公示/申诉；`ScoreAppealIntegrationTest` **13/13**；浏览器全生命周期 **29 项通过、1 个口径缺口→用户 02:57 裁决 A** | `test-record §70`、`progress §99`、`docs/evidence/exam03-verify/README.md`；口径 A 见 §5.3。 |
| FR-08 | `TeacherWorkloadIntegrationTest` **7/7**；前端 44/253；无头浏览器 19 项（workload/batches/exemptions 为路由 mock）；无迁移/依赖 | `test-record §73`、`progress §103`、`api §17`、`TeacherWorkloadService` `@Transactional(readOnly=true)`。 |
| 通知偏好/DND/SSE（V21） | 12 类站内通知；6 可选 + 6 强制；`GET/PUT /notifications/preferences`、`GET /notifications/stream`；SSE 只推未读数 + 60s 轮询降级；无 WebSocket、无外部渠道 | `api §15.1`（10 条通知 API）、`NotificationController`、`NotificationPreferenceService`、`V21`、`test-record §74`。**这是 V21 行为；工作区 V22 正在扩展，见 §1.2。** |
| RES-01 | 35 例（C01～C32 + S01～S03）；**人工签核 0 例** | `06` L8～L12、`test-record §44`、`rule-audit-30.xlsx`；`res01-res02-handoff.md` 已入库（`155c1e4`）。 |
| RES-02 | `res02-live/` **已入库**（`af4d99a`，5 文件）；20 份 `glm-5.3-flash` 真实 MODEL 输出（20 COMPLETED、0 失败/回退）；甲/乙盲评表**空白**；人工双评 **0/20 组**；权威套未定；基线套 20 份为模板报告 | `git log -- docs/evidence/res02-live` = `af4d99a`；`git ls-files`=5；`attempts.jsonl`=20 行；workbook 评价页 numeric=0；`test-record §48`（L433～L441）、`coordinator.json`（20 modelReports/40 blindMap）。 |
| A17 | `docs/evidence/a17/README.md`（已入库）：PASS 136 / GAP 27 / MANUAL 18 / UNVERIFIED 5；**A17 未闭环** | `a17/README.md` L6、L16～L29、L178～L182；**不能写“A17 全部通过”**；新 `a17-current-20261228/`、`a17-automation-20261228/` 未入库。 |
| `browser_flow` | 25/25（2026-12-27 02:04）为传统主链路历史实测，未新增 V14/GB 新入口断言 | H-02 旧品牌截图/日志；`test-record §46`；不能写成已覆盖 EXAM-03/FR-07/FR-08/通知/SSE。 |
| 其他 | 真实模型/高德当前未全链复验；性能基准最新为独立运行（02:21 469.009 ms，含并行负载；398.5 为 00:53 日志；329.9 历史）；最终冻结未完成 | `progress §105`、`freeze-audit.md`、`evidence-gap-matrix.md`。 |

### 1.2 工作区进行中（不是 `8e9c10e` 基线，不得计入当前提交事实）

- **13:01～13:11 UI 收口（5 文件）**：`frontend/src/styles/main.css`、`views/admin/AdminExtModelConsole.vue`、`views/admin/AdminGrowthTemplates.vue`、`views/student/StudentGrowthPlan.vue`、`views/teacher/TeacherBatch.vue`（+ 证据 `docs/evidence/ui-audit/fix-2026-12-27/overlays/` 核心 204 项 dirty / 356 文件；`mock-training` 162 + `mock-popovers` 118 未登记，合计 280 文件；外层 `fix-2026-12-27/README` 仍写 35/162，与 `overlays/README` 44/253 不一致）。
- **03:27 交接文档**：`docs/需求分析交接文档.md` 未跟踪；`README.md`、`docs/需求实现文档.md`、`docs/待开发与未完成功能/README.md` 为新增交接链接的 modified（03:28）。它们写“仅 pnpm-lock 未跟踪/03:15 快照”，**早于** 13:01 UI 收口与 13:28 V22。
- **13:24 当前基线预检**：`docs/evidence/baseline-current-20261228/preflight-git-status.txt`（221 行，HEAD 8e9c10e，13:24:34）、`preflight-processes-ports-db.txt`（3307/5173/18080 有监听；test_conns=3；flyway_latest=21）；尚无 README/最终结论。
- **13:25～13:28 final-freeze 证据（未跟踪；`*.log` 被忽略）**：`docs/evidence/final-freeze-20261228/backend-full.log`（13:25:31，196，BUILD SUCCESS，V22 前）、`logs/vitest.log`（44/253）、`logs/typecheck.log`、`logs/build.log`、`freeze-audit.md`（13:27）、`evidence-gap-matrix.md`（13:27）。`freeze-audit.md` 以 13:25 动态快照记 496 dirty（165 M + 331 ??；overlays 636 文件/45.7 MB）。**这是进行中审计，不是最终冻结结论。**
- **13:27～13:33 A17 当前复测**：`docs/evidence/a17-current-20261228/`（30+ 文件，含 scripts/print/grayscale/responsive/aria/exports）、`a17-automation-20261228/`（env/db counts）；未跟踪、无 README/结果结论，不得当已验收。
- **13:28～13:31 V22 通知偏好增强（用户再次授权，并行实现中）**：未跟踪 `V22__notification_preferences_dnd_and_channels.sql`（`dnd_start_time`/`dnd_end_time`/`channel_in_app`/`channel_email`/`channel_sms`/`channel_wechat`）；修改 `NotificationPreference*`、`NotificationPreferencesRequest/View`、`NotificationImportExportIntegrationTest`，新增 `NotificationDndWindowTest`、`api/notification.ts`、`NotificationPreferencesDialog.vue`、`AppLayout.vue` 等；新增未跟踪 `docs/通知渠道适配与实时推送边界_2026-12-28.md`（13:31，明确写 V22“实现中/尚未验收”）；`决策确认单_2026-12-28_通知渠道与实时推送.md` 13:30 增加“后续授权：时间窗口 DND 与按渠道偏好（实现中）”。**V22 不是当前提交基线，未验收；不得在交接文档/论文写成已完成。**
- **未跟踪/保留**：`frontend/pnpm-lock.yaml`（项目为 npm，`package-lock.json` 已跟踪；freeze-audit 建议不纳入）；`docs/evidence/exam03-v21-20261228/`（13:31 起）；`docs/evidence/baseline-current-20261228/`、`final-freeze-20261228/`、`a17-current-20261228/`、`a17-automation-20261228/` 等。
- 当前工作区 13:31 `git status --short` 为 235 行（176 M + 59 ??；untracked 目录折叠），与 `freeze-audit` 13:25 的 496 dirty（含 331 未跟踪文件、overlay 逐文件计数）口径不同；**不要用一个固定 dirty 数当基线**，以实际 `git status` / 最终冻结清单为准。

---

## 2. P0 清单（口径冲突 / 直接误导接手者）

> 修复原则：P0 不是“顺手改数字”，而是**当前事实被写成相反状态**。修正时应保留历史快照并标注时点；不要删除历史记录。

### P0-1　后端测试数字：23/198 被当成默认全量；实际 21/196

- **现状（错误/误导）**：多处写“FR-08 最近完整全量 23 类/198 项（含既有性能基准）”“21/196 是通知偏好批次/并行覆盖”“23/198 与 21/196 是不同批次”；并由此把 `test-record §73`、`progress §103` 的日志指向 `.runtime/fr08-backend-full.log`（该文件实为 Spring Boot 应用日志，不含 Maven/Surefire 汇总）。
- **位置**：
  - `docs/需求分析交接文档.md:29`（“23 个测试类 / 198 项（FR-08 实跑）…并行通知批次另有 21/196”）、`:154`（“23/198 是最近完整记录…覆盖为 21/196”）；
  - `docs/待开发与未完成功能/04_已完成基线与当前验证.md:27`（23/198 + “surefire 最后可见 21/196，属于并行运行覆盖”）；
  - `docs/待开发与未完成功能/07_环境与并发注意.md:63`（23/198 与 21/196 分属不同批次）；
  - `docs/待开发与未完成功能/README.md:19-20`；
  - `docs/待开发与未完成功能/05_源码文档证据索引.md:56`（把 21/196、23/198 并列为不同时点/批次）；
  - `docs/待开发与未完成功能/06_非代码待办与论文证据.md:44`（“198/253”）、`:67`；
  - `README.md:20`（FR-08 条目 23/198）、`:197`（“23 个测试类、198 项…含既有性能基准”）；
  - `docs/需求实现文档.md:42`（FR-08 顶部条目 23/198）、`:136`（FR-08 状态行 23/198）；
  - `docs/test-record.md:907`（§73 后端全量 23/198“含已有 AnalyticsPerformanceBenchmark”，日志 `.runtime/fr08-backend-full.log`）；
  - `docs/progress.md:2056`（§103 同）。
- **当前正确事实（HEAD 8e9c10e）**：
  - 默认 `mvn test` = **21 类 / 196 项**：`.runtime/final-backend-test.log` 03:18:26（21 个 `Running` 类、196、0 失败/错误/跳过、BUILD SUCCESS）；13:25 `final-freeze/backend-full.log` 在 V22 前复跑同值（196、BUILD SUCCESS，21 类）。
  - `surefire-reports` 23 报告/198 项 = **21 份当前（196）+ 2 份历史残留**：`TEST-com.healthcheck.service.ResolverProbeTest.xml`（12-25 17:09，1 项，无源旧探针）、`TEST-com.healthcheck.perf.AnalyticsPerformanceBenchmark.xml`（12-27 02:22，1 项，独立性能基准）；不是一次 23 类运行。
  - 性能基准为独立类，单独运行、结果另记，不进入默认套件计数；`ResolverProbeTest` 不应计入任何当前基线。
- **建议修正文本**：
  - 统一写：“**HEAD 8e9c10e 默认后端全量：21 个测试类 / 196 项（`.runtime/final-backend-test.log` 03:18；13:25 在 V22 前复跑同值，见 `final-freeze/backend-full.log`）；`surefire-reports` 的 23 报告/198 项含独立性能基准 `AnalyticsPerformanceBenchmark`（1，12-27 H-03 重跑残留）与无源旧 `ResolverProbeTest`（1，12-25），不代表默认测试数。性能基准单独运行并另记（02:21 469.009 ms 含并行负载；00:53 398.5 ms；329.9 ms 历史）。**”
  - `test-record §73`/`progress §103`：保留原 03:04～03:06 记录，但加“**更正（2026-12-28 13:35 审计）**：默认全量为 21/196；23/198 系 surefire 残留 XML 合计；03:18 `final-backend-test.log` 为 196”；或直接改为 21/196 并注明原 23/198 口径来源。
  - `需求分析交接` L154 改为：“后端默认全量 21/196；`surefire` 23 报告/198 项含独立 perf（1）与旧 probe（1）；最终冻结前重跑完整套件并只看一次运行的 Maven 汇总。”
  - `04` L27、`07` L63、`05` L56、`06` L44/L67 同步。
- **需用户裁决**：无需；这是可验证事实（但需 lead 授权统一改写共享文档）。

### P0-2　“未提交 / fac5781 / 105 项 / EXAM-03/FR-07/FR-08 未提交”仍被写成当前状态

- **现状**：`8e9c10e` 已提交 V18～V21、EXAM-03、FR-07、FR-08、通知偏好/SSE、全链路证据；但以下仍把旧状态当当前：
  - `docs/待开发与未完成功能/01_待开发与未完成功能总表.md:63`（“已落地的未提交功能”）、`:70`（RES live 未入库）、`:75-79`（§E：`HEAD=fac5781`、105 项、V18～V21/EXAM-03/FR-07/FR-08 均未提交、未提交迁移 V18～V21）；
  - `docs/待开发与未完成功能/04_已完成基线与当前验证.md:5`、`:16-19`（EXAM-03/FR-07/FR-08/V19/V20“未提交”）、`:35-38`（HEAD=fac5781、105 项、未提交迁移 V18～V21、未执行提交/推送）；
  - `docs/待开发与未完成功能/06_非代码待办与论文证据.md:49-50`（`HEAD=fac5781` + 105 项未提交）、`:77`（“未提交、未最终冻结”）；
  - `docs/待开发与未完成功能/07_环境与并发注意.md:8-10`（HEAD=fac5781、105 项、未提交迁移 V18～V21）；
  - `docs/待开发与未完成功能/02_待确认决策.md:45`（FR-07、FR-08 已实现（未提交））；
  - `docs/待开发与未完成功能/03_下一步任务提示词.md:114`（FR-08 已完成（只读工作量，未提交））；
  - `docs/待开发与未完成功能/05_源码文档证据索引.md:40`（“当前大量改动未提交”未区分已提交/新增）；
  - `docs/待开发与未完成功能/README.md:22`（EXAM-03…V18～V20 尚未提交；与同文件 L8 补记冲突）；
  - `docs/需求实现文档.md:136`（FR-08 行“未提交”）；`:42`/`:13`/`:36-42` 为 03:27 前快照（L5 有总注，但仍宜逐条加“已随 8e9c10e 提交”）；
  - `docs/需求分析.md:148`（FR-08“未提交”）；
  - `README.md:18`、`:20`、`:201`（EXAM-03/FR-08“未提交/未推送”；L7 有总注）；
  - `docs/AI交接_未完成子任务清单_2026-12-27.md:15`（“当前工作区增量…未提交”）等旧交接条目（05 已标注其为旧索引）。
- **当前正确事实**：`HEAD=8e9c10e` 已包含 V18～V21、EXAM-03、FR-07、FR-08、通知偏好/DND/SSE、全链路证据；`fac5781` + 105 项未提交仅是 **03:15 快照**时点（`需求分析交接:21`、`待开发 README:8` 已正确说明）。当前工作区未提交的是 **13:01～13:11 UI 收口（5 文件）、overlay 证据、03:27 交接文档、13:28 起 V22、final-freeze/A17 新证据、pnpm-lock**，不是 V18～V21。
- **建议修正**：
  - `01 §E` 改为：“**当前 HEAD=8e9c10e**（已提交 V18～V21、EXAM-03、FR-07、FR-08、通知偏好/SSE、全链路证据）；03:15 快照时的 `HEAD=fac5781`/105 项未提交已过时，保留为历史。当前工作区另有 UI 收口（5 文件）、overlay 证据、交接文档、13:28 起 V22（实现中）与 final-freeze 新证据未提交；V18～V21 迁移已提交。”
  - `04 §3`、`06 §5`、`07 §1` 同；`04` L16-19 去掉“未提交”或加“（已随 8e9c10e 提交）”；`02` L45 改“已实现（已随 8e9c10e 提交）”；`03` L114 改“已完成（已随 8e9c10e 提交）”；`05` L40 改“当前工作区有未提交 UI 收口/overlay/V22/final-freeze；HEAD 8e9c10e 已提交前述功能”；`待开发 README` L22 改“EXAM-03、FR-07、FR-08、V21 偏好/SSE、V18～V20 已随 8e9c10e 提交（03:15 快照时未提交）”；`需求实现文档` L136 去“未提交”、L42/L13/L36-42 加“（已随 8e9c10e 提交；03:27 前快照）”；`需求分析` L148 去“未提交”；`README` L18/20/201 加“（已随 8e9c10e 提交；原快照时点）”。
  - `需求分析交接` L153 改：“`01/02/03/06` 的**待办、决策、证据索引**仍有效；其中 Git/未提交/测试数字等时点已由本文件/最新记录更新；不要把 01 §E、04 §3、06 §5、07 §1 的旧状态当现状。”
- **需用户裁决**：无需；但需 lead 授权文档组统一改写（本审计不改共享文档）。

### P0-3　当前工作区/D1-D2/测试时点：交接文档写“仅 pnpm-lock”，实际 UI 收口 + overlay + V22 + final-freeze 进行中

- **现状**：
  - `docs/需求分析交接文档.md:5`：“生成本文件前，`git status` 仅有未跟踪的 `frontend/pnpm-lock.yaml`”；`:27` Git 行同；`:53` “当前 `frontend/pnpm-lock.yaml` 未跟踪”（单句仍真，但整体“仅 pnpm-lock”已失真）。
  - `docs/需求分析交接文档.md:31`：“阶段 D … 61/61（V21 当前构建，03:13 前后）”；`04:29` “V21 重建构建/18080 当前版本”；`05:44` “全链路 D1/D2 当前构建”；`06:38` “在 V21 当前构建上各 61/61”。**61/61 数值本身正确**（见 §1.1），但时点是 03:13、V21 构建，早于 13:01～13:11 UI 收口与 13:28 V22；UI 收口后未重跑 D1/D2，不能称“当前工作区/当前构建”。
  - `需求分析交接:18`、`:143-144`；`05:16-17`：最新记录指向 `progress §103～§105`、`test-record §73～§75`；但 `progress`/`test-record` 最新仍停在 03:14，未记录 13:01 UI 收口、13:24 preflight、13:25 final-freeze、13:28 V22；`docs/evidence/final-freeze-20261228/`、`baseline-current-20261228/`、`overlays/`、`a17-current-20261228/` 等新证据未进索引。
  - `需求分析交接:21` 正确说明 03:15 快照过时，但 `01`/`04`/`06`/`07` 正文仍保留旧当前态（见 P0-2），仅 `README` 有 03:27 补记。
- **当前正确事实（13:31～13:35 快照）**：
  - HEAD `8e9c10e`；工作区有 5 个 UI 收口文件（13:01～13:11）、大量 overlay 证据（13:00～13:12，另 mock 280 文件）、03:27 交接文档（3 modified + 1 untracked）、13:24 `baseline-current-20261228` preflight、13:25～13:28 `final-freeze-20261228`（backend 196 / vitest 44-253 / build；`freeze-audit`/`evidence-gap-matrix`）、13:27～13:33 A17 current 证据、13:28～13:31 V22（`V22__notification_preferences_dnd_and_channels.sql`、后端/前端/测试/新边界文档/决策单更新）、`pnpm-lock` 未跟踪。
  - 13:25 backend-full（196）是 **UI 收口后、V22 前** 的一次完整运行，仍不是最终冻结；V22 后会改变测试类/用例数（新增 `NotificationDndWindowTest`、修改 `NotificationImportExportIntegrationTest` 等），不得用 196/253 代表含 V22 的工作区。
- **建议修正**：
  - `需求分析交接` 顶部加“**13:35 状态补记**：本文件 03:27 快照后，13:01～13:11 有 5 个 UI 收口源码、13:00～13:12 overlay 证据、13:24 preflight、13:25～13:28 final-freeze 证据、13:27～13:33 A17 复测、13:28 起 V22 通知偏好增强（实现中）；`HEAD=8e9c10e` 不变。以上未提交内容不属于 `8e9c10e` 基线；不得作为最终冻结/验收结论。”
  - `需求分析交接:31`、`04:29`、`05:44`、`06:38` 改为“**03:13 的 V21 构建（03:03:40 fat jar）** D1/D2 61/61；**早于 13:01 UI 收口与 13:28 V22**，UI/V22 后未重跑；最终冻结前需复跑或明确边界”。
  - 顶部“最新执行与验证”改为“`progress §99～§105`、`test-record §70～§75` 为 03:14 前记录；13:xx UI 收口/V22/final-freeze 尚未写入 `progress`/`test-record`；临时看 `docs/evidence/final-freeze-20261228/`、`baseline-current-20261228/`、`overlays/README.md`、`a17-current-20261228/`（均未跟踪/进行中）”。
- **需用户裁决**：仅“是否将 13:xx UI 收口/V22 纳入本次最终冻结并重跑全链”属 lead/用户发布范围决定；其余为事实修正。

### P0-4　RES-02“res02-live 未跟踪/未入库”与仓库实际冲突

- **现状（错误）**：
  - `docs/需求实现文档.md:227`：“`docs/evidence/res02-live/` 已产出 20 份…（**未跟踪/未入库**、无人工评分、权威套未定）”；
  - `docs/待开发与未完成功能/01_待开发与未完成功能总表.md:26`（“但未入库/无人工评分”）、`:70`（“未入库/未评分”）；
  - `02:37`（“20 份真实 MODEL 输出在本地但未入库、未评分”）；
  - `06:16-20`（“未跟踪/未入库；无人工评分；未确定权威套；人工双评 0 组”）；
  - `05:48`（“本地真实输出，未跟踪/无人工评分”）；
  - `docs/report-comparison-plan.md:3`、`:69`（“`res02-live/` 20 份未入库/权威套未定”）；
  - `docs/demo-script.md:96`（“`res02-live/` 20 份未入库/权威套未定”）；
  - `docs/AI交接_未完成子任务清单_2026-12-27.md:77`、`:182`（“未入库/无人工评分”，旧交接）。
- **当前正确事实**：
  - `docs/evidence/res02-live/` 5 个文件（`attempts.jsonl`、`coordinator.json`、`coordinator.xlsx`、`RES-02_独立盲评_甲.xlsx`、`RES-02_独立盲评_乙.xlsx`）已在 commit **`af4d99a`**（`docs: 归档 RES-01/02 人工证据与盲评材料`）入库；`res01-res02-handoff.md` 已在 `155c1e4` 入库。
  - `attempts.jsonl` 20 行、模型全为 `glm-5.3-flash`、状态 20 COMPLETED；`coordinator.json`：`attempts=20`、`failures=0`、`modelReports=20`、`blindMap=40`；`test-record §48`（L437～L441）记录 20 次真实请求、20 份模型报告、V01～V40、双评 0/20 组。
  - 甲/乙盲评工作簿评价页（sheet4）仅表头与公式（L 列公式），**无数字评分/签字/日期**；`RES-01` 工作簿 35 例、人工 0 例不变。
- **建议修正**：
  - 统一改为：“**`res02-live/`（20 份 `glm-5.3-flash` 真实 MODEL 输出 + V01～V40 盲号 + 协调人表）已于 `af4d99a` 入库；甲/乙盲评表为空白模板，无人工评分；人工双评 0/20 组、权威套未定、RES-02 未完成；不得把本地真实输出直接写成权威结果。**”
  - 逐处：需求实现 L227、01 L26/L70、02 L37、06 L16-20、05 L48、report-comparison-plan L3/L69、demo-script L96、AI交接 L77/L182、部分旧 progress/test-record 历史段（加“当时未入库；现已入库”脚注即可）。
- **需用户裁决**：**是**——`res02-live` 是否作为权威评估套、评估对象/评阅人/模型版本/费用与隐私授权（见 §6 决策 3）。

### P0-5　A17 状态口径与 `docs/evidence/a17/README.md` 冲突（过粗/双向误导）

- **现状**：
  - `docs/待开发与未完成功能/06:27-36` 把“物理打印/PDF、真实屏幕阅读器、灰度/功能开关、键盘全程、200%、跨浏览器、性能、真实高德/模型”整体列为“尚未闭环”；
  - `需求分析交接:88`：“A17 物理打印/真实读屏/灰度/键盘/200%/跨浏览器”；
  - `01:44`：“真实屏幕阅读器、物理打印/PDF、灰度、键盘全程、200%、跨浏览器与 390px 手动验收”；
  - `README:237`、`需求实现文档:217`：A17 仅写“物理打印/PDF、真实读屏、灰度、键盘全程、200%、跨浏览器未验证”；
  - `06:38`、`04:29` 等把阶段 D 61/61 作为 A17/页面覆盖证据之一（需区分：阶段 D 不替代 A17）。
- **当前正确事实（`docs/evidence/a17/README.md`，12-27 取证；已入库）**：
  - **PASS 136 / GAP 27 / MANUAL 18 / UNVERIFIED 5**（`a17/README.md:16-19`）；无 FAIL/ERROR。
  - **键盘全程**（登录、侧栏、筛选、页签、数据表展开/收起、导出 PNG、打印、返回、刷新、抽屉、移动菜单）可自动化部分通过（57 PASS、0 FAIL；`§4.1`）；**打印媒体**（教师/管理员 `.no-print` 隐藏、图表/数据表、A4）通过（学生端操作按钮未标 `.no-print`/无打印按钮为 GAP）；**灰度/色觉**（5 INFO + 3 MANUAL；chart-3/4 低对比附注）；**390/200%** 除学生首页观察项外无横向溢出；**ARIA/数据表语义**已检查；**真实读屏未验证**；**物理打印/原生另存为 PDF 未验证**（PDF 为 `page.pdf()`，版面需人工）；**Firefox/Safari/真实手机/axe-core 未验证**；**ECharts AriaComponent/decal、reduced-motion 动画未实现**为 GAP（`§5-A`）；**18 项 MANUAL** 需人工目视（AI 未读取图片）；**R02 第 6 条**未实现（GAP）。
  - **结论仍是“A17 未闭环/不能写全部通过”**；但应写“核心键盘/打印媒体/ARIA/390/200% 已自动化验证，仍有 27 GAP、18 MANUAL、5 UNVERIFIED（真实读屏/物理打印/跨浏览器/真实手机/axe-core），学生端打印与 ECharts ARIA/decal 未收口”。`a17/README.md:220` 已有建议合并口径。
  - `a17-current-20261228/`、`a17-automation-20261228/` 为 13:27～13:33 新复测（未跟踪、无 README/结论）；不得计入 HEAD 基线；A17 仍按“未完全闭环”写。
- **建议修正**：在 `06`、`01`、`需求分析交接`、`README`、`需求实现文档`、`04` 将 A17 统一为：
  > “A17：核心键盘/打印媒体/ARIA/390/200% 已由 12-27 自动化证据覆盖（PASS 136 / GAP 27 / MANUAL 18 / UNVERIFIED 5；`docs/evidence/a17/README.md`）；真实屏幕阅读器、物理打印/原生 PDF、Firefox/Safari/真实手机、axe-core 未验证；R02-6 ECharts ARIA/decal/reduced-motion、学生端打印等 GAP 未收口；18 项需人工目视；**A17 未闭环，不能写全部通过**。13:xx 当前复测证据在 `a17-current-20261228/`（未入库、待验收）。”
- **需用户裁决**：**是**——A17 验收范围（D10）：物理打印/真实读屏/跨浏览器是否硬验收；27 GAP 哪些必须修/哪些接受并记录；是否把 `scripts/a17_accessibility.mjs` 收编进 `tests/e2e/` 并作为最终冻结回归（`a17/README.md:222`）。

### P0-6　03 候选任务/“无已批准任务”与当前不一致；候选优先级需重排

- **现状**：
  - `03:3-4`：“当前没有已批准的下一项代码任务；不要因为用户只说‘执行’就自行选择需要决策的功能”；`03:13` 等通用约束正确。
  - 但 **V22 已获用户再次授权并在 13:28 起并行实现**（`决策确认单_2026-12-28:92-101`、`通知渠道适配与实时推送边界_2026-12-28.md:8/23-24`）；同时工作区有 UI 收口/overlay/final-freeze 未提交。`03` 未提 V22、UI 收口、最终冻结或外部通知渠道候选。
  - `03:102-109`（§7）：
    - “答辩前稳收：先做 06 中 RES-01/RES-02/A17；不新增决策敏感代码”——方向正确；
    - “教学演示：先签字 D1～D4/D7/D9/D11/D12；再按需 EXAM-02、SEC-01”；
    - “想要最短可演示的下一步代码：推荐先与用户确认 SEC-01 或 EXAM-02”——在 D12=教学演示、EXAM-02 校方流程/SEC-01 生产定位未确认时，把两者作为默认推荐不稳健；且遗漏无需新决策的“收口/补链/验收/最终冻结”。
  - `03:114`：FR-08 “已完成（只读工作量，未提交）”；`03:113` EXAM-03 已完成（V18）正确；`03:115` “不要把提示词标题当当前状态”正确。
- **建议修正/重排**（详见 §9）：
  - 顶部改为：“**当前无已批准的新代码任务；工作区有用户已授权的 V22 通知偏好增强（时间窗 DND/渠道偏好，并行实现中、未验收），以及 13:01～13:11 UI 收口、overlay 证据、final-freeze 审计等未提交工作。接手先确认是否继续收口；不要重复/覆盖 V22、UI 或证据。**”
  - §7 表新增首行“**当前工作区收口（不新增功能）**：UI 5 文件/overlay/文档/交接/最终冻结 + 验证复跑”；“答辩前稳收”保留并加入“文档数字修正 + A17/RES + 最终冻结复跑”；“想要新代码”改为“先确认是否做 EXAM-02/SEC-01/外部通知渠道；未确认前只做不依赖决策的补链/验收收口；答辩前不建议 EXAM-06/AI-01/EXAM-01/AI-04～06”。
  - §2（EXAM-02）、§3（EXAM-01）、§4（SEC-01）、§5（AI-04/05/06）、§6（FR-06 R04～R06）保持“前置确认/不自动启动”；补充“V22 不在本候选清单（进行中，勿重复）”“外部通知渠道（需先签通知渠道决策单/凭据）”。
- **需用户裁决**：**是**——是否继续把 EXAM-02/SEC-01 作为下一个代码候选，还是先做完当前收口/验收；V22 验收范围（见 §6）。

---

## 3. P1 清单（过时数字/状态；不改变主结论但需修正）

| ID | 位置 | 旧/不一致 | 当前正确事实 | 建议修正 |
| --- | --- | --- | --- | --- |
| P1-1 | `docs/api.md:5`；`docs/需求实现文档.md:105/588` | api 顶部：“2026-12-27 当前工作区为 27 Controller、149 映射注解 / 150 唯一路径”；需求实现（§1 历史冻结 bcbde21）26 Controller/146 注解/147 路径 | HEAD `8e9c10e` 实际 `*Controller.java` **30 个文件**（新增 Announcement/ScorePublicity/ScoreAppealStaff 等）；唯一路径数未重算；V16/V18/V19/V20/V21 均有接口增量 | api 顶部改写“截至 8e9c10e 实际 30 Controller；路径总数待最终冻结脚本重算（27/150 为 12-27 中间值）”；`需求实现文档` §1.1 加“bcbde21 历史基线；当前 HEAD 为 30 Controller，路径待重算” |
| P1-2 | `docs/api.md:979`；`docs/决策确认单_2026-12-28_通知渠道与实时推送.md:32/51-52`；`docs/待开发与未完成功能/02:38` | api §16.5：“通知类型（V18 起共 11 类）”；决策单正文：7 类、无 SSE（00:46 时点，未在段内标历史）；02：“时间型 DND/渠道/WebSocket 扩展……不是当前验收项” | 当前（V21）**12 类**（7+V18 四类+V20 `GROWTH_REVIEW_SUBMITTED`；V18 时确为 11 类）；`api §15.1` 已列 12 类；SSE/偏好已实现（V21）；**V22 时间窗 DND/渠道偏好在工作区实现中，未验收** | api §16.5 改“V18 时 11 类；V20 起 12 类（+GROWTH_REVIEW_SUBMITTED）”；决策单 §1/§2 标“00:46 历史分析”；02 §二 DND 行改“时间窗 DND/按渠道偏好 = V22 实现中（用户已授权，未验收）；WebSocket 仍后续；外部渠道未接入” |
| P1-3 | `docs/test-record.md:3`；`docs/api.md:6-7`；`docs/需求实现文档.md:13/36-42/239`；`README.md:18/20/201`；`docs/AI交接...:15/42` | test-record/api 顶部仍是 **H-03/H-04c、bcbde21、前端 32/138、品牌/旧 H-02** 的旧冻结横幅；`需求实现文档:239` “4 个提交；H-04c”；AI交接写“当前工作区增量（EXAM-03 未提交）”；`progress`/`test-record` 无 13:xx UI/final-freeze/V22 记录 | 当前 HEAD `8e9c10e`；H-03 与 H-04c 已是历史阶段（`H-04c` 见于 `b44e624` 等提交）；当前工作区另有 UI 收口/V22/final-freeze | test-record/api 顶部改为“当前 HEAD 8e9c10e；最新段落 §70～§75 / §15～§17；H-03/H-04c 为 12-27 历史阶段”；`需求实现文档:239` 改“已初始化 Git 仓库；当前 HEAD 8e9c10e（V18～V21/EXAM-03/FR-07/FR-08 等已提交）；工作区另有 UI/V22 未提交”；AI交接顶部加“旧交接（02:46）→ 以需求分析交接/最新记录为准”横幅；后续补 §106/§76 记录 13:xx |
| P1-4 | `README:14/16`、`04:30`、`需求分析交接:153` 等 | 旧 61/61 记录（00:46/00:57 V16/V17）与 03:13 记录混排；容易误读 | 00:46/00:57 为 V16/V17 历史；**03:13 为 V21 构建 61/61**；UI 收口/V22 后未重跑 | 保留两时点并标 V16/V17 vs V21；03:13 加“UI 收口与 V22 前；最终冻结前需重跑” |
| P1-5 | `需求实现文档.md:13`、`README:18`、`progress §99`、`test-record §70` | EXAM-03 全量出现 20/185（02:35 `exam03-backend-full.log`）与 20/187（02:49 `exam03-backend-full-final2.log`，§71/`需求实现文档:38`） | 两次均为真实运行：02:35=185，02:49=187（含 V18/V19/V20 并行）；**EXAM-03 最终全量 20/187** | 在 §70/§99/README L18 加“02:49 最终全量 20/187；185 为 02:35 中间态”；统一“当前”表述到 187 |
| P1-6 | `需求分析交接:31`、`04:29`、`05:44`、`06:38`、`test-record §75`、`progress §105` | 阶段 D 61/61 被称“当前构建/当前 V21 构建” | 61/61 数值正确（D1 result.json 61/61；D2 61 项），时点 03:07～03:13、03:03:40 fat jar；**早于 13:01 UI 收口与 13:28 V22**；当前工作区未重跑 | 全部加“03:13、V21 构建、UI 收口/V22 前”；最终冻结前重跑 D1/D2 或写明边界；EXAM-03 写链不在 D1/D2 的边界保留 |
| P1-7 | `05:40/48/53-56`；`06:44/53/67`；`07:63`；`04:27`；`README:197`；`需求实现文档:42/136`；`test-record:907`；`progress:2056` | 旧测试数字/旧索引：“当前大量改动未提交”；`05` 把 21/196 与 23/198 当不同批次；`06:44` “198/253”；旧文档阅读顺序“最末尾 02:35/03:05…” | 见 P0-1/P0-2；`需求分析交接`/`待开发`/`progress §105` 为最新入口；final-freeze/A17/overlay 新证据未入旧索引 | 按 P0-1/P0-2 统一；`05` 索引补 `需求分析交接`、`final-freeze-20261228/`、`overlays/README`、`a17-current-20261228/`；`06:44` 改“当前默认 21/196、前端 44/253” |
| P1-8 | `docs/通知渠道适配与实时推送边界_2026-12-28.md`（未跟踪）；`决策确认单_2026-12-28`（13:30 修改）；`02`、`03`、`05`、`06`、`需求分析交接` | 新 V22 边界文档/决策单更新尚未被交接索引收录；02/03/05/06 仍仅写 V21 最小实现（“不实现时间型 DND/按渠道偏好”） | 新文档明确：V21 站内/偏好/SSE 已实现；**V22 时间窗 DND + 渠道偏好字段（IN_APP/EMAIL/SMS/WECHAT）实现中、未验收**；外部渠道不发送；WebSocket 未实现；`V22` 未跟踪 | 在 `需求分析交接`/`05` 索引新增该文档；`02`/`03`/`06` 加“V22 进行中、不属 8e9c10e、待验收”；`V21` 相关文档/§104 边界加“V21 时点；V22 进行中”；不得写 V22 已完成 |
| P1-9 | `docs/evidence/final-freeze-20261228/*.log`；`.runtime/final-backend-test.log`；文档引用 | 最终冻结日志被 `*.log` 忽略；文档仍引用 `.runtime/*.log`；`final-freeze`/`baseline-current` 未跟踪 | 13:25 `backend-full.log` 196；13:25 vitest 44/253；build 成功；`freeze-audit`/`evidence-gap-matrix` 已产出；日志未入库 | 最终冻结时 `git add -f` 或加 `!docs/evidence/final-freeze-20261228/*.log`；文档引用可追溯的入库路径；`.runtime` 日志仅作辅助 |
| P1-10 | `docs/需求分析交接:31`、`04:29`、`06:38`、`05:44`、`03` 候选 | 阶段 D 与“D1/D2 决策”同名 | “阶段 D1/D2（fullchain_auth_flow/pages_flow）”与“决策 D1/D2（EXAM-06/AI-01）”是两套编号 | 文中统一写“阶段 D1/D2（E2E）”，避免与决策 D1/D2 混读 |

---

## 4. P2 清单（表述优化 / 历史标注 / 索引）

1. `决策确认单_2026-12-28_通知渠道与实时推送.md`：§1/§2 的“7 类通知/没有 SSE 依赖”是 00:46 历史分析，需在节内加“（00:46 时点；V21 已实现 12 类 + SSE；V22 时间窗/渠道偏好实现中）”；`相关记录` 只列 `progress §85～§88`/`test-record §61～§64`，建议补 `§103～§105`/`§73～§75` 与 V22 新文档；顶部“当前状态”目前只写“已实施最小版本”，建议加“V22 进行中、未验收”。
2. `05:55` “旧 需求实现文档 顶部 00:40/00:57/02:35/03:05 条目…以最末尾和本文件夹快照为准”：列表已不完整且“最末尾”含糊；改为“以 `需求分析交接` + 最新顶部（8e9c10e）+ `progress §103～§105`/`test-record §73～§75` + 13:xx 证据为最新”。
3. `需求实现文档:40` 写 FR-07 `FeatureSearch.test.ts` **16 项**；`:135` 写 **17 项**；`test-record §73` 17 项、§68 16 项；实际文件 12 `it` + 2 `it.each`（FR-07 交付时 16；FR-08 新增 1 条别名测试后 17）。建议顶部/行注“FR-07 交付时 16；FR-08 加别名后 17”。
4. `README:197`、`需求实现文档:136` 的“含既有性能基准”表述：不要写成 FR-08 全量包含性能基准；改为“默认 21/196；性能基准为独立类，单独运行另记”。
5. `AI交接_未完成子任务清单_2026-12-27.md`：属旧交接（02:46）；05/需求分析交接已将其列为历史索引，但文件内 `:15` 仍写“当前工作区增量（EXAM-03 未提交）”、`:42` “4 个提交”、`:77/:182` “res02-live 未入库”；建议顶部加“**旧交接，已过时；以 `需求分析交接` 为准**”并修正关键句，或明确不再作为当前入口。
6. `FR-08_..._提示词.md:182` “兼容并行未提交改动（V18/V19/V20…）”是编写时提示词语境；03 已说明提示词标题不代表状态；可加“历史提示词（03:15 前）；8e9c10e 已提交”。
7. `docs/需求分析交接:21` 说“文件夹其余待办/决策/证据判断仍可继续使用”；建议补“但其中 Git/未提交/测试数字/A17/RES-02 入库状态需以本文件与最新证据为准”。
8. `docs/需求分析交接:137` 已写“与本文件冲突时以本文件 Git/提交状态为准”，建议在 `01/04/06/07` 顶部各加一行同样提示（或直接修正，见 P0-2/P0-3）。
9. `docs/需求分析交接:100-104` 下一步建议：补“先收口当前工作区/V22/最终冻结；UI/V22 后重跑 D1/D2；RES-01/02/A17 人工证据”；`03` 同步（见 §9）。
10. `docs/需求实现文档:235` “通知 API 10 条 / 公告 API 7 条”与 `api §15.1/§15.4`、`NotificationController` 实际一致（10 条：列表/未读数/偏好读/偏好写/stream/已读/未读/全部已读/删除/恢复；公告 7 条）；可作为正确示例保留。
11. `AGENTS.md` 未索引 `需求分析交接`/`待开发与未完成功能/`；建议在项目入口加一句“最新交接入口见 `需求分析交接`；未完成/决策见 `待开发与未完成功能/`”（可选）。
12. `docs/需求分析交接:88`、`06:27-36` 的“性能基准/真实模型/高德”未验证表述正确；保留并指向 `evidence-gap-matrix.md` 的验收矩阵。
13. `progress §104` L2085/L2097、`test-record §74` L934 的“不实现时间型 DND/按渠道偏好”是 **V21 时点边界**；在 V22 完成后需更新为“V21 边界；V22 已实现/待验收”，当前先加“V21 时点；V22 进行中”。
14. `docs/需求分析交接:156` “EXAM-03 未并入全部 D1/D2 写操作全链路”正确（`current-build-d-results.md:29`、`test-record §75:948` 同）；保留；如答辩要求“所有新写操作全链 E2E”，另列补链任务，不要重写功能。
15. `docs/evidence/exam03-verify/README.md:4` “代码基线 fac5781 + 未提交”是 12-27 取证时点；可加“现已在 8e9c10e 提交，结论仍按 29 项/口径 A”。

---

## 5. 关键项专项核对（问答式）

### 5.1 旧数字/旧提交是否只在历史上下文？

| 旧词 | 只出现在明确历史上下文？ | 说明 |
| --- | --- | --- |
| `fac5781` | **否（部分）** | `需求分析交接:21/153` 与 `README:4`（03:15 快照）+ `待开发 README:8`（补记）属历史/说明；但 `01:77`、`04:35`、`06:49`、`07:8` 仍作为“当前/§E/§3/§5/§1”状态出现。 |
| `105 项未提交` | **否（部分）** | 同上；`需求分析交接:21/153` 正确标历史；`待开发 README:4` 历史+`:8` 补记，但 `:22` 仍写“尚未提交”；`01/04/06/07` 未标历史；`需求分析交接:5/27` 用“仅 pnpm-lock”替代，亦失真（P0-3）。 |
| `EXAM-03/FR-07/FR-08 未提交` | **否（多处）** | `01:63`、`02:45`、`03:114`、`04:16-19`、`05:40`、`06:49`、`07:8`、`待开发 README:22`、`需求实现文档:136/42/13`、`需求分析:148`、`README:18/20/201` 仍写“未提交”；`需求分析交接:153` 仅作“不要当现状”的提醒；`test-record`/`progress` 各节标题的“未提交”属时间戳历史记录（可保留，但要补“现已提交”脚注）。 |
| `23/198` | **否** | 被当作当前/FR-08 完整记录；实际 21/196；`23/198` 可保留但只能作“surefire 目录残留合计（含 perf 1 + 旧 probe 1）”的历史/口径说明。 |
| `44/253` | 是（正确） | 当前前端 44 文件/253 项；13:25 复跑同为 44/253（V22 前）；V22 后预计变化。 |
| `D1/D2 61/61` | 数值正确，时点需限定 | 03:07～03:13、V21 构建、UI 收口/V22 前；不是 13:xx 当前工作区结果。 |
| `21/196` | 正确（默认全量） | 但多处把它误标为“通知偏好批次/并行覆盖”；应写“默认全量 21/196；23/198 为目录残留合计”。 |
| `329.9/398.5/469.009` | 基本正确 | 329.9 历史；398.5 为 bcbde21 冻结时点 00:53 日志；469.009 为 post-freeze 02:21（含并行负载）；不在本审计范围展开。 |
| `EXAM-03 口径 A` | 是（一致） | 见 §5.3。 |
| `V18～V21` | 描述正确，状态标签错 | 迁移与表数、类型数正确；但“未提交”错（已随 8e9c10e）；V22 未跟踪、实现中。 |
| `SSE/通知偏好` | V21 描述正确；V22 未同步 | 见 §5.4。 |
| `res02-live 未入库` | **否** | 见 P0-4。 |
| `A17 未闭环` | 结论正确，子项过粗 | 见 P0-5。 |

### 5.2 测试数字对照（稳定基线）

| 口径 | 数值 | 来源 | 判定 |
| --- | --- | --- | --- |
| 默认后端全量（HEAD 8e9c10e） | **21 类 / 196 项** | `.runtime/final-backend-test.log` 03:18:26；`final-freeze/backend-full.log` 13:25:31（V22 前）；surefire 21 份 fresh 合计 196 | ✅ 当前基线 |
| surefire 目录合计 | 23 报告 / 198 项 | 21 当前 + `ResolverProbeTest`（12-25，1）+ `AnalyticsPerformanceBenchmark`（12-27，1） | ⚠️ 目录残留合计，**不是一次运行**；不可作默认基线 |
| 前端全量 | 44 文件 / 253 项 | `fr08-frontend-vitest.out.log`；13:25 `final-freeze/logs/vitest.log`（V22 前） | ✅ |
| EXAM-03 定向 | 13/13；浏览器 29 项、1 口径缺口→A | `test-record §70`、`exam03-verify/README.md` | ✅ |
| 通知偏好 V21 定向 | `NotificationImportExportIntegrationTest` 15/15 | `test-record §74`、`progress §104` | ✅（V22 会改动此测试，需重跑） |
| FR-08 定向 | 7/7；浏览器 19 项（接口 mock） | `test-record §73` | ✅ |
| D1/D2 | 61/61、61/61（03:13） | `current-build-d1/result.json`、D2 results 61、`current-build-d-results.md` | ✅ 数值；⚠️ 时点为 UI 收口/V22 前 |
| 历史 | 18/166、19/170、20/185、20/187、20/196(front) 等 | 各时点 | 历史；不要混用 |

### 5.3 EXAM-03 口径 A（已核对一致，无需改口径）

- 用户 2026-12-28 02:57 裁决 A：`GET /api/v1/me/score-publicity` **只读当前已发布版本**；更正发布后旧成绩归档，原申诉 `CORRECTED` 在教师/管理员列表、通知、审计保留；学生通过 `SCORE_APPEAL_CORRECTED` 通知与“全部记录”新成绩查看；不改接口/DB/状态机。
- 一致位置：`02:42-44`、`api.md §16.2/§16.4`（L957、L974）、`EXAM-03_..._提示词.md §2.12`（L315～L318）、`test-record §70` L862、`progress §99` L1972、`docs/evidence/exam03-verify/README.md §3`、`StudentHistory.vue:795`（已移除 `CORRECTED` 分支，文案改为“新成绩会出现在‘全部记录’…”）。
- 唯一相关风险不是口径：EXAM-03 写操作未纳入 D1/D2 全链（`current-build-d-results.md:29`、`需求分析交接:156` 已如实说明）；如需“所有新写操作全链 E2E”，另补链，不重写功能。
- 状态表述：EXAM-03 已随 `8e9c10e` 提交；`02:45` 的“未提交”只属于 FR-07/FR-08（且也已过时）；`03:113` 正确。

### 5.4 V18～V21、SSE/通知偏好（HEAD vs 工作区 V22）

- **V18**：`score_confirmations`、`score_appeals` 两表 + 通知 4 类 `SCORE_APPEAL_*`（V18 时总 11 类）；`ScorePublicityController`/`ScoreAppealStaffController`；api §16、EXAM-03 提示词、`test-record §70` 一致。
- **V19**：`notifications.archived_by_user`；用户归档/恢复；`test-record §71`、`progress §100` 一致。
- **V20**：`GROWTH_REVIEW_SUBMITTED`（第 12 类）；周报待复核通知；`test-record §71`、`progress §100` 一致。
- **V21**：`notification_preferences`；6 可选 + 6 强制、`dndEnabled` 总开关；`GET/PUT /notifications/preferences`、`GET /notifications/stream`（SSE 只推未读数、30 分钟超时、60s 轮询降级、无 WebSocket）；`api §15.1`（10 条通知 API）、`决策单_2026-12-28` 实施结果、`test-record §74`、`progress §104` 一致；**HEAD 8e9c10e 中这些已提交**。
- **V22（工作区，13:28 起，未提交/未验收）**：`V22__notification_preferences_dnd_and_channels.sql` 增加 `dnd_start_time/dnd_end_time/channel_in_app/channel_email/channel_sms/channel_wechat`；`NotificationPreferenceService` 已出现时间窗/`channel_in_app` 逻辑；新增 `NotificationDndWindowTest`；前端偏好对话框/`api/notification.ts` 修改；新文档 `通知渠道适配与实时推送边界_2026-12-28.md` 与决策单 §“后续授权”明确“实现中、尚未验收”；外部渠道仍不发送；WebSocket 仍不做。**文档当前仍描述 V21；V22 完成后必须统一 01/02/04/05/06/需求实现/决策单/进度/测试记录与边界文档；在此之前不能写 V22 已完成或把 V22 的测试数字当基线。**
- 需要修正的旧数字：`api §16.5` “V18 起共 11 类” → 应补 V20 的 12 类；`决策单` 历史段的“7 类/无 SSE”需标 00:46；`02:38` 的“时间型/渠道不是当前验收项”已不准确（V22 实现中）；`progress §104`/`test-record §74` 的“不实现时间型 DND/按渠道偏好”需标“V21 时点”。

### 5.5 RES-01 / RES-02（不把未完成写成完成）

- **RES-01**：35 例（C01～C32 + S01～S03）；人工签核 0、双人签署 0；`06:8-12`、`test-record §44`、`res01-res02-handoff.md` 一致。
- **RES-02**：基线套 20 份模板；`res02-live/` 20 份真实 MODEL 已入库（af4d99a）；甲/乙盲评表空白；人工双评 0/20；权威套未定；`RES-02` **未完成**。要改的是“未入库/未跟踪”的旧表述（P0-4），不是结果状态。
- `01:26` 的“权威套未定/人工双评 0 组”正确；`02:42-44`/`02:37` 的“未入库”错；`06:16-20` 四项中仅“未跟踪/未入库”错，其余正确。

---

## 6. 最需要用户/导师确认的 5 个决策（按优先级）

1. **论文/答辩口径包（D1～D4、AI-09）**：D1 EXAM-06（建议 A：保留管理员录入→教师审核，不建独立教案）；D2 AI-01（建议 B：ext 扩展报告/综评为发布后辅助参考，不建 V2.1 复核队列）；D3 AI-07（建议 B：不做跨版本复算）；D4 EXAM-01（建议 B：本轮不做封存/纠错审批，列后续）；AI-09（建议 B：按实际 5 字段写论文）。**未签前不要改代码或论文承诺。**
2. **FR-06 R08/R09 + RES-01 核算基准**：`<5` 小样本阈值/审计规程是否保留；GB_2014 是否正式采用、等级名称/来源/精度；这决定 RES-01（35 例）按 GB_2014 还是 DEMO、以及论文统计口径。
3. **RES-02 权威套与人工双评安排**：`res02-live` 20 份真实 MODEL（`glm-5.3-flash`，已入库）是否作为权威评估套；评估对象（建议仅基础报告 `reports`）、评阅人、盲评/保管/分歧处理；真实模型调用/费用/密钥/隐私授权；AI 不得代评。
4. **A17 验收范围（D10）**：物理打印/原生 PDF、真实屏幕阅读器、Firefox/Safari/真实手机是否硬验收；27 项 GAP 哪些必须修/哪些接受并记录；是否将 A17 脚本收编进 `tests/e2e/` 并在最终冻结重跑（`a17/README.md:222`）。
5. **D11/D12 + 外部通知渠道/V22 范围**：最终开题/答辩材料版本（20:30 版为准？）；演示/生产定位（D12）及是否启动 SEC-01；V22 时间窗 DND/渠道偏好字段的验收口径（外部开关是否显示为“仅存偏好/未接入”；不补发/容错等语义）；外部短信/微信/邮件保持不接入（或先邮件需凭据/同意/费用）。

> 其他：`EXAM-02`（校方流程/材料/隐私/次数）、`AUD-06/D7`（免测代审/审计保留期）、`D9`（管理员教学视角）、`RES-03～06` 等，可在主表附注签字；`EXAM-02` 未确认前不写代码。

---

## 7. 可立即执行且无需新决策的任务包（与 03 候选对齐）

> 以下均可由 lead 指派、在不新增产品决策的前提下执行；涉及提交/共享文档改写仍需 lead 授权。A17 人工项、RES 人工项只能由真实人员完成，AI 只准备/核对。

1. **T0 交接与文档数字修正（最高优先，纯文档）**：按本报告 P0-1～P0-6、P1-1～P1-10 修正 `需求分析交接`、`待开发与未完成功能/README`、`01/02/03/04/05/06/07`、`需求实现文档`、`需求分析`、`README`、`api`、`test-record` 顶部/§73/§70、`progress` §103/§99 脚注、`AI交接` 横幅与 RES-02 表述；历史快照统一加“当时/已随 8e9c10e 提交”；补 `res02-live` 已入库说明。**不涉及代码/新决策。**
2. **T1 当前工作区收口与最终冻结（流程/证据，不新增功能）**：等 V22 与 UI 收口/overlay/A17 当前复测稳定后，按 `freeze-audit.md` 分组：UI 5 文件、核心 overlay、mock overlay、文档+交接+边界文档、V22、final-freeze 证据；`pnpm-lock` 不纳入；`freeze-audit`/`evidence-gap-matrix` 等写“最终冻结证据（未验收项单列）”；日志 `git add -f` 或加例外；更新 `progress`/`test-record` 新章节与 `需求分析交接` 顶部；最终 commit 由 lead 决定。
3. **T2 验收补链/复跑（无需新决策，需环境与串行）**：UI 收口/V22 完成后：后端全量、前端 typecheck/Vitest/build（用一次真实运行的 Maven 汇总，不数 surefire 残留）；阶段 D1/D2 重跑（或明确“03:13 旧构建，不覆盖 UI/V22”）；`full_chain_audit` V17 v2 19/19 在 V21/V22 后重跑或明确不纳入；按答辩要求补 EXAM-03 写操作进 D1/D2 全链、FR-08 live E2E（19 项 mock 保留为补充）；`browser_flow` 当前版本复跑/旧品牌说明；性能基准独立运行另记；A17 自动化在最终代码上复跑并合并结论（人工/UNVERIFIED 保留）。
4. **T3 证据索引与归档**：`overlays/README` 补 mock-training/mock-popovers 索引/说明（或明确不入库/ignore）；外层 `fix-2026-12-27/README` 35/162 → 44/253；A17 current/automation 收口后出 README/results，合并到 `a17` 或新目录并写清未验证项；`final-freeze-20261228/`、`baseline-current-20261228/` 纳入 README 索引；`需求分析交接`/`05` 索引新文档（含 `通知渠道适配与实时推送边界_2026-12-28.md`）；RES-02 live/盲评表状态更新。
5. **T4 人工/研究证据（不可 AI 代填）**：RES-01 35 例发放/回收/双人签署；RES-02 甲/乙盲评（V01～V40，20 组）与回收统计；真实模型质量/高德/性能环境授权后复验；A17 物理打印/真实读屏/MANUAL 目视；最终答辩材料/PPT/讲稿与 W5 图 3-1 重绘/时点图注。**AI 仅可准备/核对/统计，不代填/代签。**
6. **T5 V22 收尾（已在并行进行，不是新候选）**：等 V22 代码/迁移/测试/文档完成，验收 DND 时间窗（全天/跨午夜/单边拒绝/不补发）与渠道偏好字段（仅偏好、不发送）；更新 `决策确认单_2026-12-28`/`通知渠道适配与实时推送边界`/`api`/`progress`/`test-record`/`需求实现文档`/`02`/`05`；在验收前不得列入“已完成”。

---

## 8. 明确不启动（决策/合规敏感项，除非用户书面授权）

- **决策门控**：EXAM-06 方案 B/C（独立教案/教师草稿）；AI-01 方案 A/C（复核队列/轻量门控与迁移）；AI-07 方案 A（历史复算/影子表）；EXAM-01 方案 A/C（最终日期/封存/纠错审批）；AI-04/05/06（SCREENING/PSYCHOLOGY 授权、HIGH 冻结、自由文本最小化/TTL、隐私政策/个人权利）；EXAM-02（缓测/材料附件/补测报名/次数，先校方流程与隐私确认）。
- **外部渠道**：短信/微信/邮件实际发送、供应商依赖、联系方式字段落库；在无凭据/同意/模板/费用/隐私确认前只保留方案；V22 的渠道偏好字段仅保存偏好，不得宣称已发送/已接入。
- **生产化/外部调用**：SEC-01 生产账号安全（先确认 D12 演示/试点/生产定位）；AI-03 真实双渠道/熔断/成本验证（需真实密钥、费用、隐私授权）；真实高德/真实模型全链；真实学生数据/真实健康数据。
- **范围外**：教师排名/绩效结论、学生个人明细导出/公开榜、FR-08 工作量导出、EXAM-03 附件/公开榜/导出、毕业综合成绩/登记卡、SSO/学籍同步、WebSocket/双向实时（当前无需求）、FR-06 R04～R06（先 R08/R09）、RAG/Function Calling、商业运营类功能。
- **过程红线**：不把 V22/UI 收口/13:25 瞬时测试数字当最终基线；不把 `a17-current` 进行中结果写成通过；不把 `res02-live` 已入库/空白盲评表写成已双评/权威；不重置/清理未提交工作区；不越权提交（由 lead 决定提交分组）。

---

## 9. 对 `03_下一步任务提示词.md` 候选优先级的建议

**建议重排（从高到低）**：

1. **P0 立即（不新增功能）**：当前工作区收口 + 文档一致性修正（本审计 P0/P1）+ 最终冻结/验证复跑（T0/T1/T2）。理由：当前 HEAD 之外的 UI 收口、overlay、V22、交接文档、final-freeze 均未收口；文档多处与 `8e9c10e`/当前工作区矛盾；此时启动新功能会扩大冻结难度。
2. **P0 证据（不新增功能）**：RES-01/35 例人工核算、RES-02 双评/权威套、A17 物理打印/真实读屏/跨浏览器/GAP 处理、性能/真实模型授权复验、最终论文/答辩与 W5 图 3-1。
3. **P1（需用户确认后）**：若必须新代码，优先选**不涉及新口径且可独立验收**的：EXAM-03 写操作补链（如答辩要求全链 E2E）、FR-08 live E2E、V22 收尾验收（已授权进行中）、测试/性能/证据补链；然后是 **外部通知渠道**（需先签通知渠道决策单/凭据；V22 渠道偏好字段不等于外部发送）或 **EXAM-02/SEC-01**（需校方流程/生产定位确认）。
4. **P2（后续）**：EXAM-05 官方模板/Excel/Word（需官方模板）；FR-06 R04～R06（需 R08/R09）；AI-02/AI-03/AI-08/AI-10；OPS-01/02；SSO/学籍同步；毕业综合等。
5. **不建议/不自动启动**：EXAM-06 B/C、AI-01 A/C、AI-07 A、EXAM-01 A/C、AI-04/05/06；WebSocket；真实外部渠道发送；生产化安全未确认项。

**对 `03` 具体建议**：
- `03:3-4` 改为“当前无已批准的新代码任务；工作区有用户已授权的 V22（时间窗 DND/渠道偏好）并行实现中（未验收）及 13:01～13:11 UI 收口/overlay/final-freeze 未提交；接手先确认是否继续收口，勿重复/覆盖”。
- §7 表：新增首行“当前工作区收口（不新增功能）→ 本报告 T0～T2”；“答辩前稳收”保留并加“文档数字修正/最终冻结复跑”；“教学演示/生产化”保留但改为“先签 D1～D4/D7/D9/D11/D12，再按用户确认选 EXAM-02/SEC-01/外部通知渠道”；删除或降级“最短代码优先 SEC-01 或 EXAM-02”的默认推荐，改为“无新决策的补链/验收优先；EXAM-02/SEC-01/外部渠道需用户确认后再选”。
- §2～§6 条件提示词保留（均为未批准/前置确认），并加“V22 进行中，不在本清单；勿重复实现”。
- §8：`03:114` 改“FR-08 已完成（只读工作量，已随 8e9c10e 提交）”；保留 EXAM-03 提示词“已完成（V18）”；补“V22 提示词/边界文档（进行中）”。
- §0 通用提示词第 4 条“不要重复实现”补充“V22（进行中）/UI 收口/overlay/最终冻结证据”；第 3 条加“不要覆盖 13:xx 未提交 UI/overlay/V22 改动”。

---

## 10. 审计边界、未覆盖项与后续

- **未运行**：未执行任何测试、构建、浏览器 E2E、性能基准、真实模型/高德；未读取数据库运行态（表数 43 来自迁移脚本静态计数与既有文档）；未检查最终冻结提交（尚未发生）；未审查所有 `docs/evidence` 文件内容（仅抽查 `res02-live` 工作簿/`attempts.jsonl`/`a17 README`/D1/D2 result.json/`final-freeze` 日志与 `freeze-audit`/`evidence-gap-matrix`）。
- **未覆盖**：`docs/未完成功能需求与实现路线.md`、`FR-06_未完成功能需求与验收.md`、`功能检查与不足点清单.md` 等历史/专项文档未逐行审计；`v2_1_*` 任务书、`开题材料/`、`开题报告/`、`开题答辩PPT/`、`隐私文件` 未查看；`AI交接` 旧文仅核对相关段落；`docs/evidence/exam03-verify` 只读 README，未重跑 29 项；`a17-current-20261228`/`a17-automation-20261228` 仍在生成，未验收。
- **动态性**：13:28 起另一会话在写 V22（`V22` 迁移/后端/前端/测试/文档），13:27～13:33 A17 复测在写，13:25～13:28 final-freeze 审计在写；本报告以 13:31～13:35 观察为快照。**13:28 后的瞬时测试数字不作为结论**；V22 完成后的测试类/用例数（至少新增 `NotificationDndWindowTest`、修改 `NotificationImportExportIntegrationTest`）需重新统计。
- **给 lead 的最短行动清单**：
  1. 授权/安排 T0 文档修正（P0-1～P0-6、P1）；本报告可直接作为逐条修正清单。
  2. 先冻结当前工作区清单（UI 5 文件/overlay/V22/文档/交接/final-freeze/日志入库），再决定是否把 V22 纳入本次最终冻结。
  3. V22/UI 收口后统一重跑：后端默认全量（只看一次运行；预期不再是 196，按实际写）、前端 44+、D1/D2、full_chain_audit/EXAM-03 写链/FR-08 live（如要求）；`a17-current` 收口后按 136/27/18/5 更新口径；RES/A17 人工项另行。
  4. 让用户/导师签 §6 的 5 组决策；在签字前不要启动 EXAM-06 B/C、AI-01 A/C、AI-07 A、EXAM-01 A/C、AI-04～06、EXAM-02、外部渠道发送、SEC-01 生产化。

---

## 11. 证据索引（本报告引用）

- 稳定基线：`git log -1`（8e9c10e）；`docs/evidence/baseline-current-20261228/preflight-git-status.txt`（13:24:34）；`docs/evidence/final-freeze-20261228/freeze-audit.md`（C1～C12）；`evidence-gap-matrix.md`。
- 测试：`.runtime/final-backend-test.log`（03:18:26，196）、`.runtime/final-frontend-vitest.log`（约 03:18）、`.runtime/fr08-frontend-vitest.out.log`（44/253）；`docs/evidence/final-freeze-20261228/backend-full.log`（13:25:31，196）、`logs/vitest.log`（13:25，44/253）、`logs/typecheck.log`、`logs/build.log`；`backend/target/surefire-reports/TEST-*.xml`（23 报告；2 份 stale：ResolverProbeTest 12-25、AnalyticsPerformanceBenchmark 12-27）。
- 阶段 D：`docs/evidence/full-chain-20261227/team/current-build-d1/result.json`、`current-build-d2/result.json`、`current-build-d-results.md`。
- EXAM-03：`docs/evidence/exam03-verify/README.md`；`test-record §70`；`progress §99`；`api §16`；`docs/EXAM-03_..._提示词.md §2.12`。
- FR-08：`docs/evidence/fr08-verify/report.json`（19 项）；`test-record §73`；`progress §103`；`api §17`。
- 通知/SSE：`api §15.1/§15.4`、`test-record §74`、`progress §104`、`决策确认单_2026-12-28`、`docs/通知渠道适配与实时推送边界_2026-12-28.md`（未跟踪，13:31）、`V21`/`V22` 迁移。
- RES：`docs/evidence/res02-live/`（5 文件，`af4d99a`）、`docs/evidence/res01-res02-handoff.md`（`155c1e4`）、`test-record §44/§48`、`06`、`05`。
- A17：`docs/evidence/a17/README.md`（136/27/18/5）、`a17-current-20261228/`、`a17-automation-20261228/`（未跟踪，进行中）。
- 交接/决策：`docs/需求分析交接文档.md`、`docs/待开发与未完成功能/*`、`docs/决策确认单_2026-12-27.md`、`docs/决策确认单_2026-12-28_通知渠道与实时推送.md`、`需求实现文档` 顶部/§2.6/§4.2、`progress §99～§105`、`test-record §70～§75`。

> 本报告只读生成；除本文件外未改动任何共享文档、代码、迁移、测试或证据。建议 lead 在最终冻结前把本报告与 `final-freeze-20261228/` 的审计一起归档，并决定是否将 V22/UI 收口纳入本次冻结。
