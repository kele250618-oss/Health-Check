# 通知偏好/免打扰与 SSE 实时未读 UI 验收（2026-12-28）

环境：前端 `http://127.0.0.1:5173` 代理后端 `http://127.0.0.1:18080`（V21），开发库 `health_check`；无头 Edge + Playwright Core。  
脚本：

- [notification_preferences_flow.mjs](../../../../tests/e2e/notification_preferences_flow.mjs)
- [notification_sse_flow.mjs](../../../../tests/e2e/notification_sse_flow.mjs)

## 1. 通知偏好/免打扰

临时学生账号 `notify_pref_student`（密码与 `student_a` 相同）在 `/notifications`：

1. 打开「通知偏好」对话框，显示免打扰、6 个可选通知类型和强制通知清单；
2. 开启免打扰并保存，刷新后重新打开，确认免打扰状态持久化；
3. 关闭免打扰、关闭「成绩发布」并保存，刷新后确认「成绩发布」开关仍为关闭。

截图：`preferences-{390,1440}-open.png`、`-dnd.png`、`-persisted-dnd.png`、`-type-off.png`。  
两视口页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 预期 401。

## 2. SSE 实时未读

临时学生账号 `notify_sse_student`（外部 SQL 预置 2 条未读通知并补齐班级/成长同意）在两个浏览器会话中打开 `/notifications`：

- 页面 A 初始顶栏 `aria-label` 为「打开公告，2 条未读」；
- 页面 B 点击「全部已读」后，页面 A 在约 **40 ms** 内收到 SSE 的 `unread` 事件并更新为「打开公告」，未等待 60s 轮询；
- 截图：`sse-page-a-before-1440.png`、`sse-page-a-after-1440.png`。

页面无真实 JS 异常；控制台仅登录 bootstrap 预期 401（两个会话各一条）。  
验收后删除临时账号、其通知/偏好/同意/成员和测试审计，未留下测试数据。
