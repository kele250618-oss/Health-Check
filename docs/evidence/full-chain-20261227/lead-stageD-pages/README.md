# 阶段 D 页面/功能定向核查：本轮实际运行记录（lead）

> 后续更新：并行团队用 `fullchain_pages_flow.mjs` 在 00:43～00:45 完成更全面的 61 项页面/只读遍历，结果 **61/61 通过**，证据在 `team/lead-stageD-pages/`，详见 `team/D-results-final.md`。本目录的 `full_chain_audit.mjs` 16/19 是更早的独立深测脚本结果，P1-03b/P1-06 仍待该脚本层面复核。

- 运行时间：2026-12-28 00:38～00:39（Asia/Shanghai）
- 环境：前端 `http://127.0.0.1:5177`（重写代理 → 5176 preview），后端 `18081`（`.runtime/chain-backend-src` fat jar，V16 源码快照），DB `health_check_chain_final`
- 脚本：`tests/e2e/full_chain_audit.mjs`（未改脚本；`HC_FRONTEND=5177`、`AUDIT_OUT=lead-stageD-pages`）
- 结果：**16 PASS / 3 FAIL / 0 SKIP（共 19 项）**；无未预期 console/pageerror，无未预期 404/5xx
- 结果文件：`audit-results.json`；截图 20 张；下载 1 个（`national-export-batch-2-20261228-0038.csv`）

## 失败项

1. **P0-05 通知弹层列表数量 0 与接口 2 不一致**：同环境 `fullchain_auth_flow` 的 N-01～N-09 通知弹层/详情/已读/未读恢复全部通过；本项疑似时序/偶发或脚本定位问题，待复核后重跑。
2. **P1-03b 读取已驳回训练模板失败：HTTP 422 不支持的模板状态筛选**：脚本以 `status=REJECTED` 查询已驳回模板；需确认是脚本口径还是当前接口筛选参数缺口。
3. **P1-06 GB 学生页面等级带**：`page.innerText: selector: expected string, got undefined`，为脚本调用参数错误；P1-05 已用真实 API 创建 GB_2014 批次 #3 / test #6 并发布，页面证据待脚本修正后重跑。

## 通过项摘要

登录回跳矩阵、角色 403（页面 + API）、账号 CSV 两阶段导入、临时账号个人中心改密、管理员免测筛选 + 国标样例真实下载、多标签页会话切换/清 Cookie 401、GB_2014/食物库/灰度页签/分析页/个人中心/通知入口、管理端分析导出/打印触发、计划调整教师审核（驳回/通过 + 学生课次 CANCELLED 同步）、GB_2014 真实夹具准备、390×844 关键页无横向溢出、审计日志中文标签与无明文密码。

> 并行补充：00:41～00:43 另一组页面脚本（`tests/e2e/fullchain_pages_flow.mjs`）在 5173/18080 上跑出 61 项中 2 项失败（授权设置文案断言、周报 409），证据在 `team/lead-stageD-pages/`；该结果非本目录脚本。
> 时序边界：本记录为 V16 快照，之后 V17 等改动未复跑。
