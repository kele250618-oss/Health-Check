# 当前重建构建（V18～V21 / EXAM-03 / FR-07 / FR-08 / SSE）阶段 D1/D2 复跑结果

- 时间：2026-12-28 03:07～03:13（Asia/Shanghai）
- 环境：后端 `http://127.0.0.1:18080`（当前工作区 fat jar，2026-12-28 03:03:40 重建，PID 44428；`health_check` 当前迁移至 V21，含 EXAM-03/V19/V20/V21、FR-08、SSE 与通知偏好）；前端 `http://127.0.0.1:5173`（当前源码 preview/dev，代理 18080）；MySQL 3307；不调用真实外部模型/高德。
- 性质：**当前工作区（含未提交 EXAM-03/FR-07/FR-08/SSE 等）的复跑结果，非最终冻结**；未改业务源码/迁移/旧证据，未提交 git。
- 关联文档：`docs/progress.md §105`、`docs/test-record.md §75`。

## 结果

| 套件 | 结果 | 证据 |
|---|---|---|
| `fullchain_auth_flow.mjs`（D1） | **PASS=61 FAIL=0 SKIP=0**，退出码 0，约 39 s | `team/current-build-d1/{result.json,result-20261227190706.json,screenshots,downloads}`；`stageD-auth-current-build.log`；39 张截图、1 个国标 CSV |
| `fullchain_pages_flow.mjs`（D2） | **61/61 全部通过**（失败 0、未启用/未验证 0），退出码 0，约 1 分 37 秒 | `team/current-build-d2/{result.json,summary.md,console-errors.log,api-errors.log}`；`stageD-pages-current-build3.log`；70 张截图 |

D1 覆盖：三角色登录/退出/401/回跳/403、账号 CSV 预检与确认导入、`/account` 显示名与改密（含改密后旧会话 `SESSION_REVOKED`）、账户菜单切换账号/退出、V14 通知公告弹层/详情/已读未读/幂等/恢复、国标样例导出真实下载、停用账号 `ACCOUNT_DISABLED`、审计无明文口令/哈希、旧审计证据 221 个文件前后一致。

D2 覆盖：管理员 26 项、教师 teacher1 14 项、teacher2 未授权 4 项、学生 student_a 17 项；含 15 项管理员菜单、6 项教师菜单、12 项学生菜单；无未预期 pageerror/console/API/请求失败；EXAM-03 后的历史/批次页、公告、通知、个人中心等页面可达；DEMO 小样本抑制、无计划周报 409、授权设置、附近场所降级/空态等业务态按预期处理。

## 本轮脚本适配（测试脚本，非业务源码）

1. **附近运动场所（FR-02 分页改造后）**：手动中心点/输入坐标系收在「高级设置」折叠区，需先点开再校验；可见标签更新为「场馆名称或关键词/场所类型/搜索范围」；数据来源芯片更新为「实时数据 / 缓存数据（降级）」；地图入口文案更新为「在地图应用中查看」。
2. **SSE 通知流**：`GET /api/v1/notifications/stream` 为长连接，页面导航/关闭时浏览器以 `net::ERR_ABORTED` 终止属预期，D2 的 requestfailed 收集排除该路径；普通 API/页面错误仍严格计入。
3. **周报无计划 409**：保留“仅当路由 `expectedApi` 命中时才豁免 console 409”的约束（上一轮已加）。

## 过程观察（非最终结论）

- 03:00 的 D2 首轮运行曾出现 `GET /api/v1/notifications/stream` 403、`GET /api/v1/analytics/admin/teacher-workload` 404、管理员分析页选择器超时；经核对是 18080 仍运行 02:49 构建的旧 jar（当时源码已新增 SSE/FR-08），**不是当前代码的缺陷**。03:03:40 重建 fat jar、03:04 重启 18080 后，上述 403/404 均消失，D1/D2 复跑通过。
- D2 首轮还曾因旧断言未适配地点页新折叠区/来源芯片/地图入口文案而失败；已按当前 UI 修正脚本并通过。
- 本轮未运行性能基准、真实外部模型/高德、物理打印/PDF、真实读屏/跨浏览器、RES-01/RES-02 人工证据或决策门控项；EXAM-03 的写操作主链路由 `ScoreAppealIntegrationTest` 13/13 与其 UI 证据覆盖，不在 D1/D2 的断言范围，不把本结果写成 EXAM-03 浏览器 E2E。

## 下一步

- 当前仍非最终冻结：并行会话在 03:09 后还新增了 V21/通知偏好/SSE 等改动；最终冻结后建议按本目录脚本再跑一遍 D2→D1，并在 `docs/progress.md`、`docs/test-record.md` 更新最终数字与时点。
