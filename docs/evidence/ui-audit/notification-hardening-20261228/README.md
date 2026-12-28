# 通知硬化 UI 验收：时间窗 DND 与渠道偏好（2026-12-28）

环境：前端 `http://127.0.0.1:5173` 代理后端 `http://127.0.0.1:18080`（V22、隔离构建 JAR），开发库 `health_check`；无头 Edge + Playwright Core，390×844 / 1440×900。  
脚本：[`tests/e2e/notification_hardening_flow.mjs`](../../../../tests/e2e/notification_hardening_flow.mjs)。

## 流程

使用临时账号 `notify_hardening_student`（补齐班级与成长同意）：

1. 打开 `/notifications` → 「通知偏好」；开启免打扰，填写开始 `22:00`、结束 `08:00`，界面提示跨午夜。
2. 开启「邮件」渠道开关；界面同时展示「暂未接入发送服务：开关仅保存偏好，不会实际发送消息」。
3. 保存并刷新页面，重新打开偏好对话框；确认免打扰开关、时间 `22:00`/`08:00`、邮件渠道偏好均已持久化，且外部渠道仍有「未接入」提示。
4. 两个视口各截图 `hardening-{width}-edited.png`、`hardening-{width}-persisted.png`。

## 结果

- 两视口页面横向溢出 0、真实 JS 异常 0；控制台仅登录 bootstrap 预期 401。
- 时间窗、DND、渠道偏好保存/刷新持久化均通过；外部渠道只保存偏好，不产生真实发送。
- 验收后已删除临时账号、其偏好/通知/同意/成员/测试审计，开发库无残留测试账号。
