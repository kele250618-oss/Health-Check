# FR-08 体测组织进度与教师工作量：live 浏览器 E2E 证据

- 运行状态：**完成（断言全部通过）**（`runStatus=completed`）
- 运行时间：2026/12/28 13:53:28（Asia/Shanghai） ～ 2026/12/28 13:53:37（Asia/Shanghai）；耗时 8.8 秒
- 退出码：`0`
- 检查：总数 **56**；通过 **50**；失败 **0**；未覆盖 **6**
- 脚本：`tests/e2e/admin_teacher_workload_flow.mjs`

## 运行环境

- HEAD：`d5b23876dee5a133eebbbe464ba5a79a2f37ccca`
- git status 快照（运行开始前采集，含本证据目录已有文件）：共 **262** 项未提交（已跟踪修改 188，未跟踪 74）；未执行任何 git 写操作。
- 前端：`http://127.0.0.1:5173`；后端：`http://127.0.0.1:18080`
- 服务预检：前端 `200` / 后端 `200` / 5173 代理 `200`；MySQL 3307 可连接；预检尝试 1 次。
- 运行结束服务探测：前端 `200` / 后端 `200` / 5173 代理 `200` / MySQL 3307 可连接。
- 浏览器：Edge/Chrome `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`；版本 `159.0.4402.78`
- 驱动：Node `v24.21.0`；playwright-core `1.66.1`；headless；无 `page.route` 拦截。
- 后端 jar（仅列出 `backend/target`，未验证运行进程所用 jar）：`health-check-backend-1.0.0.jar`（2026/12/28 13:46:38）
- 数据库：开发库约定为 `health_check`（127.0.0.1:3307）；脚本只探测端口，不读取凭据、不直接查询或写入数据库。

## 真实数据口径（本次实返）

- 采集时间：2026/12/28 13:53:31（Asia/Shanghai）。
- 可用学期（2）：`2025-2026 学年第二学期`、`2026-2027 学年第一学期`
- 批次：共 2 个；2025-2026 学年第二学期 1 个；2026-2027 学年第一学期 1 个。管理员创建/无创建人：0；应测为 0：0。
- 教师：2 名；停用：0 名；教师负责批次：王老师（teacher1，2 批）、李老师（未授权演示）（teacher2，0 批）。
- 全校汇总：教师账号 2、批次 2、覆盖班级 1、应测 8、已测（已发布）4、待补测 4、完成率 50.0%。
- 人数按批次累计；教师工作量按批次创建人归属；仅聚合计数。以上为本次运行真实接口返回值，不是 mock/合成夹具。

## 校验结果与证据

- 浏览器 /api/v1 响应 42 条；已知登录引导 401 2 条；未预期 API 0 条；pageerror 0 条；console error 2 条（其中未预期 0 条）。
- 浏览器响应与同会话直连 18080 深比较：10/10 组一致（workload 与 batches 均包含）。
- 未覆盖项：
  - `live-disabled-teacher` 停用教师“已停用”标签：本次真实数据教师全部 enabled=true；未覆盖停用标签展示（不伪造教师状态）
  - `live-admin-created-batch` 管理员创建/未指定负责教师批次：本次真实批次均由教师创建；未覆盖“管理员/未指定”回退展示
  - `live-zero-expected-batch` 应测为 0 的批次完成率“—”：本次真实批次 expectedCount 均大于 0；未覆盖批次级 0 应测的“—”显示
  - `live-initial-empty-batches` 初始“暂无批次”空态：本次真实数据存在批次；未覆盖初始全部学期无批次的空态
  - `live-empty-teachers` “暂无教师数据”空态：本次真实数据存在教师；且无批次学期不可通过 availableTerms 选择，未覆盖空教师列表
  - `live-empty-term-filter` “该学期暂无批次”筛选空态：学期下拉选项全部来自 availableTerms（每个选项都至少有一个批次），正常 UI 无法选择无批次学期

