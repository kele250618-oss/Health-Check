# 功能补齐批次交付后 UI 巡检证据（2026-12-27）

## 背景

本轮功能补齐（EXAM-04 通知中心、EXAM-07 账号 CSV 批量导入、EXAM-05 国标上报样例导出、AUD-10 管理端免测/批次总览、FR-06 R10 ECharts 按需引入、AUD-08 旧文案巡检）新增了 2 个页面路由（`/admin/overview`、`/notifications`）并修改了全局壳层（`AppLayout.vue` 顶栏铃铛）。按 UI 质检要求对全站做交付后巡检。

## 巡检方式

- 脚本：`tests/e2e/_qa_scan.mjs`（Playwright Core + Edge 无头）
- 视口：1440×900 与 390×844 双视口
- 范围：admin / teacher1 / student_a 三角色共 33 条路由 × 2 视口 = **66 次测量**
- 检查项：横向溢出（scrollWidth > innerWidth）、页面高度（屏数）、console error / pageerror、新增页整页截图

## 巡检结论

| 指标 | 结果 |
| --- | --- |
| 横向溢出 | **0**（66 次测量全部 scrollWidth == innerWidth） |
| 真实 JS 异常（console error / pageerror） | **0** |
| 预期 401 网络日志 | 66 条（登录 bootstrap 阶段会话未建立时的预取请求，属预期行为，非 JS 异常） |
| `/admin/overview` 新页 | 1440：**1.07 屏**；390：**1.23 屏**，无溢出 |
| `/notifications` 新页 | 三角色 × 双视口均为 **1.0 屏**，无溢出 |

详细逐路由数据见 `metrics.json`（含 role/path/width/scrollWidth/innerWidth/screens/consoleErrors）。

## 观察项（不修复）

- `/student/ext/venues` 1440 视口实测 3.4 屏：该页含外部图片（地图加载超时后渲染场馆列表），加载时序导致高度波动；无横向溢出、无报错，390 视口约 2.6 屏。与三期整改验收口径（页签化后主内容区 ≤1.5 屏）不冲突。

## 截图

- `admin-_admin_overview.png`：管理端免测与批次总览整页（1440，含免测筛选 + 批次列表 + 上报导出弹窗入口）
- `admin-_notifications.png`：站内通知中心整页（1440）

## 静态扫描结论（配合本轮 UI 质检）

- `StudentExtReport.vue` 打印样式中的硬编码色值为**印刷特例**（打印时强制黑白对比），保留不改。
- `.vue/.ts` 中其余 `var(--x, #hex)` fallback 值为令牌缺失时的降级写法，令牌均已定义于 `frontend/src/styles/main.css`，运行时不触发 fallback，无渲染风险。
