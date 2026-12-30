# EXAM-03 成绩确认、公示与申诉：V22 隔离构建浏览器全生命周期复核

> 执行日期：2026-12-28（Asia/Shanghai）  
> 运行窗口：13:53:24.327–13:53:40.983（UTC 05:53:24.327Z–05:53:40.983Z）  
> 工作区：`HEAD=8e9c10e`（`main`）；V22 等并行改动未提交，非最终冻结。  
> 结果：**29 项检查全部通过、0 项失败、1 个已知且已裁决的 GAP、浏览器 pageErrors=0、脚本退出码 0。**  
> 本目录是本次 EXAM-03 浏览器复核的最终证据。原计划的 V21 隔离尝试及并行构建替换过程见 [../exam03-v21-20261228/README.md](../exam03-v21-20261228/README.md)，该目录的结果**不得**引用为通过。

## 1. 结果

| 项目 | 结果 |
| --- | --- |
| 检查项 | 29 |
| 通过 | 29 |
| 失败 | 0 |
| 已知 GAP（不计为通过） | 1 |
| 浏览器 pageErrors / console 错误 | 0 |
| 脚本退出码 | 0 |
| 完整记录 | [lifecycle.log](lifecycle.log)（UTF-16LE BOM）；[summary.json](summary.json) |

流程覆盖：学生确认成绩（总分 86 → 86、确认后仍可申诉）→ 学生提交主批次/历史对照两条申诉 → 教师收到 `SCORE_APPEAL_SUBMITTED` 并进入批次申诉页签 → 教师驳回历史对照申诉、受理主批次申诉并创建更正修订 #4 → 更正修订评分、生成模板回退报告、复核、发布 → 教师端显示“已更正” → 学生收到驳回/受理/更正通知，当前发布成绩切换到修订 #4，通知中心显示“成绩更正”。逐项明细见 [summary.json](summary.json)；该脚本仍按旧断言报告 GAP，见下节。

### 1.1 已知 GAP（2026-12-28 02:57 已裁决 A）

**学生“成绩确认与申诉”页不展示已更正的申诉状态。**

`/me/score-publicity` 只返回当前已发布记录，原已归档成绩上的 `CORRECTED` 申诉不再出现在学生页；学生通过站内通知和“全部记录”中的新当前成绩看到更正结果。2026-12-28 02:57 用户裁决选择 **A：保持接口只读当前发布版本**；02:58 已清理学生页无效的 `CORRECTED` 分支及“本页状态自动更新为已更正”文案，并同步 FR-12 / `docs/api.md` §16。教师端“已更正”展示、通知与审计未改。本轮仍按脚本口径记录该 GAP，**不把它写成通过，也不视为本轮回归失败**。详见 [exam03-verify/README.md](../exam03-verify/README.md) §3、[progress.md](../../progress.md) §99。

## 2. 环境与基线

机器可读版本见 [environment.json](environment.json)。

