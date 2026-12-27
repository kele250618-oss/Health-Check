# 通知删除 UI 验收（2026-12-28）

- 环境：前端 `http://127.0.0.1:5173` 代理后端 `http://127.0.0.1:18080`，开发库 `health_check`；无头 Edge + Playwright Core。
- 账号：`student_a`。
- 脚本：[`tests/e2e/notification_delete_flow.mjs`](../../../../tests/e2e/notification_delete_flow.mjs)。

## 流程与结果

预置「删除验收通知-390」「删除验收通知-1440」两条未读通知后，分别在 390×844、1440×900 下：

1. 打开 `/notifications`，确认通知行存在，截图 `delete-{width}-before.png`。
2. 点击该行「删除」，在确认框确认，等待行消失，截图 `delete-{width}-after.png`。
3. 列表计数变化：390 视口「共 4 条 / 未读 2 条」→「共 3 条 / 未读 1 条」；1440 视口「共 3 条 / 未读 1 条」→「共 2 条 / 未读 0 条」。
4. 两视口页面横向溢出 0、真实 JS 异常 0；控制台仅登录 bootstrap 预期 401。

验收后已从开发库删除这两条测试通知；学生原有通知保持为 2 条。删除为本人软删除，不提供管理员代删，当前不提供恢复入口；数据库保留 `deleted_at` 供接收记录与后续审计使用。
