# 管理端系统公告 UI 验收（2026-12-28）

- 环境：前端 `http://127.0.0.1:5173`（Vite）代理后端 `http://127.0.0.1:18080`（V16），开发库 `health_check`；无头 Edge + Playwright Core，1440×900。
- 账号：`admin`。
- 脚本：[`tests/e2e/admin_announcements_flow.mjs`](../../../../tests/e2e/admin_announcements_flow.mjs)。

## 流程

1. 打开 `/admin/announcements`，空态截图 `empty-1440.png`。
2. 新建公告草稿（标题「系统公告验收」、正文、站内链接 `/student`），截图 `draft-1440.png`。
3. 发布并确认群发，状态变为「已发布」，截图 `published-1440.png`。
4. 编辑已发布公告的正文并保存，截图 `edited-1440.png`。
5. 撤回公告，状态变为「已撤回」，截图 `revoked-1440.png`。

## 结果

- 页面横向溢出 `0`；真实 JS 异常 `0`；浏览器控制台仅 1 条登录 bootstrap 预期 `401`。
- 公告发布/撤回由后端集成测试与页面组件测试覆盖；验收后在开发库清理了该公告的投递通知、公告记录和对应公告审计，未留下测试公告。
- 不支持定时发布、按角色/班级定向、公告物理删除或撤回后恢复；发布对象为发布时的所有启用账号（含管理员）。
