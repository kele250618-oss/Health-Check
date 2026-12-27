# lead-stageD-audit-rerun：`full_chain_audit.mjs` 修复后重跑记录

> 时点：2026-12-28 00:49～00:52（Asia/Shanghai）
> 运行方式：当前后端 fat jar（`backend/target/health-check-backend-1.0.0.jar`，00:43 构建）在隔离链环境尝试启动 18081/5176/5177；`HC_FRONTEND=http://127.0.0.1:5177`；`AUDIT_OUT=docs/evidence/full-chain-20261227/team/lead-stageD-audit-rerun`。
> 证据：本目录 `audit-results.json`、`shots/`、`downloads/`；运行日志 `.runtime/audit-rerun/audit-rerun.log`。
> 说明：运行窗口与并行会话的 18081/5176/5177 启动窗口重叠，链库状态与夹具受此前 D1/D2 及并行会话影响；本记录不把本轮写成 19/19 通过，也不替代干净冻结环境的最终重跑。

## 1. 本轮结果

`total=19 / pass=16 / fail=2 / skip=1`

| 步骤 | 结果 | 说明 |
|---|---|---|
| P0-05 通知弹层/通知中心 | **PASS** | 修复后弹层 2 条与接口一致；单条已读/全部已读/标记未读、未读页签/类型筛选、跨用户隔离均通过（≥11 条分页夹具仍 SKIP，属脚本允许范围） |
| P1-03b 训练模板教师 UI 驳回/下架 | **PASS** | 教师 UI 通过 A/驳回 B；用 `status=REJECTED` 读取已驳回模板成功，审核意见回写；后端已允许 REJECTED 筛选 |
| P1-06 GB_2014 学生乙等级带 | **PASS** | 本轮新建真实 GB_2014 批次 #3 / test #6 发布；学生首页显示总分/等级带/当前等级高亮/差距提示；`scope.innerText` 在 page 分支的调用错误已修复 |
| P1-04 计划调整审核 | FAIL | `读取当前计划失败：HTTP 403`；本轮运行窗口与并行会话的 18081/5176/5177 服务重叠，403 根因待干净链库复核（不写成通过，也不据此判定为 P0-05/P1-03b/P1-06 回归） |
| P1-04b 调整教师 UI | SKIP | 缺少待审核调整夹具（P1-04 未成功提交） |
| P2-02 审计日志核对 | FAIL | 搜索「审核调整申请」未命中，由 P1-04/P1-04b 未产生对应审计级联导致 |
| 其余 13 项 | PASS | 无未预期 console error/pageerror、无未预期 404/5xx；临时账号已停用、通知/导出等有清理说明 |

## 2. 已实施的修复

- `tests/e2e/full_chain_audit.mjs`
  - P0-05：打开公告弹层后先等待 `.notice-row` 渲染，再计数，消除 loading 时序导致的“接口 2 / DOM 0”假失败。
  - P1-06：`scope === page` 时改用 `page.locator('body').innerText()`，修复 `page.innerText: selector: expected string, got undefined`。
- `backend/src/main/java/com/healthcheck/growth/service/GrowthTemplateService.java`
  - `GET /growth/{teacher,admin}/templates?status=REJECTED` 纳入允许值（与教师端“已驳回”筛选项一致）；未知状态仍 422。
  - 编译 `mvn -DskipTests compile` 退出码 0；在 18080 当前 jar 上实测 `status=REJECTED` 返回 200、`status=UNKNOWN` 返回 422。
- `tests/e2e/fullchain_auth_flow.mjs`
  - T-21：T-20 退出后先重新登录再清 Cookie；配合刷新受保护页触发任意受保护 API 401，T-22 级联失败消除。D1 另跑 61/61 通过（见 `../lead-stageD-auth/` 与 `stageD-auth-rerun2.log`）。

## 3. 结论与下一轮

- 上一轮 `full_chain_audit` 的 3 个失败（P0-05 / P1-03b / P1-06）在本轮均已验证为 PASS。
- 本轮剩余 2 FAIL + 1 SKIP 为链库夹具状态/并行服务重叠所致（P1-04 403 → P1-04b 缺夹具 → P2-02 缺审计动作）；需在干净链库（含 `student_a` ACTIVE 计划 + SCHEDULED 课次、无并行服务占用）重跑，方能给出 19/19 的最终结论。
- 未修改旧证据、未提交、未清库；链库临时账号已停用，GB 夹具按脚本设计保留。