| 项 | 值 |
| --- | --- |
| 后端 JAR（实际运行副本） | [`.runtime/exam03-v21-20261228-backend.jar`](../../../.runtime/exam03-v21-20261228-backend.jar)；33,839,661 B；mtime 2026-12-28 13:37:19.153；SHA-256 `3B5E7E31E3FF2BF7EF717D0CD6B8B579E3B3D83A23B1645575B4E99AB4331A79` |
| JAR 版本说明 | 文件名为历史命名，内容为 **V22 快照**；[启动日志](backend-stdout.log)确认 Flyway 迁移到 V22 并从该副本启动。来源路径 `.runtime/notify-hardening-build-20261228/backend/target/health-check-backend-1.0.0.jar` 在收尾时已不存在；运行副本的哈希与 lead 提供的构建记录一致。 |
| Java | JDK 17.0.17（`D:\文件\Java\jdk-17.0.17\bin\java.exe`）；未设置 `SPRING_PROFILES_ACTIVE`，日志为 default profile。 |
| 后端进程/端口 | PID **25764**，`127.0.0.1:18084`。启动日志 13:52:45.443，Tomcat 就绪 13:52:53.782。 |
| 数据库 | MySQL `127.0.0.1:3307`，库 `health_check_exam03_v22_20261228`；`DB_USER=health_app`，密码取自 `.env`（不记录）；Flyway V22，收尾时 44 张表。 |
| 后端启动开关 | `APP_DEMO_ENABLED=true`、`APP_COOKIE_SECURE=false`、`MODEL_EXTERNAL_ENABLED=false`、`MODEL_FALLBACK_1_ENABLED=false`、`GROWTH_ENABLED=true`、`EXT_V2_ENABLED=true`、`EXT_BOOTSTRAP_FROM_ENV=false`；`EXT_CRYPTO_KEY` 继承 `.env`，不记录。 |
| 外部模型/高德 | 未调用真实外部模型/高德；DB 中 4 条报告（含更正修订 #4）均为 `model_name=template-v1 / status=FALLBACK / fallback_reason=EXTERNAL_DISABLED`。`GROWTH_ENABLED`/`EXT_V2_ENABLED` 未参与 EXAM-03 断言。 |
| 前端服务 | 独立 Vite dev：`127.0.0.1:5178`（PID 27120），由本目录 [scripts/serve_exam03_dev.mjs](scripts/serve_exam03_dev.mjs) 启动；代理 `/api` 到 `http://127.0.0.1:18084`，并将 Origin 归一为 `http://127.0.0.1:5173`。未设置 `EXAM03_BACKEND`，浏览器没有 Playwright API 路由改写，API/SSE 走真实 Vite 代理。原始 5173/18080/3307 未改动。 |
| 复核脚本 | [docs/evidence/exam03-verify/lifecycle.mjs](../exam03-verify/lifecycle.mjs)，SHA-256 `7324B81ABDB73764C4B42128C193893B20A7823F7EADA401D8C036E5BE762BB7`；tracked 且未修改。 |
| 浏览器 | 真实无头 Edge（脚本默认 `EDGE_PATH`）；最终运行由 lead 会话执行。 |
| 演示夹具 | 全新空库经 V22 迁移后由 `scripts/seed_demo_flow.py --base http://127.0.0.1:18084` 生成；student_a 两份当前发布成绩（主批次 86.0、历史对照 80.0），公示期内；运行前确认/申诉为 0。 |

**工作区状态**：`HEAD=8e9c10e812c7aaefba50fb39eb1fc1861cca2863`（`main`）；2026-12-28 14:03:44 快照时 `git status --porcelain` 有 265 项未提交改动（并行 UI/V22/docs 等）；本证据目录为未跟踪新增。未执行 `git add/commit/push/reset/checkout/stash/clean`。

**执行来源**：本子会话（`exam03-live-e2e`）因 DSH Windows 沙箱无法创建浏览器所需管道（`spawn EPERM`）而未能启动浏览器；最终浏览器复核由 lead 会话执行。本子会话负责前期 V21 隔离库/后端搭建、问题排查交接、最终证据核对与收尾；最终 V22 后端、独立 Vite 服务与浏览器运行由 lead 完成。运行中的后端与前端服务由 lead 停止，本子会话只读确认。

## 3. 前端源文件（运行前状态）

Vite 使用当前工作区源码；以下关键文件的 mtime 均早于本轮运行开始（13:53:24），哈希在收尾时复核：

| 文件 | mtime（Asia/Shanghai） | SHA-256 |
| --- | --- | --- |
| [StudentHistory.vue](../../../frontend/src/views/student/StudentHistory.vue)（学生确认/申诉页） | 2026-12-28 02:58:36.909 | `B8EDBBB3AF8CDBF8075371269A5A5DF702CD5FC2B1F117E20440D9ABCB99235D` |
| [TeacherBatch.vue](../../../frontend/src/views/teacher/TeacherBatch.vue)（教师申诉页签） | 2026-12-28 13:10:23.588 | `134F4E34958EA682993BCE21101E3FA6C68DF1A09592CE1C6F91F3D95667C0E8` |
| [AppLayout.vue](../../../frontend/src/layouts/AppLayout.vue)（通知 SSE） | 2026-12-28 13:52:16.921 | `5E6239333E728AC9DB001E5264061750249D7E9EFD6158633CBA515D4D3EC0B1` |
| [NotificationCenter.vue](../../../frontend/src/views/NotificationCenter.vue)（通知中心） | 2026-12-28 03:00:10.814 | `3E4290AAE6251CEB48D7E1FAB60453B959110F4417291884B6E2FA00A2F0EE7E` |

- 隔离前端脚本 [serve_exam03_dev.mjs](scripts/serve_exam03_dev.mjs)：mtime 2026-12-28 13:53:10.587，SHA-256 `886FD1EDC7C752A3223C558C30661AFD6DA2A4C1C1A2B9795491434E0B0F10E7`。
- 并行改动：V22 通知偏好前端 [NotificationPreferencesDialog.vue](../../../frontend/src/components/NotificationPreferencesDialog.vue) 的 mtime 为 13:34:12（不参与 EXAM-03 断言）；Vite 日志在运行**之后**记录的 HMR 更新为 `main.css`（13:54:19、13:54:30、13:57:35）、`AppLogo.vue`（13:54:38）、`GradeScaleBand.vue`（13:55:27）。因此这不是冻结源码，但上表 EXAM-03 关键文件在本轮运行前已稳定。

