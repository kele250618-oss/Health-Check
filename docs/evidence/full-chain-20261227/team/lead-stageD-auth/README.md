# 阶段 D1 认证/账户/通知/导入导出：本轮实际运行记录（lead）

> 后续更新：2026-12-28 00:46 并行团队按同一脚本（T-21 改为清 Cookie 后刷新通知页、E-02/S-02 文案、Z-02 限定历史证据）复跑，得到 **61/61 PASS**；最终结果以本目录 `result-20261227164619.json`、`run-20261227164619.log` 及 `team/D-results-final.md` 为准。下文 60/61 是 lead 00:37 的较早运行记录。

- 运行时间：2026-12-28 00:37～00:38（Asia/Shanghai）
- 环境：前端 `http://127.0.0.1:5177`（重写代理 → 5176 preview），后端 `18081`（`.runtime/chain-backend-src` fat jar，当前 V16 源码快照），DB `health_check_chain_final`（seed + browser_flow + growth_flow + 本轮临时数据）
- 脚本：`tests/e2e/fullchain_auth_flow.mjs` 的**运行副本**（运行后已删除；原脚本未改）
- 结果：**60 PASS / 1 FAIL / 0 SKIP（共 61 项）**
- 唯一 FAIL：`Z-02 旧证据无覆盖`。运行期间并行会话改写了 `docs/evidence/ui-audit/fix-2026-12-27-followup/*.json`，该失败不是本脚本写入所致，也不是产品功能失败。
- 结果文件：`result-20261227163704.json`、`run-20261227163704.log`；截图 39 张；下载 1 个；`EVIDENCE_DIR` 置于 `team/` 下避免 Z-02 将本目录产出计为旧证据。

## 运行副本的测试适配（未改产品代码）

1. T-21 前补 `loginUI(page, TEMP_LOGIN, TEMP_INITIAL_PASSWORD)`：`T-20` 的开放重定向用例以退出登录收尾，原脚本未重新登录，导致 T-21 等待通知请求超时并连带 T-22 失败。
2. E-02 / S-02 的“所需角色”文案按当前 403 页面实际显示“系统管理员”断言（原脚本硬编码“管理员”）。
3. 运行副本将证据目录设为 `team/lead-stageD-auth/`、日志写 `.runtime/lead-stageD-auth.log`。

## 通过的关键能力

匿名 401 / 登录回跳矩阵 / 开放重定向防护；三角色越权 403（页面 + API）；账号 CSV 预检不写库 → 导入 → 临时账号登录；/account 显示名保存与顶栏同步、当前密码错误 422、改密 204 → 旧密码失效 → 新密码登录 → 改回初始口令；改密后旧会话 401 `SESSION_REVOKED`；通知铃铛/公告弹层/详情标记已读/全部已读/筛选/分页/标记未读/初始未读恢复/跨用户隔离；国标样例导出真实下载（BOM/表头/行数/内容一致）；停用账号登录拒绝 `ACCOUNT_DISABLED`；审计 `USER_IMPORT`/`NATIONAL_EXPORT`/`USER_DISPLAY_NAME_UPDATE`/`USER_PASSWORD_CHANGE` 无明文口令/哈希；无未预期 pageerror/console error（Z-01 通过）。

> 时序边界：这是 00:37 的 V16 快照；之后并行会话继续加入 V17 等改动，本记录不写成最终冻结。
