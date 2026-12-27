# EXAM-03 新界面只读排版复查（390 / 768）

- 日期：2026-12-28
- 视口：390×844、768×1024
- 角色：`student_a`、`teacher1`
- 范围：`StudentHistory` 的「成绩确认与申诉」页签及其申诉弹窗；`TeacherBatch` 的「成绩申诉」页签及其受理/驳回弹窗。
- 方法：
  1. **真实接口**：使用隔离库 `health_check_exam03` 上的 V18 后端（`127.0.0.1:18082`）和当前前端生产构建，浏览器侧代理 `/api/v1` 并保持 Cookie/CSRF；以 `student_a`、`teacher1` 只读查看已有确认/申诉数据。
  2. **长文本压力**：以 mock JSON 替换 `GET /api/v1/me/score-publicity` 与 `GET /api/v1/batches/1/score-appeals`，注入超长批次名与超长申诉理由，再检查卡片、表格和弹窗。
- 未点击确认、提交申诉、撤回、受理、驳回等写操作，未修改业务数据。

## 截图

- 真实接口：`student-appeals-real-390/768.png`、`teacher-appeals-real-390/768.png`
- 长文本压力：`student-appeals-390/768.png`、`student-appeal-dialog-390/768.png`、`teacher-appeals-390/768.png`、`teacher-appeal-dialog-390/768.png`

## 结果

| 检查项 | 390 | 768 |
| --- | --- | --- |
| 真实接口：学生端页面横向溢出 | 0 | 0 |
| 真实接口：学生端卡片数量 / panel `scrollWidth/clientWidth` | 2 / 358 · 358 | 2 / 736 · 736 |
| 真实接口：学生端待处理申诉撤回入口 | 可见 | 可见 |
| 真实接口：教师端页面横向溢出 | 0 | 0 |
| 真实接口：教师端申诉表格操作列 | 190，受理更正/驳回同处一行 | 190，受理更正/驳回同处一行 |
| 长文本：学生端申诉卡片 `scrollWidth/clientWidth` | 356 / 356 | 734 / 734 |
| 长文本：学生端申诉弹窗宽度 / body `scrollWidth/clientWidth` | 366.6 / 335 · 335 | 560 / 528 · 528 |
| 长文本：教师端处理弹窗宽度 / body `scrollWidth/clientWidth` | 366.6 / 335 · 335 | 540 / 508 · 508 |
| 页面 JS 异常（真实接口 + mock） | 0 | 0 |

- 超长批次名、超长申诉理由均能在既有 `overflow-wrap`/卡片与弹窗布局内换行，未发现新的横向溢出或弹窗越界。
- 学生端两个操作按钮在 390 下同处一行；教师端申诉操作列 190px 下“受理更正”和“驳回”同处一行（按钮宽度约 82px / 54px）。
- 本次为排版专项只读检查；已覆盖真实接口的只读加载，未执行确认/申诉/撤回/受理/驳回等写操作。完整状态流转、权限和写操作验收由 EXAM-03 实现记录另行说明。
- 当前工作区前端复验：`vue-tsc --noEmit` 退出码 0；Vitest **43 文件 240 项**通过；Vite build 成功（2432 modules，输出 `.tmp-build/exam03-followup`）。
