# P-01 登录 / 注册 / 忘记密码可访问性补强 · 实机证据

> 执行：lead，2026-12-30 12:28～12:29（Asia/Shanghai）  
> 对应计划：[全站功能页需求分析与完善方案_2026-12-30.md](../../全站功能页需求分析与完善方案_2026-12-30.md) §4.3.5 **P-01**（只补缺，不重做视觉）。  
> 环境：本机 5173 前端 + 18080 后端（真实 `/api/v1/auth/csrf`、公开配置与登录接口；**未提交注册、未发送验证码**）；Edge headless 1440×900/390×844；脚本 [lead-p01-browser-check.cjs](lead-p01-browser-check.cjs)。

## 1. 本次补齐（缺口 → 实现）

| P-01 子项 | 原状 | 本次处理 |
| --- | --- | --- |
| ② 注册页密码规则清单 + `aria-live` | 仅在 placeholder 提示“8~72 位密码”，输入前无规则清单、无实时状态 | 在密码输入区前新增 `#register-password-rules` 规则清单（8～72 位、两次输入一致，口径与后端 `RegisterRequest` `@Size(min=8,max=72)` 及“两次一致”一致，不新增复杂度要求）；`role="status" aria-live="polite"` 随输入实时更新“请输入密码 / 长度不足 / 请再次输入 / 不一致 / 符合要求”；密码与确认密码框通过 `aria-describedby` 关联规则 |
| ③ 字段错误就近显示 + `aria-describedby` + 聚焦首个错误 | 只有表单顶部单条 `.register-error`，字段旁无错误、无焦点移动 | 注册页改为字段级错误：每个字段输入框带 `aria-invalid`、`aria-describedby="register-<field>-error"`，字段下方就近显示错误；提交失败聚焦首个错误字段（等待渲染后 `focus()`）；后端 422 `fieldErrors` 也映射到对应字段并聚焦；输入时清除该字段错误（顶部仍保留首条汇总，兼容原断言） |
| ③（登录/忘记密码） | 错误仅在顶部提示，未关联输入、不移动焦点 | 登录页：错误框 `id="login-error"`，账号/密码输入框 `aria-invalid` + `aria-describedby="login-error"`，本地校验或后端 401/422 失败后聚焦首个错误字段；忘记密码：`#reset-error` 与输入框关联，本地校验失败/后端 422 聚焦 `identifier/code/newPassword/confirmPassword`；验证码发送成功切到第二步后自动聚焦验证码输入框 |
| ① 三页互链 | 已满足 | 已核对：登录 ↔ 注册 ↔ 忘记密码均互链，未改文案 |
| ④ 验证码倒计时/禁用/失败恢复 | 已满足 | 已核对：发送后 60 秒冷却、倒计时结束恢复“重新发送验证码”、`loading` 禁用与失败恢复保留，未改逻辑 |
| ⑤ 密码显示切换 | 已满足 | 已核对：登录页 `show-password` 与大写锁定提示保留，未改安全策略 |
| ⑥ 不记录密钥 | 已满足 | 未新增任何 console/存储输出；验证码仍在演示环境仅由后端日志提示 |

改动文件：`frontend/src/views/AccountOpenView.vue`、`frontend/src/views/ForgotPasswordView.vue`、`frontend/src/views/LoginView.vue`、`frontend/src/views/__tests__/PublicAuthPages.test.ts`、`frontend/src/views/__tests__/LoginView.test.ts`。未改后端/接口/迁移/视觉结构。

## 2. 验证（实跑）

| 项目 | 结果 | 证据 |
| --- | --- | --- |
| 定向测试 | `PublicAuthPages.test.ts` **9/9**（新增 3 项：注册密码规则与 aria-live、注册字段错误/焦点、忘记密码焦点/aria）、`LoginView.test.ts` **13/13**；2 文件 **22/22** | `.runtime/lead-p01-targeted.log` |
| 前端全量 | **66 文件 / 534 项通过** | `.runtime/lead-p01-fulltest.log` |
| 前端 typecheck / build | 退出码 0；build `built in 11.01s` | `.runtime/lead-p01-typecheck.log`、`.runtime/lead-p01-build.log` |
| 真实浏览器 | `node .runtime/lead-p01-browser-check.cjs` → **15/15 checks PASS**（注册规则/aria-live/描述关联、空提交字段错误与聚焦、规则实时状态、登录/忘记密码错误关联与聚焦、390 无横向溢出、无 pageerror/console error） | [results.json](results.json)、5 张截图、脚本 |

截图：[01-register-rules-1440.png](01-register-rules-1440.png) · [02-register-field-error-1440.png](02-register-field-error-1440.png) · [03-register-rules-390.png](03-register-rules-390.png) · [04-login-error-focus-1440.png](04-login-error-focus-1440.png) · [05-forgot-error-focus-390.png](05-forgot-error-focus-390.png)

## 3. 边界

- 浏览器检查只触发本地校验（空提交/短密码/短验证码），未实际提交注册或发送验证码，因此未在真实后端验证 422 `fieldErrors` 的字段映射（由代码路径与单测/既有后端测试覆盖）。
- 未做真实读屏（NVDA/VoiceOver）、200% 缩放、高对比度、Firefox/Safari 与真机；未运行 axe。
- 未改后端、Flyway、其它页面；未提交/推送。
