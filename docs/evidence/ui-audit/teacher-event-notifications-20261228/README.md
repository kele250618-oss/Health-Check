# 教师侧事件通知 UI 验收（2026-12-28）

- 环境：前端 `http://127.0.0.1:5173` 代理后端 `http://127.0.0.1:18080`（V17），开发库 `health_check`；无头 Edge + Playwright Core。
- 账号：`teacher1`。
- 脚本：[`tests/e2e/teacher_event_notifications_flow.mjs`](../../../../tests/e2e/teacher_event_notifications_flow.mjs)。

## 流程与结果

预置三条带「（验收）」后缀的通知（类型 `EXEMPTION_SUBMITTED`、`GROWTH_ADJUSTMENT_REQUESTED`、`GROWTH_RESUME_REQUESTED`）后：

1. 1440×900、390×844 打开 `/notifications`，核对列表出现三种类型标签「免测申请」「计划调整」「计划恢复」，并分别截图。
2. 1440 下打开类型筛选，选择「免测申请」，服务端筛选后仅剩 1 条，截图 `teacher-events-filtered-1440.png`。
3. 两视口页面横向溢出 0、真实 JS 异常 0；控制台仅登录 bootstrap 预期 401。

验收后已删除三条测试通知；未留下测试通知。教师事件的实际触发（免测提交、训练计划人工调整、恢复申请）由后端集成测试验证；通知只写入班级内已授权且启用的教师，未授权教师不收到。
