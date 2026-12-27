# 阶段 D 本团队执行结果（D1 认证/账户/通知/导入导出、D2 三角色页面遍历）

> 时点：2026-12-28 00:45（Asia/Shanghai）；执行方式：构建/核心 E2E 结束后由本团队自动执行，串行独占浏览器会话。
> 运行环境：后端 `http://127.0.0.1:18080`（当前工作区 fat jar，00:23 构建，健康库 `health_check` V16）、前端 `http://127.0.0.1:5173`（preview 代理 18080）、MySQL 3307；不调用真实外部模型/高德。
> 声明：以下为本轮 00:38/00:45 快照的实际结果，**非最终冻结值**；00:38 后并行会话继续加入 V17/通知删除/公告后续项，最终冻结后应重跑确认。未改业务源码/迁移/旧证据，未提交 git。

## 1. D1：`fullchain_auth_flow.mjs`（认证/会话/账户/V14 通知/CSV 导入/国标导出）

- **结果：PASS=61 FAIL=0 SKIP=0（61 项），退出码 0，耗时约 35 s**（00:37:39～00:38:14）。
- 证据目录：`docs/evidence/full-chain-20261227/team/lead-stageD-auth/`
  - `result.json` / `result-20261227163740.json`、`run-20261227163740.log`、`run.log`
  - 39 张截图、1 个国标样例 CSV 下载
- 完整日志：`docs/evidence/full-chain-20261227/stageD-auth-rerun2.log`
- 覆盖摘要：匿名/登录回跳/开放重定向防护、三角色越权 403、账号 CSV 预检（不写库）/确认导入/新账号登录、`/account` 显示名全链路、改密成功后旧会话 `401 SESSION_REVOKED`/旧口令失效/新口令登录、账户菜单切换账号/退出、V14 通知铃铛/公告弹层/详情不自动已读/标记已读/全部已读/幂等/初始未读恢复、国标样例导出真实下载与内容核对、停用账号 `ACCOUNT_DISABLED`、审计无明文口令/哈希。
- 数据副作用：随机导入账号 `e2e_d1_my62nga9` 仍存在但**已停用**（无删除 API）；通知初始未读集合已精确恢复；审计为追加式预期残留。
- 本轮对脚本的测试性修正（非业务源码）：
  1. T-21：清 Cookie 后改为刷新 `/notifications` 并等待任意受保护 API 401，避免“未读”页签已激活/未发请求造成的假失败；T-22 级联失败随之消除。
  2. E-02 / S-02：403 页所需角色文案与当前 UI 对齐为「系统管理员」（原断言写「管理员」）。
  3. Z-02：保护范围限定为历史审计证据（排除当前 `full-chain-20261227`、`ui-audit`、`a17` 运行区及本轮自身输出目录），避免并行写入造成假失败；实际校验 209 个历史证据文件前后一致。
- **外部审计脚本差异**：并行 `full_chain_audit.mjs` 本轮为 16 PASS / 3 FAIL（P0-05 通知弹层数量、P1-03b 模板 `status=REJECTED` 422、P1-06 脚本 innerText 参数），不属于本脚本；详见现有 `lead-stageD-pages/audit-results.json` 与 progress §87 / test-record §63。

## 2. D2：`fullchain_pages_flow.mjs`（三角色页面与扩展/FR-06 只读遍历）

- **结果：61/61 全部通过（失败 0，未启用/未验证 0），退出码 0，约 1 分 41 秒**（00:43:22～00:45:03）。
- 证据目录：`docs/evidence/full-chain-20261227/team/lead-stageD-pages/`
  - `result.json`、`summary.md`、`console-errors.log`、`api-errors.log`
  - 70 张截图
- 完整日志：`docs/evidence/full-chain-20261227/stageD-pages-rerun3.log`
- 覆盖摘要：管理员 26 项（首页/分析/账号/班级/项目/规则+GB 详情/草稿/审计/系统公告/免测总览与国标导出入口/训练模板/食堂供应/食物库/模型控制台/教学视角/批次/分析/班级成长/通知/个人中心/15 项菜单）；教师 teacher1 14 项、teacher2 未授权 4 项；学生 student_a 17 项（首页/历史/综合提升各页/ext 各页/通知/个人中心/12 项菜单）；全局无未预期 pageerror/console/API 4xx-5xx/请求失败。
- 本轮对脚本的测试性修正（非业务源码）：
  1. 侧栏角色工作区文案按当前 AppLayout（`roleLabel = X端` + 「工作区」）改为「管理员端工作区/教师端工作区/学生端工作区」。
  2. PageHeader 的 `h1` 只取标题 `span` 文本，避免把 `title-right` 内按钮（口径与约束/校验与约束）并入标题断言。
  3. 授权设置页说明改为同时接受可见文本或 PageHelpTip 的 `aria-label`（当前 description 在提示按钮 aria-label 中）。
  4. 周报无计划（HTTP 409）等预期业务态：console 的 `Failed to load resource: 409` 仅在对应路由 `expectedApi` 命中时豁免；其他错误仍判失败。
- 业务态说明：当前 `student_a` 已发布 2 条成绩（86.0 分），授权 PROFILE/TRAINING/NUTRITION/LOCATION 均 ACTIVE；本周（2026-12-28 起）无训练计划 → 周报为 409 业务空态；DEMO 有效样本 <5 → 分析页为抑制态；附近场所 LOCATION 已授权但高德/缓存为空 → 清晰空态。均按业务态/空态通过，未伪造数据。

## 3. 结论与下一轮

- 本团队 D1（61/61）与 D2（61/61）在 00:38/00:45 快照通过；与并行 `full_chain_audit`（16/3）的 3 项失败不是同一套脚本，需分别复核。
- 00:38 后工作区继续新增 `V17`（教师事件通知）、通知删除/公告后续等；最终冻结后建议按本团队两份脚本再跑一次（D2→D1），并把日志/退出码/结果同步进 `test-record.md`、`progress.md` 与本目录 README。
- 仍未验证/不得写成通过：真实外部模型、高德真实数据、性能基准、物理打印/PDF、屏幕阅读器/灰度/键盘全程、RES-01/RES-02 人工证据、六个决策门控项。
