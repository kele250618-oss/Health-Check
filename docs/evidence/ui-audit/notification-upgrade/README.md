# 通知中心读侧升级（P0）UI 验收证据（2026-12-27）

## 环境与方法

- 前端：`http://127.0.0.1:5173`（Vite，代理 `18080`）
- 后端：`http://127.0.0.1:18080`（JDK 17，本轮新 jar）
- 数据库：`127.0.0.1:3307/health_check`（仅演示库；验收数据用完已清理）
- 浏览器：本机 Edge 无头 + Playwright Core；脚本 `tests/e2e/notifications_upgrade.mjs`
- 视口：1440×900、390×844；两视口均以 fresh seed 跑完完整流程
- 数据夹具：`seed-notify-ui.sql` 给 `student_a` 增加 12 条“通知验收”通知（4 类各 3 条，偶数序号已读、奇数未读）；叠加原有 2 条已读，合计 14 条，全局未读 6 条。两轮验收之间重新播种；验收结束已删除该批数据，`student_a` 恢复 2 条已读通知。

## 复核结果

`tests/e2e/notifications_upgrade.mjs` 对每个视口执行 11 个状态并写入 `metrics.json`：

- 首屏全部、未读页签、未读+系统类型、恢复全部、第 2 页、行内标记未读、全部已读、未读筛选空态、清除筛选、错误态、重试恢复
- 两个视口共 **22 个状态快照**，全部 `problems=[]`
- 页面横向溢出：**0**；筛选区溢出：**0**；分页器溢出：**0**
- 真实 JS 异常（`pageerror`）：**0**
- 正常流程浏览器控制台：1 条登录 bootstrap 的预期 `401`；错误态通过 Playwright 主动中断列表请求，额外产生 1 条 `net::ERR_FAILED`；均非 JS 异常
- 390px 下筛选区实际换行（`filterWrapped=true`），1440px 下同行（`false`）
- 未读状态：圆点 + 标题字重 600；通知行、标记未读按钮有 `aria-label`；类型筛选控件有 `aria-label="通知类型"`
- 筛选与计数：初始 `共 14 条 / 未读 6 条（全部通知）`；未读页签 `共 6 条`；未读+系统 `共 1 条`；系统类型（未读筛选清除后）`共 3 条`；筛选切换后全局未读数保持 `6`，未与列表总数混用
- 交互：第 2 页正常请求；标记未读后 `未读 7 条（全部通知）` 且行变未读、未跳转；全部已读后 `未读 0 条`；未读页签空态出现“当前筛选下没有通知”与“清除筛选”；错误态显示重试入口，重试后列表恢复

## 截图

每个状态在两个视口均保存一张整页截图，文件名为 `notifications-{390|1440}-{state}.png`：

`all`、`all-reset`、`unread`、`unread-system`、`page2`、`mark-unread`、`all-read`、`filter-empty`、`cleared`、`error`、`retry`。

## 复跑方式

```powershell
# 1) 播种（演示库；仅验收使用）
Start-Process -FilePath 'D:\MySQL\MySQL Server 8.0\bin\mysql.exe' `
  -ArgumentList @('--default-character-set=utf8mb4','--user=root','--host=127.0.0.1','--port=3307','health_check') `
  -RedirectStandardInput 'docs\evidence\ui-audit\notification-upgrade\seed-notify-ui.sql' -NoNewWindow -Wait

# 2) 跑 390x844，再重新播种后跑 1440x900
node tests/e2e/notifications_upgrade.mjs 390
# （重新执行第 1 步播种）
node tests/e2e/notifications_upgrade.mjs 1440

# 3) 清理验收数据
& 'D:\MySQL\MySQL Server 8.0\bin\mysql.exe' --default-character-set=utf8mb4 `
  --user=root --host=127.0.0.1 --port=3307 health_check `
  -e "DELETE FROM notifications WHERE title LIKE '通知验收 %';"
```

`metrics.json` 保存逐状态测量；`seed-notify-ui.sql` 为本轮验收夹具。
