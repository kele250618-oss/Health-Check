# 用户登录页改版前后对比截图（2026-12-30 21:00）

## 背景与当前状态

- 用户反馈 2026-12-30 18:30 的登录页 UI/UX 改版不理想，要求恢复旧版。
- 已先将以下文件恢复到改版前（`9aa9d58^` / `eb0d3a5`）：
  - `frontend/src/views/LoginView.vue`
  - `frontend/src/components/AuthShell.vue`
  - `frontend/src/views/__tests__/LoginView.test.ts`
- 用户看对比截图后确认保留旧版；本次回退与对比证据已随 2026-12-30 的提交上传云端。
- 新版文件备份：`_work/login-redesign-20261230-backup/`（不纳入 Git）。
- 回退后实跑：`npm run typecheck` exit 0；`npm test` **88 文件 / 742 项通过**；`npm run build` exit 0。

## 图片说明

- **左 / before：改版前旧版**（18:30 前版本，当前工作区已恢复）
  - 采集时间：2026-12-30 21:00（Asia/Shanghai）
  - 环境：真实前端 `http://127.0.0.1:5173`、后端 `http://127.0.0.1:18080`、Edge headless；真实演示账号加载成功（6 个 `.account`），无 pageerror、无横向溢出。
  - 视口：1366×768（浅/深）、1920×1080（浅）、390×844（浅，整页 1214px 高）。
- **右 / after：改版后新版**
  - 直接取自改版验收证据 [login-redesign-20261230](../login-redesign-20261230/README.md)（18:34 采集，同一环境/视口；1366/1920 无页面滚动，390 整页 1108px 高）。

| 对比图 | before 原图 | after 原图 | 视口/主题 |
| --- | --- | --- | --- |
| [compare-1366x768-light.png](compare-1366x768-light.png) | [before-1366x768-light.png](before-1366x768-light.png) | [after-1366x768-light.png](after-1366x768-light.png) | 1366×768 浅色 |
| [compare-1920x1080-light.png](compare-1920x1080-light.png) | [before-1920x1080-light.png](before-1920x1080-light.png) | [after-1920x1080-light.png](after-1920x1080-light.png) | 1920×1080 浅色 |
| [compare-1366x768-dark.png](compare-1366x768-dark.png) | [before-1366x768-dark.png](before-1366x768-dark.png) | [after-1366x768-dark.png](after-1366x768-dark.png) | 1366×768 深色 |
| [compare-390x844-light.png](compare-390x844-light.png) | [before-390x844-light.png](before-390x844-light.png) | [after-390x844-light.png](after-390x844-light.png) | 390×844 浅色整页 |

## 说明

- 左侧为本次重新采集的旧版真实页面，右侧为 18:34 保存的新版验收截图；两者并非同一次浏览器会话，但使用相同 Edge/Playwright 条件与演示数据。
- 采集脚本为临时脚本（`_work/login_revert_capture.mjs`、`_work/login_revert_compose.py`，不纳入 Git）。
- 仅用于用户对比决策；确认是否保留旧版后，再决定提交/推送或继续恢复更早版本。
