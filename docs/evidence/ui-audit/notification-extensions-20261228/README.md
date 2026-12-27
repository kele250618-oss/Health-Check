# 通知中心后续扩展 UI 验收（2026-12-28）

环境：前端 `http://127.0.0.1:5173` 代理后端 `http://127.0.0.1:18080`（V20），开发库 `health_check`；无头 Edge + Playwright Core。  
脚本：

- [notification_archive_restore_flow.mjs](../../../../tests/e2e/notification_archive_restore_flow.mjs)
- [announcement_lifecycle_flow.mjs](../../../../tests/e2e/announcement_lifecycle_flow.mjs)
- [teacher_review_notification_flow.mjs](../../../../tests/e2e/teacher_review_notification_flow.mjs)

## 1. 用户归档/恢复

预置「归档恢复验收通知-390 / -1440」后，分别在 390×844 与 1440×900：

1. `student_a` 打开 `/notifications`，删除未读通知；
2. 切到「已归档」页签，确认可只显示恢复按钮；
3. 点击「恢复」，返回「全部」页签确认通知重新出现。

截图：`archive-{390,1440}-active.png`、`archive-{390,1440}-archived.png`、`archive-{390,1440}-restored.png`。  
两视口页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 预期 401；验收后清理测试通知。

## 2. 管理端公告草稿删除与撤回恢复

`admin` 在 `/admin/announcements` 实际完成：

1. 新建草稿「公告草稿删除验收」→ 点击「删除」→ 确认 → 行消失；
2. 新建草稿「公告恢复验收」→ 发布 → 撤回 → 恢复 → 回到「已发布」。

截图：`announcement-draft-deleted-1440.png`、`announcement-restored-1440.png`。  
页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 预期 401；验收后清理测试公告、投递通知和公告审计。

## 3. 周报待复核教师事件

预置 `teacher1` 的 `GROWTH_REVIEW_SUBMITTED` 通知「训练周报待复核（验收）」后，在 390×844 / 1440×900 打开 `/notifications`，确认行内类型标签为「周报待复核」且保留链接 `/teacher/growth/reviews`。

截图：`teacher-review-390.png`、`teacher-review-1440.png`。  
两视口页面横向溢出 0、真实 JS 异常 0，控制台仅登录 bootstrap 预期 401；验收后清理测试通知。