## 4. 自洽核对（只读）

- `summary.json`：29 checks / 29 passed / 0 failures / 1 gap / 0 pageErrors / `ok=true`；[lifecycle.exit](lifecycle.exit)=0。`startedAt=2026-12-28T05:53:24.327Z`、`finishedAt=2026-12-28T05:53:40.983Z`。
- 报告生成：`reports` 表 4 行（test 1–4）均为 `FALLBACK / template-v1 / EXTERNAL_DISABLED`，包含本轮更正修订（test #4）。
- 运行后 DB 终态：`score_confirmations=1`；`score_appeals=2`（1 条 `CORRECTED`、1 条 `REJECTED`）；student_a 当前已发布成绩 2 条；test #2（主批次 86.0）已 `ARCHIVED`，test #4（更正修订 #4，主批次 86.0）为当前发布；历史对照 test #1 仍为当前发布。
- 通知：`SCORE_APPEAL_SUBMITTED=2`、`SCORE_APPEAL_REJECTED=1`、`SCORE_APPEAL_ACCEPTED=1`、`SCORE_APPEAL_CORRECTED=1`，与脚本断言一致。
- 停止前冒烟：`GET /api/v1/auth/csrf` 返回 200，`GET /api/v1/me`（未登录）返回 401；此前 V21 尝试中因 JAR 被替换导致的 `/me` 挂起未在最终 V22 实例重现。
- 该最终实例使用全新数据库；运行前 seed 后确认/申诉均为 0（lead 运行前核对）。本目录 `seed.log` 受 Windows 控制台编码影响中文有替换字符，但关键英文状态与 DB 终态、报告回退信息均已交叉核对。

## 5. 与既有 `exam03-verify` 的差异及并行影响

1. **基线由 V21 变为 V22**：原计划的 03:03:40 构建 JAR（33,835,288 B，SHA-256 `DFEC5BF5202C62B235FB4A298BD1C9DC19B7493303DDA3068862EF8FB70F047A`）在本次尝试期间被并行 Maven 构建覆盖；运行中的 JVM 随后出现 `NoClassDefFoundError: ch/qos/logback/classic/spi/ThrowableProxy`，`/api/v1/me`、登录等路径挂起，无法在该基线上完成干净复核。最终改用 lead 的稳定 V22 快照副本，并使用新库 `health_check_exam03_v22_20261228`。V21 原 JAR 已被替换，不能恢复；这是本次证据相对最初要求的主要基线偏差。旧尝试的完整过程见 [../exam03-v21-20261228/README.md](../exam03-v21-20261228/README.md)。
2. **前端交付方式**：前一次 `exam03-verify` 及 V21 尝试使用 5173 + Playwright API 路由转发；V21 尝试中该夹具把 `Accept` 改为 `application/json`，导致通知 SSE 端出现 `HttpMediaTypeNotAcceptableException`/500，页面质量断言失败（28 过 / 1 失败）。本轮改为隔离 Vite 5178 真实代理，未设置 `EXAM03_BACKEND`，页面质量断言通过（29/29）。原始 5173 未被修改。
3. **并行改动**：V22 通知偏好后端源码（V21 之后的未提交改动）和相关前端改动在并行会话中持续进行；Vite 日志显示运行后仍有 HMR 更新。本证据只代表 13:53 捕获的运行窗口，不代表最终冻结版本。
4. 与本子任务相关的前端/后端/数据库/脚本源码均未由本子会话修改；原始 [lifecycle.mjs](../exam03-verify/lifecycle.mjs) 未改。

## 6. 未覆盖与限制

- 未重跑 `ScoreAppealIntegrationTest`（既有记录 13/13）；本轮只做浏览器全生命周期。
- 本轮浏览器脚本未覆盖：撤回申诉、申诉理由校验、越权 404/403、公示期过期、已有进行中修订的 409、旧成绩归档/报告隔离等 AC 细项。这些由既有集成测试覆盖的记录见 [progress.md](../../progress.md) §99。
- 报告为模板回退，不代表真实模型质量；未调用高德实时数据。
- 数据为全新隔离库中的虚构演示数据，未使用真实学生数据；未写入/清理开发库 `health_check` 或测试库 `health_check_test`。
- 本证据不是最终冻结后的重复执行；`lifecycle.log` 为 UTF-16LE BOM（PowerShell `Tee-Object` 产物），`seed.log` 中文编码损坏，均保留原样。`vite-dev-5178.err.log` 为空；该运行成功本身证明了前端服务可用。