| 检查 ID | 状态 | 检查项 |
| --- | --- | --- |
| `login-1440` | passed | 登录页使用演示账号 admin 登录成功（1440） |
| `initial-workload-request-1440` | passed | 初始加载实际收到 workload 200 JSON 响应（1440） |
| `initial-workload-live-1440` | passed | 初始 workload 浏览器实返与独立直连 18080 深比较一致（非 mock，1440） |
| `initial-workload-section-1440` | passed | 工作量区块、学期筛选与统计口径说明渲染（1440） |
| `initial-workload-summary-1440` | passed | 汇总指标与 API summary 一致（1440） |
| `initial-workload-teachers-1440` | passed | 教师工作量表与 API teachers 一致（1440） |
| `initial-batches-live-1440` | passed | 初始 batches 浏览器实返与独立直连 18080 深比较一致（1440） |
| `initial-batches-columns-1440` | passed | 批次列表包含负责教师、应测、已测/已发布、待补测、完成率列（1440） |
| `initial-batches-data-1440` | passed | 批次列表全部行与 API 数据一致（负责教师、人数、完成率，1440） |
| `term-1-request-1440` | passed | 选择学期触发新的 workload 200 请求且不重拉 batches：2026-2027 学年第一学期（1440） |
| `term-1-live-1440` | passed | 学期 2026-2027 学年第一学期 的 workload 浏览器实返与独立直连 18080 深比较一致（1440） |
| `term-1-ui-1440` | passed | 学期 2026-2027 学年第一学期 的汇总、教师表、口径说明与 API 一致（1440） |
| `term-1-batch-1440` | passed | 学期 2026-2027 学年第一学期 下方批次列表同步过滤且与 API 子集一致（1440） |
| `term-2-request-1440` | passed | 选择学期触发新的 workload 200 请求且不重拉 batches：2025-2026 学年第二学期（1440） |
| `term-2-live-1440` | passed | 学期 2025-2026 学年第二学期 的 workload 浏览器实返与独立直连 18080 深比较一致（1440） |
| `term-2-ui-1440` | passed | 学期 2025-2026 学年第二学期 的汇总、教师表、口径说明与 API 一致（1440） |
| `term-2-batch-1440` | passed | 学期 2025-2026 学年第二学期 下方批次列表同步过滤且与 API 子集一致（1440） |
| `restore-all-request-live-1440` | passed | 恢复全部学期触发新的 workload 200 请求且与独立直连一致（1440） |
| `restore-all-ui-1440` | passed | 恢复全部学期后汇总、教师表、批次列表与初始数据一致（1440） |
| `layout-overflow-1440` | passed | 1440 页面/文档与 body 无横向溢出 |
| `layout-table-scroll-1440` | passed | 1440 表格在容器内横向滚动（390 下 scrollWidth > clientWidth） |
| `screenshots-1440` | passed | 1440 初始与学期筛选截图已生成 |
| `console-1440` | passed | 无未预期 console error（已知登录引导 401 已单独识别，1440） |
| `pageerror-1440` | passed | 无 pageerror（1440） |
| `api-1440` | passed | 业务接口只读：无未预期 API 状态、无越界写请求、无意外请求失败（1440） |
| `login-390` | passed | 登录页使用演示账号 admin 登录成功（390） |
| `initial-workload-request-390` | passed | 初始加载实际收到 workload 200 JSON 响应（390） |
| `initial-workload-live-390` | passed | 初始 workload 浏览器实返与独立直连 18080 深比较一致（非 mock，390） |
| `initial-workload-section-390` | passed | 工作量区块、学期筛选与统计口径说明渲染（390） |
| `initial-workload-summary-390` | passed | 汇总指标与 API summary 一致（390） |
| `initial-workload-teachers-390` | passed | 教师工作量表与 API teachers 一致（390） |
| `initial-batches-live-390` | passed | 初始 batches 浏览器实返与独立直连 18080 深比较一致（390） |
| `initial-batches-columns-390` | passed | 批次列表包含负责教师、应测、已测/已发布、待补测、完成率列（390） |
| `initial-batches-data-390` | passed | 批次列表全部行与 API 数据一致（负责教师、人数、完成率，390） |
| `term-1-request-390` | passed | 选择学期触发新的 workload 200 请求且不重拉 batches：2026-2027 学年第一学期（390） |
| `term-1-live-390` | passed | 学期 2026-2027 学年第一学期 的 workload 浏览器实返与独立直连 18080 深比较一致（390） |
| `term-1-ui-390` | passed | 学期 2026-2027 学年第一学期 的汇总、教师表、口径说明与 API 一致（390） |
| `term-1-batch-390` | passed | 学期 2026-2027 学年第一学期 下方批次列表同步过滤且与 API 子集一致（390） |
| `term-2-request-390` | passed | 选择学期触发新的 workload 200 请求且不重拉 batches：2025-2026 学年第二学期（390） |
| `term-2-live-390` | passed | 学期 2025-2026 学年第二学期 的 workload 浏览器实返与独立直连 18080 深比较一致（390） |
| `term-2-ui-390` | passed | 学期 2025-2026 学年第二学期 的汇总、教师表、口径说明与 API 一致（390） |
| `term-2-batch-390` | passed | 学期 2025-2026 学年第二学期 下方批次列表同步过滤且与 API 子集一致（390） |
| `restore-all-request-live-390` | passed | 恢复全部学期触发新的 workload 200 请求且与独立直连一致（390） |
| `restore-all-ui-390` | passed | 恢复全部学期后汇总、教师表、批次列表与初始数据一致（390） |
| `layout-overflow-390` | passed | 390 页面/文档与 body 无横向溢出 |
| `layout-table-scroll-390` | passed | 390 表格在容器内横向滚动（390 下 scrollWidth > clientWidth） |
| `screenshots-390` | passed | 390 初始与学期筛选截图已生成 |
| `console-390` | passed | 无未预期 console error（已知登录引导 401 已单独识别，390） |
| `pageerror-390` | passed | 无 pageerror（390） |
| `api-390` | passed | 业务接口只读：无未预期 API 状态、无越界写请求、无意外请求失败（390） |
| `live-disabled-teacher` | uncovered | 停用教师“已停用”标签 |
| `live-admin-created-batch` | uncovered | 管理员创建/未指定负责教师批次 |
| `live-zero-expected-batch` | uncovered | 应测为 0 的批次完成率“—” |
| `live-initial-empty-batches` | uncovered | 初始“暂无批次”空态 |
| `live-empty-teachers` | uncovered | “暂无教师数据”空态 |
| `live-empty-term-filter` | uncovered | “该学期暂无批次”筛选空态 |

