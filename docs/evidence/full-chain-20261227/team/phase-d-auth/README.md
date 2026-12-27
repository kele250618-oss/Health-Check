# 全链路阶段 D1 证据目录：认证/会话/账户/通知/导入导出

> 状态：**待 Lead GO 后执行**（截至 2026-12-28 00:20 尚未运行浏览器、尚未写入任何结果；本文件先记录脚本/证据契约，执行后在此补实际结果）。
> 负责人：fullchain-auth（task-14）；脚本：`tests/e2e/fullchain_auth_flow.mjs`（新增，未改旧 E2E）。
> 执行前准备与风险/环境快照：`.runtime/full-chain/phase-d-auth-prep.md`。

## 1. 运行前提（详见 prep 文档 §5）

- 阶段 C2 完成并释放 18089/5173；task-20 静默；D2（只读页面遍历）已先完成。
- `http://127.0.0.1:18080` 必须是用**当前工作区源码**重新打包（fat jar）并重启的后端：含 `AccountController`、`V15__account_credential_version`（`users.credential_version` + `AccountStatusFilter`，改密后旧会话 401 `SESSION_REVOKED`）、通知分页/标记未读、账号导入、国标导出等。
- 开发库 `health_check` 已应用 V15（或按 C1/C2 方案重建）并执行 `scripts/seed_demo_flow.py`；`http://127.0.0.1:5173` 为普通 dev 服务且代理到 18080。
- 无其他 E2E/测试/性能/写库进程；脚本串行独占运行。
- 当前 18080（PID 12116，启动 23:55:17）为旧进程、`health_check` 仅 V14；`backend/target` 存在 1.18MB thin jar（不可直接运行）——GO 前必须先处理。

## 2. 运行命令

```powershell
cd "C:\Users\ASUS\Desktop\Health Check\tests\e2e"
$env:HC_FRONTEND = 'http://127.0.0.1:5173'
& 'C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' .\fullchain_auth_flow.mjs
```

可选：`HC_EVIDENCE_DIR`（默认本目录）、`EDGE_PATH`、`HC_HEADED=1`。脚本退出码：0=无 FAIL（可有 SKIP）；1=存在 FAIL；2=结果写入失败。

## 3. 预期产物（执行后生成/更新）

| 文件 | 说明 |
| --- | --- |
| `run-<RUN_ID>.log` / `run.log` | 逐步 PASS/FAIL/SKIP、关键契约与清理日志（不打印口令/Cookie/Token） |
| `result-<RUN_ID>.json` / `result.json` | 61 项检查明细、环境/浏览器、residue、export 元数据、diagnostics（预期内 401/403/422 控制台日志、未预期 error、pageerror）、截图/下载/日志清单 |
| `screenshots/*.png` | 登录/403/个人中心/公告弹层与详情/通知中心/导入预览与创建/国标导出弹窗/停用等关键状态；失败项另存 `fail-<ID>-*.png` |
| `downloads/national-export-batch-<id>-<yyyyMMdd-HHmm>.csv` | 国标样例导出真实下载（BOM/CRLF；与接口 csv 一致） |

## 4. 覆盖（61 项，详见 prep 文档 §2）

- A 匿名/登录页（4）：401、登录回跳、空/短本地校验、错误口令。
- P 预检（3）：管理员登录；当前后端契约（`/me/profile`、`/me/password`、通知分页）；当前前端（账户入口/个人中心/公告弹层）。
- M 导入导出（4）：CSV preview 不写库 → confirm 创建 1/跳过 3 → 列表/API；国标导出样例口径/告警 → 真实下载 BOM/表头/行数/内容。
- T 临时账号（25）：显示名校验/422/成功/trim/持久化/恢复；密码必填/长度/不一致/当前错/新旧同/204 成功 → 登出 → 旧密码失效 → 新密码登录 → 改回初始口令；**改密前第二会话 → 改密后 401 `SESSION_REVOKED`**；账户菜单“切换账号”→ `/login?switched=1` + 提示 + 重新登录；退出；合法/非法回跳、开放重定向防护、会话失效 401 回跳。
- E 教师（5）、S/N 学生角色+通知（14：铃铛、弹层、详情不自动已读、标记已读同步、焦点回铃铛、通知中心列表/未读筛选/全部已读/清除筛选、幂等、未读集合精确恢复、退出）。
- C 清理/审计（4）：管理员 UI 停用临时账号；停用账号登录 401 `ACCOUNT_DISABLED`；审计 `USER_IMPORT/NATIONAL_EXPORT/USER_DISPLAY_NAME_UPDATE/USER_PASSWORD_CHANGE` 且无明文口令/哈希；管理员退出。
- Z 全局（2）：无 pageerror/未预期 console error；`docs/evidence` 非 `team/` 区域前后快照一致（仅保证 D1 运行期间不改旧证据）。

## 5. 数据副作用与清理（摘要）

- 临时账号：每次运行导入创建 1 个随机 `e2e_d1_<base36>`（STUDENT/FEMALE/UG2，初始口令 `Import@1234`）；显示名改后恢复 `D1认证临时账号`；口令改 `NewPass!2026` 后改回 `Import@1234`；最后由管理员 UI 停用 + 独立兜底；**无删除 API，停用账号为已知残留**（`result.json.residue.tempAccount` 记录 login/id/disabled/passwordState）。
- 通知：只对选定演示学生（优先 `student_a`）切换已读/未读；不新增/删除；N-08 按初始未读集合精确恢复并核对 `unread-count`/总数；若初始未读=0，会有一条初始已读通知的 `read_at` 被刷新（仍为已读），见 `residue.notifications.note`。
- 不创建/修改批次、成绩、报告、免测、模板、调整；不调用真实模型/高德；不写密钥。
- 审计日志为追加式预期残留；C-02 断言审计无明文口令/哈希。
- 仅写本目录；旧 E2E/源码/迁移/文档不改；Z-02 对 `docs/evidence` 非 team 区域做运行前后快照。
- 注意：C1 的 `browser_flow`/`growth_flow` 运行已在此前覆盖 `docs/evidence` 根下旧截图（见 prep §7.5），非 D1 所为；D1 无法回溯证明“整轮旧证据无覆盖”。

## 6. 实际结果（待 GO 后填写）

- 运行时间 / 环境（jar 大小与 mtime、进程 PID、DB Flyway 版本、5173 代理目标）：
- 结果统计（PASS/FAIL/SKIP）：
- 逐项结果与失败定位：
- 临时账号残留/清理、通知恢复、旧证据快照：
- 未验证/待确认项：
- 证据文件清单：