## 7. 复核命令（需全新隔离库；不得指向 `health_check`/`health_check_test`）

```powershell
# 本机使用 DSH 运行时 Node；DB_USER/DB_PASSWORD/EXT_CRYPTO_KEY 从 .env 继承
$node='C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
# 0) 先由 MySQL root 创建空库并授予 health_app（勿使用 health_check/health_check_test）
# 1) 后端（新库，示例端口 18084；使用保留的 V22 快照副本）
$env:DB_URL='jdbc:mysql://127.0.0.1:3307/<fresh_isolated_db>?...'
$env:SERVER_ADDRESS='127.0.0.1'; $env:SERVER_PORT='18084'
$env:APP_DEMO_ENABLED='true'; $env:APP_COOKIE_SECURE='false'
$env:MODEL_EXTERNAL_ENABLED='false'; $env:MODEL_FALLBACK_1_ENABLED='false'
$env:GROWTH_ENABLED='true'; $env:EXT_V2_ENABLED='true'; $env:EXT_BOOTSTRAP_FROM_ENV='false'
& 'D:\文件\Java\jdk-17.0.17\bin\java.exe' -jar '.runtime\exam03-v21-20261228-backend.jar'
# 2) seed（全新库，不得对开发/测试库执行）
python scripts\seed_demo_flow.py --base http://127.0.0.1:18084
# 3) 隔离前端
$env:EXAM03_DEV_PORT='5178'; $env:EXAM03_PROXY_TARGET='http://127.0.0.1:18084'
& $node docs\evidence\exam03-v22-20261228\scripts\serve_exam03_dev.mjs
# 4) 浏览器生命周期（EXAM03_BACKEND 不设置）
$env:EXAM03_FRONTEND='http://127.0.0.1:5178'
$env:EXAM03_EVIDENCE='<repo>\docs\evidence\exam03-v22-20261228-rerun'
& $node docs\evidence\exam03-verify\lifecycle.mjs
```

## 8. 证据文件

- [summary.json](summary.json)、[lifecycle.log](lifecycle.log)、[lifecycle.exit](lifecycle.exit)、[seed.log](seed.log)
- [backend-stdout.log](backend-stdout.log)、[backend-stderr.log](backend-stderr.log)（stderr 为空）、[backend.pid](backend.pid)
- [vite-dev-5178.log](vite-dev-5178.log)、[vite-dev-5178.err.log](vite-dev-5178.err.log)（为空）、[vite-dev-5178.pid](vite-dev-5178.pid)
- [scripts/serve_exam03_dev.mjs](scripts/serve_exam03_dev.mjs)
- 截图：[01-student-appeals-initial.png](01-student-appeals-initial.png)、[02-student-appeals-pending.png](02-student-appeals-pending.png)、[03-teacher-rejected.png](03-teacher-rejected.png)、[04-teacher-revision-draft.png](04-teacher-revision-draft.png)、[05-teacher-revision-published.png](05-teacher-revision-published.png)、[06-teacher-corrected-list.png](06-teacher-corrected-list.png)、[07-student-post-correction.png](07-student-post-correction.png)、[08-student-notifications.png](08-student-notifications.png)

## 9. 清理

- 18084（PID 25764）与 5178（PID 27120）由 lead 停止；本子会话 13:58:41 尝试停止时因进程在另一权限域（找不到 PID）失败，lead 处理后，本子会话于 **2026-12-28 13:59:29 +08:00** 只读确认两端口均无监听、两 PID 均不存活。
- 保留监听：18080（PID 46532）、5173（PID 7292）、3307（PID 25452），未停止或修改。
- 保留数据库：`health_check_exam03_v21_20261228`（失败尝试用）与 `health_check_exam03_v22_20261228`（最终证据用）；均未删除。未对 `health_check`/`health_check_test` 执行写入或清理。
- 未执行任何 git 写入/提交操作；未修改生产代码、迁移、现有测试/脚本、配置或共享文档。本子会话仅新增本目录的 [README.md](README.md)、[environment.json](environment.json) 以及 `../exam03-v21-20261228/README.md` 作为证据收尾。