截图：
- [fr08-overview-1440-all.png](fr08-overview-1440-all.png)（135913 bytes）
- [fr08-overview-1440-term.png](fr08-overview-1440-term.png)（128148 bytes）
- [fr08-overview-390-all.png](fr08-overview-390-all.png)（97895 bytes）
- [fr08-overview-390-term.png](fr08-overview-390-term.png)（95527 bytes）

## 边界、限制与复跑

- 浏览器业务接口只读：仅 GET；唯一写请求是登录 `POST /api/v1/sessions`，并允许 `GET /api/v1/auth/csrf`；脚本断言没有其他写请求。
- 不注册任何 `page.route`；浏览器经 5173 Vite 代理访问 18080；同会话直连 18080 的 GET 仅用于证明非 mock，Cookie 值不写入证据。
- 登录页引导的 `GET /api/v1/me` 401 被记录并归类为预期，不按未预期错误处理；登录后出现 401 或其它 4xx/5xx 会失败。
- 页面切换/SSE 关闭产生的 `net::ERR_ABORTED` 会记录并单独归类为预期；业务接口的 workload/batches 请求由显式等待与 200 断言把关。
- 学期下拉选项只来自 `availableTerms`（由真实批次的学期去重得到），因此正常情况下无法通过 UI 选择“无批次学期”，对应空态列为未覆盖。
- 当前数据若缺少停用教师、管理员创建批次、应测为 0、空批次/空教师等情况，脚本会按真实数据逐项标记未覆盖，不造业务数据。
- 未调用真实外部模型/高德，未写数据库；共享环境的并行会话可能造成数据变化。脚本记录运行前后服务可用性、源码哈希和 git HEAD，但仅凭 HTTP 无法识别后端 PID 重启。

复跑：

```powershell
cd "C:\Users\ASUS\Desktop\Health Check"
& 'C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' tests/e2e/admin_teacher_workload_flow.mjs
```

产物：`result.json`（机器可读完整证据）、`run.log`（运行日志）、`README.md`（本文件）；成功完成浏览器运行后生成 `fr08-overview-*.png`（1440/390 截图）。
