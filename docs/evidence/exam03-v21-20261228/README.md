# EXAM-03 V21 隔离复跑：失败/被替换尝试记录（非通过）

> **结论：本目录不是通过证据，不得作为 EXAM-03 当前结果引用。**  
> 本目录保留的是 2026-12-28 13:31–13:48 期间对 V21 隔离环境的尝试、被并行构建替换的 JAR、两次未通过的浏览器运行，以及 V21 尝试中使用的数据库。最终通过的浏览器复核已改用 V22 稳定快照和独立数据库，见 [../exam03-v22-20261228/README.md](../exam03-v22-20261228/README.md)。

## 1. 时间线

| 时间（Asia/Shanghai） | 事件 | 结果 |
| --- | --- | --- |
| 13:31–13:32 | 本子会话新建隔离库 `health_check_exam03_v21_20261228`，用当时的 03:03:40 构建 JAR（`backend/target/health-check-backend-1.0.0.jar`，33,835,288 B，SHA-256 `DFEC5BF5202C62B235FB4A298BD1C9DC19B7493303DDA3068862EF8FB70F047A`）在 18084 启动，PID 45312；Flyway 应用 21 个迁移。 | 启动成功 |
| 13:33 | 使用 `scripts/seed_demo_flow.py --base http://127.0.0.1:18084` 写入演示数据；student_a 两份当前发布成绩（主批次 86.0、历史对照 80.0），确认/申诉为 0。证据：[seed.log](seed.log)、[db-baseline.txt](db-baseline.txt)、[backend-stdout-attempt-hang.log](backend-stdout-attempt-hang.log)。 | 退出码 0 |
| 13:33–13:38 | 本子会话尝试运行原始 [lifecycle.mjs](../exam03-verify/lifecycle.mjs)。DSH Windows 沙箱不允许浏览器启动所需的管道/命名管道，`browserType.launch` 报 `spawn EPERM`；另试预启动 headless Edge 亦因 Mojo IPC 被拒立即退出。未产生任何产品断言结果（该次启动失败日志后来被后续运行的日志覆盖；[edge-test.err](edge-test.err) 为后续 Edge 参数测试的局部日志）。 | 无法启动浏览器 |
| 运行中 | 并行 Maven 构建覆盖了 `backend/target/health-check-backend-1.0.0.jar`；仍在运行的 PID 45312 懒加载类失败，出现 `NoClassDefFoundError: ch/qos/logback/classic/spi/ThrowableProxy`，`/api/v1/me`、登录等路径挂起。证据：[backend-stderr-attempt-hang.log](backend-stderr-attempt-hang.log)。 | V21 基线失效 |
| 13:37 | lead 侧浏览器尝试在 `/login` 的 `networkidle` 30s 超时；[lifecycle-attempt-hang.log](lifecycle-attempt-hang.log) / [summary-attempt-hang.json](summary-attempt-hang.json)：0 checks、1 个执行异常、退出码 1。 | 非通过 |
| 13:45:45–13:47 | 本子会话停止 PID 45312；随后的重启任务因 JAR 已被替换立即退出 1。lead 改用稳定 V22 副本在 18084 重启（PID 49784），该稳定副本启动时把同一个 V21 库迁移到 V22。 | 环境由 lead 接管 |
| 13:48 | lead 用前端 5173 + 本脚本的 Playwright API 路由转发运行；[summary.json](summary.json) / [lifecycle.log](lifecycle.log)：29 checks、**28 通过 / 1 失败 / 1 GAP**，pageErrors=7，退出码 1。 | 非通过 |
| 13:53 | 改用全新库 `health_check_exam03_v22_20261228` 和隔离 Vite 5178 代理重跑（不使用 Playwright API 路由），另行归档；见 [../exam03-v22-20261228/README.md](../exam03-v22-20261228/README.md)。 | 最终通过 |

## 2. 两次浏览器尝试的非通过原因

### 2.1 13:37 尝试：`/me` 挂起导致页面加载超时

- `/login` 页面等待 `networkidle` 超时 30s；`/api/v1/auth/csrf`、`/api/v1/auth/demo-accounts` 正常，而未登录的 `/api/v1/me`、`/api/v1/auth/me` 以及登录 POST 挂起。
- 根因是运行中的 V21 JVM 在 JAR 被并行构建替换后懒加载 logback 类失败：`NoClassDefFoundError: ch/qos/logback/classic/spi/ThrowableProxy`（见 [backend-stderr-attempt-hang.log](backend-stderr-attempt-hang.log)）。不是 EXAM-03 业务断言失败。

### 2.2 13:48 尝试：Playwright 路由改写 Accept 导致的 SSE 500

