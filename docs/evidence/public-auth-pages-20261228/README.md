# 公开认证相关页面优化证据（2026-12-28）

对应 `docs/progress.md` 第 118 节。验证脚本：`tests/e2e/_public_auth_pages_verify.mjs`（日志 `verify.log`、结果 `results.json`）。

## 改动摘要

- `frontend/src/views/LoginView.vue`：新增密码区 Caps Lock 提示（`role=status`、`aria-live=polite`，仅聚焦且大写锁定时显示，`min-height` 预留不挤动布局）、密码下右侧「忘记密码？」→ `/forgot-password`、主按钮下「没有账号？查看账号开通说明」→ `/register`、头部「请使用管理员或院系分配的账号登录」；演示账号为空且非 loading/error 时整块隐藏（含分隔线与空态文案）；保留全部既有提交/演示/错误逻辑与类名。
- `frontend/src/views/AccountOpenView.vue`（新增，`/register`，name `account-open`）：账号开通说明（不开放自助注册、按学生/教师/管理员说明、初始密码安全与个人中心改密说明），无表单/接口。
- `frontend/src/views/ForgotPasswordView.vue`（新增，`/forgot-password`，name `forgot-password`）：忘记密码指引（未启用短信/邮箱自助找回、5 步有序列表），无假输入框/发送按钮/接口。
- `frontend/src/router/index.ts`：在 `/login` 后新增两条 `public: true` 路由。
- 测试：`LoginView.test.ts`（新增 3 项、补强错误保留账号断言）、`PublicAuthPages.test.ts`（新增 3 项）、`router.test.ts`（新增 1 项公开路由/标题断言）。

## 自动化

- `cd frontend && pnpm test`：**48 文件 / 305 项通过**
- `pnpm typecheck`：退出码 0
- `pnpm build`：成功（12.91s，含 `vue-tsc --noEmit`）

## 浏览器实测（Edge 无头，真实 5173；`_public_auth_pages_verify.mjs` 47/47 通过，console error 0）

| 场景 | 实测结果 |
| --- | --- |
| `/login` 1440 浅色 | 头部登录说明、忘记密码（`/forgot-password`）、账号开通入口（`/register`）存在；无“立即注册/记住我”；账号/密码 `autocomplete` 与 `show-password` 保留；演示账号 6 张卡片正常 |
| Caps Lock | 聚焦密码框 + 合成 `keydown` 报告 `CapsLock=true`：`.caps-hint` 显示「大写锁定已开启」，`display:block`、`width:84px`、`role=status`、`aria-live=polite`；失焦后文本为空且 `display:none`；主按钮 `y` 前后均 `372.75`（不挤动布局） |
| 空演示账号（route 返回 `[]`） | `.login-divider` 0 个、`.demo-accounts` 0 个，无“开发环境演示账号/当前环境未开放演示账号”；登录表单与公开入口仍正常（截图 `after-login-empty-demo-1440.png`） |
| `/register` 未登录直达 1440 | 路径 `/register`、标题 `账号开通说明 · FitInsight`、`h1`=账号开通说明、`main[aria-labelledby=account-open-title]`；包含不开放注册、CSV 导入、三角色说明、初始密码安全与个人中心改密文字；无 form/input/button；链接 返回登录(`/login`)、忘记密码(`/forgot-password`)、品牌 Logo(`/login`)；无横向溢出 |
| `/forgot-password` | 从 `/register` 链接与直达均可访问；标题 `忘记密码 · FitInsight`、`h1`=忘记密码；`ol.guide-steps > li` 共 5 项且文本完整；无 form/input/button，无“发送验证码/发送重置链接”；链接 返回登录(`/login`)、账号开通说明(`/register`)；无横向溢出 |
| 键盘焦点 | 公开页 Tab 依次聚焦品牌链接、返回登录、账号开通说明；后两者 `outline: 2px solid`。登录页 `.auth-link:focus-visible` 规则实测为 `2px solid var(--color-primary)` |
| 登录提交流程 | 点击演示卡片填入 `student_a` 与密码 → 点击登录 → 到达 `/student`；控制台无错误 |
| 390×844 移动端 | `/login`、`/register`、`/forgot-password` 横向溢出均为 0；登录页演示卡片单列堆叠（首两张 `y=532 / 628.2`、宽 320） |
| 1440 深色 | 三个页面 `html.dark` 生效、页面底色 `rgb(16, 18, 17)`、无横向溢出、无 console error |

## 未实测 / 边界

- 未修改后端、数据库、接口、认证 store、CSRF、Session、SecurityConfig；未新增真实注册/找回密码/验证码能力。
- 未运行依赖“空库 + seed”的完整 E2E（未重置演示库）；登录页 e2e 既有断言依赖的文案（FitInsight、功能定位、开发环境演示账号）均保留。
- Caps Lock 已在真实浏览器用 `KeyboardEvent.getModifierState` 合成事件验证，但未在真实物理 Caps Lock 键盘/移动输入法下验证；未测 Firefox/Safari、屏幕阅读器实际播报与真实移动设备。