- [summary.json](summary.json) 唯一失败项是“浏览器无未预期页面错误/console 错误”（pageErrors=7）；其余 28 个业务/UI 检查通过。
- 后端日志显示 7 次 `org.springframework.web.HttpMediaTypeNotAcceptableException: No acceptable representation`（见 [backend-stdout.log](backend-stdout.log)，PID 49784）。脚本的 Playwright 路由拦截把 `/api/v1/**` 请求统一设置为 `Accept: application/json`，而 `AppLayout.vue` 通过 `EventSource('/api/v1/notifications/stream')` 使用通知 SSE；该夹具改写导致 SSE 路径失败。随后改用真实 Vite 代理（不设置 `EXAM03_BACKEND`）的 13:53 运行 pageErrors=0。
- 因此这是**测试夹具问题，不是产品断言失败**；但本目录的 13:48 运行仍然是“未通过”，不能改写为通过，也不能替代最终 V22 证据。

## 3. 已知 GAP（与最终证据相同）

学生“成绩确认与申诉”页不展示已更正的申诉状态：`/me/score-publicity` 只返回当前发布记录。2026-12-28 02:57 用户已裁决 **A：保持接口只读当前发布版本**；02:58 已移除学生页无效的 `CORRECTED` 分支与“本页状态自动更新为已更正”文案。该 GAP 在 13:48 的 [summary.json](summary.json) 中同样被脚本记录；它不是本轮失败，也不是通过项。见 [exam03-verify/README.md](../exam03-verify/README.md) §3、[progress.md](../../progress.md) §99。

## 4. 文件对应关系

| 文件 | 说明 |
| --- | --- |
| [lifecycle-attempt-hang.log](lifecycle-attempt-hang.log)、[summary-attempt-hang.json](summary-attempt-hang.json)、[lifecycle-attempt-hang.exit](lifecycle-attempt-hang.exit) | 13:37 `/login` 超时尝试：0 checks、1 执行异常；summary 中的异常名受控制台编码影响有乱码。 |
| [lifecycle.log](lifecycle.log)、[summary.json](summary.json)、[lifecycle.exit](lifecycle.exit) | 13:48 尝试：28 通过 / 1 失败（7 个 console 500）/ 1 GAP，退出码 1。`lifecycle.log` 为 UTF-16LE BOM。 |
| [backend-stdout.log](backend-stdout.log)、[backend-stderr.log](backend-stderr.log) | 13:47 重启的 PID 49784（V22 稳定副本）日志，含 13:48 的 `HttpMediaTypeNotAcceptableException`。 |
| [backend-stdout-attempt-hang.log](backend-stdout-attempt-hang.log)、[backend-stderr-attempt-hang.log](backend-stderr-attempt-hang.log) | 最初 PID 45312（原 V21 JAR）日志；stderr 含 JAR 被替换后的 `NoClassDefFoundError`。 |
| [backend.pid](backend.pid) | 13:47 重启后的 PID 49784。 |
| [seed.log](seed.log)、[db-baseline.txt](db-baseline.txt) | 初始 V21 库的 seed 输出与 seed 后基线（确认/申诉=0）。 |
| 01–08 截图 | 13:48 尝试生成的 8 张截图；因该运行未通过，不作为最终通过截图。最终通过截图为 [../exam03-v22-20261228/](../exam03-v22-20261228/) 中的同名文件。 |
| `.edge-profile/`、[edge-test.err](edge-test.err)、[edge-test.out](edge-test.out) | 本子会话浏览器预启动沙箱调试的临时 profile / 局部日志；不构成产品结果。 |

## 5. 基线与残留

- 原 V21 JAR（03:03:40，SHA-256 `DFEC5BF5…F047A`）已被并行构建替换，路径 `backend/target/health-check-backend-1.0.0.jar` 当前不再是该文件，无法再对 V21 原包重复执行。
- 13:47 起的稳定 V22 副本为 [`.runtime/exam03-v21-20261228-backend.jar`](../../../.runtime/exam03-v21-20261228-backend.jar)，SHA-256 `3B5E7E31E3FF2BF7EF717D0CD6B8B579E3B3D83A23B1645575B4E99AB4331A79`（V22 内容、历史文件名）。最终 V22 证据即基于该副本。
- 原始脚本 [lifecycle.mjs](../exam03-verify/lifecycle.mjs) 未修改（SHA-256 `7324B81ABDB73764C4B42128C193893B20A7823F7EADA401D8C036E5BE762BB7`）。
- 数据库 `health_check_exam03_v21_20261228` 保留（后续被稳定 V22 副本迁移到 V22，并带有 13:48 尝试的数据）；未删除、未用于最终结果。开发库 `health_check` 与测试库 `health_check_test` 未被本子任务写入或清理。
- 本目录的 18084 实例已随最终清理停止；本目录不含任何可引用的通过结论。
