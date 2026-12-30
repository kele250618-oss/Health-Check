# SEC-01c 忘记密码与管理员重置密码闭环：需求分析与实现文档

> 快照时间：2026-12-28 21:00（Asia/Shanghai）；基线提交 `a2b806d`；**工作区已有并行未提交实现，本文件为需求/实现/收尾说明，不修改任何业务代码**。
> 关联文档：[需求实现文档](需求实现文档.md) · [全系统构建检查与需求分析](全系统构建检查与需求分析_2026-12-28.md) · [待开发与未完成功能总表](待开发与未完成功能/01_待开发与未完成功能总表.md) · [下一步任务提示词](待开发与未完成功能/03_下一步任务提示词.md)

> **最终状态（2026-12-28 21:36，Asia/Shanghai；不覆盖本文件 21:00 历史快照）**：SEC-01c 已完成实现、验证与文档同步。最终验证：后端定向 11/11、后端全量 **24 个测试类 / 215 项**、`package` 成功；前端定向 66/66、全量 **48 文件 / 316 项**、`typecheck`/`build` 通过；Flyway 在独立 `health_check_test` 上 clean+migrate 至 **V23**。工作区仍未提交（基线 `a2b806d`），未运行完整浏览器 E2E/真实模型/性能。§0 状态表已更新为最终状态；`progress.md` §125、`test-record.md` §82、`api.md` §1.1/§2、`database.md` 已同步。
>
> **2026-12-29 后续需求登记（仅需求文档，暂不实现）**：用户要求把“忘记密码页面内容完善 + 后期按角色区分指引”写入需求文档，不执行代码改动。已在 §7 登记后续增强需求，未修改 `ForgotPasswordView.vue`、测试、后端或数据库；当前线上实现仍为上方 SEC-01c 21:36 版本。
>
> **2026-12-29 20:50 口径变更（V24，已实现、工作区未提交）**：用户随后明确要求开放公开自助注册与短信/邮箱验证码自助找回，已新增 `V24__public_auth_and_roles.sql`、`PublicAuthService` 与 `VerificationCodeDeliveryService`；`/register` 与 `/forgot-password` 已由静态指引页改为真实表单，登录页与个人中心同步更新。**本文件 §0 及 2026-12-28 快照中“不接短信/邮箱自助找回、不做公开注册、两页纯静态”的旧边界已被 V24 覆盖，仅保留为历史设计记录**；管理员重置密码、一次性临时密码与强制首次改密链路保持不变并继续保留在线下/管理员通道。详见 `需求实现文档.md` 顶部 2026-12-29 20:50 条目、`api.md` §1.2。

## 0. 结论与当前状态（先看这里）

**方向已确定**：不接短信/邮箱自助找回，不做公开注册，不做学生在线申请；将现有“忘记密码”说明页与管理员“账号管理”打通，形成：

> 校内线下核验身份 → 管理员重置密码并一次性发放临时密码 → 用户首次登录强制改密 → 旧密码与旧会话失效 → 记录审计

**最终实现与验收状态（2026-12-28 21:36，工作区未提交；基线 `a2b806d`）：**

| 层 | 最终实现（工作区，未提交） | 验证/证据 |
| --- | --- | --- |
| 数据库 | `V23__user_must_change_password.sql`：`users.must_change_password TINYINT(1) NOT NULL DEFAULT 0`（位于 `credential_version` 之后）；不新增表（业务表仍 43 张）；V1～V22 未改 | 独立 `health_check_test` 上 Flyway clean+migrate 至 **V23**（后端全量日志 21:30，`Successfully applied 23 migrations ... now at version v23`）；开发库 `health_check` 当前 V23/43 表 |
| 后端接口/服务 | `POST /api/v1/admin/users/{id}/reset-password`（仅 ADMIN、需 CSRF、无请求体）；`UserPasswordResetResponse`；`UserAdminService.resetPassword` 生成 16 位 `SecureRandom` 临时密码（大写/小写/数字/符号各≥1、排除易混淆、不与登录名相同），仅存 BCrypt；禁止重置自己 422 `CANNOT_RESET_SELF`、停用 422 `USER_DISABLED`、不存在 404、并发 409、非法 id 422；递增 `credential_version`、置 `must_change_password=1`；写 `USER_PASSWORD_RESET` 审计（不含明文/哈希，不发通知，不提供再次查询）；`CurrentUserResponse`/登录/`GET /me` 返回 `mustChangePassword` | `PasswordResetIntegrationTest` **5/5**、`UserPasswordResetIntegrationTest` **6/6**，定向 **11/11**；后端全量 **24 类 / 215 项**，0 失败/错误/跳过，`BUILD SUCCESS`（21:30:47）；`package` 成功（21:30:59） |
| 后端请求门禁 | `AccountStatusFilter`：`credential_version` 不一致且非退出请求 → `401 SESSION_REVOKED` 并销毁会话；`must_change_password=1` 仅放行 `GET /api/v1/me`、`GET /api/v1/auth/csrf`、`PUT /api/v1/me/password`、`DELETE /api/v1/sessions/current`，其余 `403 PASSWORD_CHANGE_REQUIRED`（不清会话）；改密成功清标记、递增版本、旧会话失效；新密码登录恢复正常访问 | 定向测试覆盖旧会话/旧密码失效、白名单、业务读写 403、CSRF、改密后 `GET /me/tests` 200；`AccountIntegrationTest` 8/8 回归 |
| 前端登录/路由 | `CurrentUser.mustChangePassword?`；`auth.mustChangePassword` getter；`LoginView` 登录成功若 `mustChangePassword` 提示并 `router.replace({name:'account'})`；路由守卫已登录且强制改密时**除 `/account` 外全部重定向 `/account`**；普通登录/切换账号/redirect 逻辑不变；`AppLayout` 强制改密期间不拉未读、不建 SSE、隐藏通知铃铛 | `LoginView.test.ts` 13 项、`router.test.ts` 8 项、`AppLayoutNotifications.test.ts` 3 项通过 |
| 前端账号管理 | `AdminUsers.vue`：操作列新增“重置密码”（仅启用且非当前登录账号；本人行显示“不可重置/停用自己”，停用行不显示）；二次确认说明原密码/旧会话失效与首次登录必须改密；成功弹窗一次性展示临时密码（`reset-result`）、复制按钮（`navigator.clipboard`，失败提示手动复制）与安全提醒；关闭（`@closed`/`watch(resetVisible)`）与组件卸载清空临时密码；不写 localStorage/sessionStorage、不打印明文；403/404/409/422 显示后端提示，网络异常回退“重置密码失败，请稍后重试”；操作列宽 260 | `AdminUsers.test.ts` 6 项通过（入口显隐、取消不发请求、确认调用、成功弹窗、复制、关闭清空、403/404/409/422/网络错误、原有分页回归） |
| 前端个人中心 | `AccountCenter.vue`：`mustChangePassword` 时默认进入并锁定“账号安全”（隐藏页签栏、`selectTab`/`route.query.tab` 均强制 `security`），顶部提示“管理员已重置你的密码，请先修改密码后继续使用”；仅展示改密与退出，不请求通知/数据/授权接口；改密成功沿用 `auth.logout()` → 登录页；FAQ 第 1 条与安全提示按 §4.2 更新 | `AccountCenter.test.ts` 27 项通过（强制态默认/锁定/无业务请求、既有改密/资料/通知/数据/隐私/主题回归、FAQ 新文案） |
| 公开指引与口径 | `ForgotPasswordView.vue` 按 §4.1 更新导语与 5 步（准备信息 → 联系登记 → 系统管理员审核重置并一次性发放临时密码 → 使用临时密码登录并改密 → 安全提示）；`AccountOpenView.vue` 说明系统管理员创建/CSV 导入、一次性临时密码与首次改密；`AccountCenter` 同步；两页仍无 form/input/button/textarea、无接口调用、无验证码/自助找回；保留返回登录/账号开通/忘记密码链接与底部说明 | `PublicAuthPages.test.ts` 3 项通过（新文案、旧口径反向断言、无表单/接口/存储、链接数量） |
| 文档 | `docs/api.md` §1/§1.1/§2/错误表；`docs/database.md` V23/`must_change_password`；`docs/需求实现文档.md`；`docs/progress.md` §125；`docs/test-record.md` §82；`docs/待开发与未完成功能/01、02、03、05`；`AI交接_2026-12-28_UI修复与公开认证页.md`、`UI修复整合说明_2026-12-28.md`、`全系统构建检查与需求分析_2026-12-28.md`；本文件；证据 `docs/evidence/sec01c-20261228/` | 最终实测：后端全量 **24 类/215 项**、前端全量 **48 文件/316 项**、typecheck/build 退出码 0、定向 66/66；日志见 `docs/evidence/sec01c-20261228/logs/`（`backend-full.log`、`frontend-full.log`、`frontend-typecheck.log`、`frontend-build.log`、`frontend-targeted.log`） |

> **历史说明**：21:00 时点的并行进行中快照（“AdminUsers 尚未看到改动”等）保留在 `progress.md` §125 的历史描述与 git 历史中，不再代表当前状态。收尾轮（21:22～21:36）补齐了：强制改密顶部文案与路由严格白名单（仅 `/account`）、`AdminUsers` 本人行原因说明与卸载/关闭清空、公开页 §4.1 精确文案与底部说明、`AdminUsers` 复制/关闭/多错误码测试；并完成独立测试库全量复跑与文档回填。**未运行完整浏览器 E2E、真实模型/高德；管理员重置不发站内通知；仍未实现公开注册、短信/邮箱自助找回/验证码、密码过期、MFA、登录限流/锁定、演示账号/HTTPS/Secure Cookie。** 仍禁止 `git reset/checkout/stash/clean/commit/push`。

## 1. 背景与问题

当前系统已有：
- 个人中心 `/account`：当前登录用户修改显示名、修改自己的密码（BCrypt，成功后递增 `credential_version` 并退出重新登录）；
- 公开页 `/forgot-password`：只能静态说明“未启用短信/邮箱自助找回，也暂未开放后台重置入口”，用户忘记密码无法在系统内形成闭环。

缺口（SEC-01c 的一部分）：
1. 没有管理员重置他人密码的入口/接口；
2. 没有一次性临时密码与“首次登录必须改密”机制；
3. 旧会话失效只能靠用户自助改密触发，管理员重置无法让目标旧会话失效；
4. 公开页文案与真实流程不一致，用户不知道找谁、如何拿到临时密码、登录后必须改密。

## 2. 需求分析

### 2.1 角色与用例

| 角色 | 用例 | 预期结果 |
| --- | --- | --- |
| 管理员 ADMIN | 在“账号管理”对启用用户点击“重置密码”并二次确认 | 返回一次性临时密码；目标用户原密码立即失效、旧会话失效、首次登录必须改密；写审计（不含明文密码） |
| 管理员 ADMIN | 修改自己的密码 | 只能走个人中心 `PUT /api/v1/me/password`，不能通过管理员重置接口重置自己 |
| 教师/学生 | 调用重置接口 | 返回 403 `FORBIDDEN` |
| 被重置用户 | 使用临时密码登录 | 登录成功，但只允许访问改密所需接口；进入 `/account` 改密页，修改成功后退出重新登录，之后可进入角色首页 |
| 被重置用户 | 用旧密码登录 | 失败，返回通用“账号或密码错误” |
| 被重置用户 | 旧会话继续访问业务接口 | 下一次请求 401 `SESSION_REVOKED`，需重新登录 |
| 普通用户 | 打开 `/forgot-password` | 看到真实办理步骤：准备身份信息 → 联系任课教师/院系教务/系统管理员核验 → 系统管理员重置并发放临时密码 → 登录后按提示改密；无假验证码/假表单 |

### 2.2 功能需求

| 编号 | 需求 | 说明 |
| --- | --- | --- |
| FR-1 | 管理员重置接口 | `POST /api/v1/admin/users/{id}/reset-password`；仅 ADMIN；CSRF 沿用现有机制；无需请求体 |
| FR-2 | 临时密码生成 | 16 位强随机（`SecureRandom`），至少包含大写、小写、数字、符号各 1 位，排除易混淆字符；BCrypt 存库；仅在本次响应返回一次，不落审计/日志，不可再次查询 |
| FR-3 | 重置约束 | 目标不存在 404 `USER_NOT_FOUND`；不能重置自己 422 `CANNOT_RESET_SELF`；停用账号 422 `USER_DISABLED`；并发状态变化 409 `USER_STATE_CHANGED` |
| FR-4 | 旧会话失效 | 重置时 `credential_version = credential_version + 1`；目标用户所有旧会话下一次请求 401 `SESSION_REVOKED`（允许 `DELETE /api/v1/sessions/current` 完成退出） |
| FR-5 | 强制首次改密 | 重置时 `must_change_password = 1`；登录返回 `mustChangePassword=true`；`GET /api/v1/me` 同步返回；后端 `AccountStatusFilter` 拦截所有非改密必需接口，返回 403 `PASSWORD_CHANGE_REQUIRED`；放行白名单：`GET /api/v1/me`、`PUT /api/v1/me/password`、`DELETE /api/v1/sessions/current`、`GET /api/v1/auth/csrf` |
| FR-6 | 改密完成 | 用户通过个人中心/强制改密提交 `PUT /api/v1/me/password`；成功后 `must_change_password = 0`、`credential_version + 1`；前端按现有口径退出并重新登录；新密码生效 |
| FR-7 | 审计 | 动作 `USER_PASSWORD_RESET`，目标类型 `USER`，记录管理员 id、目标用户 id 与“管理员重置账号 {login} 的密码，要求首次登录修改”；**不得记录临时密码或密码哈希** |
| FR-8 | 管理员 UI | `AdminUsers.vue` 操作列增加“重置密码”：当前登录账号不显示或禁用并说明；仅启用用户可操作；二次确认说明“原密码与原会话失效、首次登录必须改密”；成功弹窗一次性显示临时密码、复制按钮、安全提醒，关闭即清空且不写入 localStorage/sessionStorage；403/404/409/422/网络错误提示清楚 |
| FR-9 | 强制改密 UI | 登录返回 `mustChangePassword=true` 时跳转 `/account`；路由守卫将所有其他路由重定向到 `/account`；`AccountCenter.vue` 默认进入“账号安全”页签并显示“首次登录须先修改密码”提示，其他页签禁用或隐藏，防止绕过（后端仍是最终防线） |
| FR-10 | 公开页与口径同步 | 功能闭环验收通过后，更新 `ForgotPasswordView.vue`、`AccountCenter.vue` FAQ/安全提示与对应测试；文案见 §4 |

### 2.3 非功能与安全要求

- 明文临时密码只存在于重置响应体与管理员弹窗内存中，禁止写入数据库、审计 `reason`、日志、分析埋点或浏览器存储；
- 所有接口沿用 Session + CSRF（`X-XSRF-TOKEN`）；管理员接口必须 `@PreAuthorize("hasRole('ADMIN')")` 且服务层再次 `requireAdmin`；
- 错误码沿用项目统一 `422` 业务校验风格；不新增依赖；不修改 V1～V22 旧迁移；
- 不提供公开注册、短信/邮箱 OTP、自助重置令牌、学生在线申请/审批表、MFA、密码过期策略（后续另立项）。
- 不修改演示账号逻辑与既有登录失败通用提示（仍然“账号或密码错误”，不暴露账号是否存在）。

## 3. 技术设计

### 3.1 数据库

`V23__user_must_change_password.sql`（已在工作区）：

```sql
ALTER TABLE users
    ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0
        COMMENT '是否必须修改密码：管理员重置后为 1，修改成功后清零'
        AFTER credential_version;
```

- 复用现有 `credential_version`（V15）做会话失效；
- 不存临时密码明文；不新增表。

### 3.2 后端接口与状态机

**管理员重置**

```
POST /api/v1/admin/users/{id}/reset-password
权限：ADMIN（SecurityConfig + @PreAuthorize）
请求：无 body，需 CSRF
成功 200：
{
  "userId": 5,
  "login": "student_b",
  "displayName": "学生乙",
  "temporaryPassword": "<16位强随机明文，仅此一次>",
  "mustChangePassword": true
}
错误：
401 未登录/CSRF 失败
403 FORBIDDEN（非管理员）
404 USER_NOT_FOUND
409 USER_STATE_CHANGED
422 CANNOT_RESET_SELF / USER_DISABLED
```

**强制改密门禁（`AccountStatusFilter`）**

```
未登录：401
credential_version 不匹配且非 DELETE /api/v1/sessions/current：401 SESSION_REVOKED，销毁会话
must_change_password=1 且请求不在白名单：403 PASSWORD_CHANGE_REQUIRED（不清会话）
白名单：
  GET    /api/v1/me
  GET    /api/v1/auth/csrf
  PUT    /api/v1/me/password
  DELETE /api/v1/sessions/current
```

> 说明：`AccountStatusFilter` 当前白名单不含 `PATCH /api/v1/me/profile`，因此强制改密期间不能修改显示名，符合“只能改密/退出”的最小权限口径。

**用户信息**

- `POST /api/v1/sessions` 与 `GET /api/v1/me` 返回 `CurrentUserResponse(id, login, displayName, role, mustChangePassword)`；
- 前端 `CurrentUser` 类型增加 `mustChangePassword?: boolean`。

### 3.3 前端路由与交互

- 登录成功：`auth.user.mustChangePassword === true` → `router.replace({ name: 'account' })`；否则沿用切换账号/redirect 逻辑；
- 路由守卫：已登录且 `mustChangePassword` 为真时，仅允许 `name === 'account'`，其他路由一律重定向 `/account`；确保不会进入业务页再被后端 403；公开页在未登录时仍可访问；
- `AccountCenter.vue`：读取 `auth.mustChangePassword`，强制默认 `activeTab = 'security'`，页签禁止切换到其他页签（或仅展示安全改密区块），顶部显示“管理员已重置你的密码，请先修改密码后继续使用”；改密成功后按现有逻辑清除会话并跳转登录页；重新登录后 `mustChangePassword=false`；
- `AdminUsers.vue`：操作列在“编辑/启停”旁增加“重置密码”按钮（仅启用账号且非当前登录行）；点击弹出二次确认；成功后使用 `ElDialog` 展示临时密码与复制按钮；关闭/切换页/卸载时清空临时密码；任何错误用 `ElMessage.error` 或对话框错误提示，不泄露内部信息；
- 管理员重置使用调用 `resetUserPassword(id)`（`@/api/admin`）；同步补齐 `AdminUsers.test.ts` 的 mock，避免因新增导出导致既有测试 undefined。

## 4. 文案口径（功能闭环完成后替换）

> 以下为**目标文案**；在 AdminUsers 重置入口、强制改密与后端测试未全部通过前，不替换公开页，保持当前如实说明。

### 4.1 忘记密码页 `ForgotPasswordView.vue`

- 导语：
  > 当前系统未启用短信或邮箱自助找回。如忘记密码，请联系任课教师、院系教务或系统管理员登记，由系统管理员核验身份后重置密码并发放临时密码。
- 五步：
  1. **确认账号类型与本人身份信息**：准备姓名、学号/工号、班级等本人身份信息，便于后续核验。
  2. **联系任课教师、院系教务或系统管理员登记**：通过校内正式渠道说明需要处理体测系统账号密码问题。
  3. **由系统管理员重置密码并发放临时密码**：身份核验通过后，系统管理员在“账号管理”中重置密码，并一次性告知临时密码。
  4. **使用临时密码登录并修改密码**：首次登录后须先修改密码；修改成功后原密码和旧登录会话失效，请使用新密码重新登录。
  5. **安全提示**：任何工作人员不会索要你的原密码，不要把密码发给他人或发在群聊中。
- 底部说明保持：`本页面仅提供密码重置指引，不会提交任何重置请求。`
- 操作链接保持：`返回登录`、`账号开通说明`；不放输入框/发送按钮/验证码。

### 4.2 个人中心 `AccountCenter.vue`

- FAQ“忘记密码或修改密码后为什么要重新登录？”答案：
  > 本系统不提供自助找回密码；如忘记密码，请联系任课教师、院系教务或系统管理员登记，由系统管理员核验身份后重置密码并发放临时密码。首次登录后须先修改密码；修改密码后，当前账号的其他已登录会话会失效，本页面也会退出，需要使用新密码重新登录。
- 安全提示列表：
  > 本系统不展示 IP、设备或最近登录时间；如忘记密码，请联系任课教师、院系教务或系统管理员，由系统管理员核验身份后重置密码。

### 4.3 管理员重置弹窗文案

- 二次确认标题：`重置密码`
- 确认内容：`确认重置 ${displayName}（${login}）的登录密码？重置后原密码和该账号所有已登录会话立即失效；对方首次登录后必须修改密码。`
- 成功弹窗标题：`临时密码（仅显示一次）`
- 说明：`请通过安全渠道告知本人。关闭本窗口后无法再次查看；对方首次登录后须立即修改密码。`
- 按钮：`复制临时密码`、`我已告知，关闭`；复制成功提示 `临时密码已复制`；关闭后清空组件状态与临时密码变量。

## 5. 测试与验收矩阵

### 5.1 后端（需实跑通过）

- `UserPasswordResetIntegrationTest`：ADMIN 重置成功；非 ADMIN 403；不能重置自己；停用账号不可重置；临时密码长度/字符集与一次性响应；旧密码失效、旧会话 401 `SESSION_REVOKED`；`must_change_password` 标记与审计无明文；`GET /me`、登录响应含 `mustChangePassword`。
- `PasswordResetIntegrationTest`：强制改密期间仅放行白名单；其他业务接口 403 `PASSWORD_CHANGE_REQUIRED`；修改密码成功后标记清零、新密码可登录、旧会话失效、业务接口恢复。
- 全量后端测试 `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（独立 `health_check_test`）与 `.\mvnw.cmd -B -DskipTests package` 通过。

### 5.2 前端（需实跑通过）

- `LoginView.test.ts`：`mustChangePassword=true` 登录后跳个人中心；普通登录跳转不回归；头部文案“系统管理员分配”；演示区显隐/Caps Lock 等既有断言通过。
- `router.test.ts`：强制改密用户访问学生/教师/管理端均重定向 `/account`；`/account` 放行；未登录公开页/登录跳转不回归。
- `AdminUsers.test.ts`：重置按钮仅对启用非本人账号出现；确认弹窗取消不发请求；确认后调用 `resetPassword`；成功弹窗显示临时密码并可复制、关闭清空；403/422/网络错误提示；原有分页/导入/启停测试不回归。
- `AccountCenter.test.ts`：`mustChangePassword=true` 时默认/锁定安全页签并显示提示；改密成功后退出重新登录；FAQ 新文案；普通用户页签行为不回归。
- `PublicAuthPages.test.ts`：忘记密码导语与 5 步新文案；无 form/input/button、无接口调用、链接数量正确。
- `npm run typecheck`、相关测试、全量 `npm test`、`npm run build` 通过；记录真实退出码与用例数。

### 5.3 文档同步

- `docs/api.md`：新增重置接口、`mustChangePassword` 字段、`PASSWORD_CHANGE_REQUIRED` / `SESSION_REVOKED` 语义；
- `docs/database.md`：V23 与 `users.must_change_password`；
- `docs/需求实现文档.md`：SEC-01c 状态更新（已完成部分/剩余部分）；
- `docs/progress.md`、`docs/test-record.md`：实跑记录与证据；
- 本文件 §0 状态表与验收结果更新；不得改写历史冻结记录。

## 6. 收尾执行提示词（可直接复制）

```text
请完成 Health Check / FitInsight 的 SEC-01c“忘记密码与管理员重置密码闭环”收尾实现。当前工作区已有并行未提交的后端 + 登录/路由部分实现，先核对现状再补齐，不要重复实现或覆盖。

【先只读核对】
1. 阅读 docs/SEC-01c_忘记密码与管理员重置密码闭环_需求分析与实现文档.md（重点 §0、§2、§3、§4、§5）、docs/全系统构建检查与需求分析_2026-12-28.md §3、docs/待开发与未完成功能/03_下一步任务提示词.md §0。
2. 阅读当前工作区改动：V23 迁移、UserAdminController/UserAdminService/UserMapper/AccountStatusFilter/AuthService/AccountService、CurrentUserResponse/UserPasswordResetResponse、PasswordResetIntegrationTest、UserPasswordResetIntegrationTest、frontend/src/api/admin.ts、api/types.ts、stores/auth.ts、LoginView.vue、router/index.ts、AccountCenter.vue、AdminUsers.vue、ForgotPasswordView.vue 及对应测试。
3. 运行 git status --short；保留所有并行未提交改动（UI 巡检等），禁止 git reset/checkout/stash/clean/commit/push。若发现后端/登录路由已经实现，就只补缺口并验证。

【待完成清单】
1. AdminUsers.vue：增加“重置密码”入口（仅启用且非当前登录账号；当前账号禁用/隐藏并说明）；二次确认弹窗；调用 resetPassword(id)；成功弹窗一次性展示临时密码 + 复制按钮 + 安全提示，关闭/离开页面清空状态且不写 localStorage/sessionStorage；403/404/409/422/网络错误提示；同步 AdminUsers.test.ts（补齐 resetPassword mock 与新用例，保留原有分页/导入/启停断言）。
2. AccountCenter.vue：当 auth.mustChangePassword 为 true 时默认进入并锁定“账号安全”页签（禁止切换到其它页签或仅展示强制改密区），顶部显示“管理员已重置你的密码，请先修改密码后继续使用”；改密成功后按现有逻辑退出并重新登录；更新 FAQ 第 1 条与安全提示的新文案（见文档 §4.2）；补 AccountCenter.test.ts。
3. ForgotPasswordView.vue 按文档 §4.1 更新导语与 5 步流程（保留返回登录/账号开通说明链接、无 form/input/button/fetch），同步 PublicAuthPages.test.ts；如果后端/AdminUsers 尚未通过验收，先完成实现再替换文案。
4. 核对 LoginView.vue / router/index.ts / stores/auth.ts 的强制改密逻辑：登录后跳 /account、守卫只放行 /account、改密后恢复；补 LoginView.test.ts、router.test.ts 断言；确保普通登录、切换账号、redirect、公开页测试不回归。
5. 如果后端测试有失败或缺口，最小修复并补全（仅改本功能相关文件）；确认 V23 可在独立 health_check_test 上 clean+migrate。

【严格边界】
- 仅改本功能相关前后端、测试与文档；不改无关页面、样式、侧栏、通知、统计；不改 V1～V22 旧迁移；不动开题材料/开题报告/开题答辩PPT/隐私原版；不新增依赖、不接短信/邮箱/自助找回/公开注册/学生申请审批表/MFA。
- 不记录明文临时密码到日志/审计/浏览器存储；管理员接口仅 ADMIN；不能重置自己/停用账号；所有错误沿用项目统一结构。

【验收与报告】
- 后端：先跑新增两个集成测试类，再跑全量 `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（仅独立 health_check_test 库）与 `.\mvnw.cmd -B -DskipTests package`，记录实际类数/用例数与退出码。
- 前端：`cd frontend` 跑相关测试（LoginView、router、AdminUsers、AccountCenter、PublicAuthPages）、`npm run typecheck`、`npm run build`；报告真实结果。
- 同步文档：docs/api.md、docs/database.md、docs/需求实现文档.md、docs/progress.md、docs/test-record.md 与本文件 §0 状态表；不得写未实跑的结果。
```

## 7. 后续需求增强：忘记密码指引完善与按角色区分（2026-12-29 公开页已实现）

> **2026-12-29 SEC-01c 公开认证指引已实现**。忘记密码页使用 role 查询链接切换通用、学生、教师和管理员指引，未知或重复参数回退通用。保留五步与安全提示，补充办理前准备、重置后变化和四条 FAQ。账号开通页说明名单核对、管理员创建或 CSV 导入、密码发放及停用处理。院系教务仅协助线下登记核验，普通用户尚未开放。未启用公开注册、短信或邮箱自助找回，未改登录、强制改密、权限、后端或迁移。

frontend 实测，以下命令退出码均为 0。`npm test -- --run src/views/__tests__/PublicAuthPages.test.ts src/views/__tests__/LoginView.test.ts src/__tests__/router.test.ts` 通过 3 文件 28 项（7 + 13 + 8，17.04 秒），`npm run typecheck` 与 `npm run build` 通过，`npm test -- --run src/views/__tests__/AccountCenter.test.ts` 通过 27 项（6.24 秒）。

本机无头 Edge 访问独立 Vite 构建预览（未接后端），375px、390px 均无页面横向滚动，键盘切换三个角色、展开 FAQ 及两页互链通过。首次零请求断言发现全局守卫启动请求，分阶段复测每个视口冷启动各观察到一次 /api/v1/auth/csrf，角色切换、FAQ 和互链新增 fetch/XHR 为 0。保留全局会话恢复和强制改密守卫。页面组件无接口或存储写入，未验证真机及后端联调。

下文保留登记时的背景和验收清单。§7.6 第 1 项已选查询链接，管理员权限调整、未来角色与具体联络渠道仍按原边界处理。

### 7.1 背景与现状

- 当前系统实际只有 `STUDENT / TEACHER / ADMIN` 三类角色；`院系教务` 是线下登记/核验联络人，不是系统账号角色；`GENERAL_USER` 普通用户仅在 [APP-01 需求文档](APP-01_普通用户开放与uni-app小程序_需求文档.md) 中规划，尚未实现。
- 当前 `/forgot-password`（`ForgotPasswordView.vue`）为统一静态指引，导语为：
  > 当前系统未启用短信或邮箱自助找回，也不开放公开自助注册。如忘记密码，请联系任课教师、院系教务或系统管理员登记，由系统管理员核验身份后重置密码并发放临时密码。
- 现有问题：
  1. 学生、教师、管理员办理路径不同，但页面统一写“联系任课教师、院系教务或系统管理员”，教师被引导去找任课教师，管理员不知道应找谁；
  2. 页面缺少“办理前准备”“重置后影响”“常见问题”等说明，用户对临时密码一次性、旧会话失效、账号停用处理等仍有疑问；
  3. 后续若新增院系教务、普通用户等角色，需要提前约定角色边界，避免普通用户或非管理员角色获得重置他人密码权限。

### 7.2 目标

1. **内容丰富**：在保持静态指引、无表单/输入框/验证码/接口的前提下，增加办理前准备、重置后变化、常见问题与安全提示。
2. **角色区分**：同一 `/forgot-password` 页面可按角色展示不同联系与办理路径；角色只影响文案，不发起账号查询、不暴露账号是否存在、不改变后端权限。
3. **安全边界不变**：仅 `ADMIN` 可执行重置他人密码；不能重置自己、不能重置停用账号；临时密码一次性、首次登录强制改密、旧会话失效、审计不记录明文；其他角色不得因页面文案获得任何系统重置权限。

### 7.3 角色路径与文案矩阵（后续实现口径）

| 角色 | 当前状态 | 建议联系/办理路径 | 页面文案要点 | 禁止事项 |
| --- | --- | --- | --- | --- |
| 学生 `STUDENT` | 已实现 | 准备姓名、学号、班级 → 联系任课教师或院系教务登记 → 系统管理员核验后重置并发放临时密码 → 首次登录强制改密 | 保留现有五步；强调任课教师/院系教务只负责登记核验，不直接操作账号 | 不展示管理员个人联系方式；不承诺短信/邮箱找回 |
| 教师 `TEACHER` | 已实现 | 准备姓名、工号、所在院系/部门 → 联系所在院系教务或教学负责人登记核验 → 系统管理员重置并发放临时密码 | 不出现“联系任课教师”表述；说明临时密码由系统管理员一次性发放 | 不暗示教师可直接找学生任课教师办理 |
| 管理员 `ADMIN` | 已实现 | 联系其他系统管理员或学校信息化主管部门线下核验，由另一名管理员在“账号管理”中重置 | 明确不能通过本页面自助找回，也不能重置当前登录账号（`CANNOT_RESET_SELF`）；建议系统至少保留两名可用管理员 | 页面不提供管理员登录入口/重置表单；不提供后门接口或绕过审计方式 |
| 院系教务（规划角色） | 当前无系统账号 | 目前仅作为线下登记/核验联络人，不直接重置密码 | 如未来新增该角色，默认仅可查看指引或作为登记联络人；不授予重置他人密码权限 | 未另行评审前，不新增 `CALENDAR`/教务角色权限、不开放账号状态查询 |
| 普通用户 `GENERAL_USER` | APP-01 二期规划，未实现 | 使用微信/手机号等 C 端自助找回或 C 端客服（按 APP-01 要求） | 普通用户开放后单独展示 C 端找回指引，不使用学校管理员线下重置路径 | 当前页面不展示可点击的普通用户找回入口或“已支持”承诺 |
| 其他未来角色 | 未规划 | 默认不适用管理员重置路径 | 新角色必须单独做权限矩阵评审并补充文案 | 不默认复用 `ADMIN` 重置权限 |

**管理员重置他人密码的角色范围（推荐口径，后续确认）**：

- `ADMIN` 可重置启用中的 `STUDENT`、`TEACHER`；
- `ADMIN` 可重置其他启用中的 `ADMIN`，但前端二次确认需明确提示“目标账号为管理员”，并照常写入 `USER_PASSWORD_RESET` 审计；
- 禁止重置当前登录账号；禁止重置停用账号；非 `ADMIN` 调用接口继续返回 403；
- 不因本次文案改造改变上述后端权限矩阵；管理员界面与审计字段的细化如后续需要，另行立项。

### 7.4 页面内容与交互需求（后续实现时）

1. **默认通用指引**：直接访问 `/forgot-password` 或未知 `role` 参数时显示通用文案（保持当前导语兼容），不报错、不泄露角色参数含义。
2. **角色选择方式**：建议使用查询参数 `?role=student|teacher|admin`（可选标签/链接切换），仅切换页面文案；不调用后端、不登录、不校验账号、不展示账号是否存在、不写入 localStorage/sessionStorage。具体控件形态（链接/标签）在实现阶段确定，需键盘可访问；若使用按钮控件，须同步调整现有 `PublicAuthPages.test.ts` 中“无 button”断言并说明原因，当前基线不改。
3. **页面模块（建议顺序）**：
   - 导语；
   - **办理前准备**：本人姓名、学号/工号、班级或部门信息；可证明本人身份的信息；通过校内正式渠道联系对应登记人；
   - **重置后变化**：原密码立即失效；所有已登录会话失效；临时密码仅用于首次登录且必须先改密；临时密码仅展示一次，关闭弹窗后无法再次查看；
   - **重置密码步骤**：保持 5 步结构（确认身份信息 → 联系对应角色登记 → 系统管理员核验重置并一次性发放临时密码 → 使用临时密码登录并强制改密 → 安全提示），按角色替换第 2 步联系对象；
   - **常见问题（建议 4 条）**：
     1. 可以通过短信或邮箱自助找回吗？——暂未启用，请按指引联系登记；
     2. 临时密码可以一直使用吗？——不可以，仅首次登录使用，登录后必须先修改密码；
     3. 忘记登录名或账号被停用怎么办？——本页面不查询账号，联系对应登记人/系统管理员核实；停用账号需管理员重新启用后再办理；
     4. 系统管理员在哪里重置密码？——PC 端登录后进入“账号管理”，对启用中的账号执行“重置密码”（不能重置自己），临时密码仅弹窗展示一次，关闭后无法再次查看，操作写审计但不记录明文；
   - **操作区与说明**：保留“返回登录”“账号开通说明”链接与底部“本页面仅提供密码重置指引，不会提交任何重置请求。”。
4. **视觉与可访问性**：沿用 `main.css` 设计令牌（松绿、浅色/深色主题），不引入 emoji/字符图标；375px/390px 单列布局；折叠 FAQ 使用 `details/summary` 或等价可访问组件，焦点可见；不硬编码学校电话、邮箱或个人联系方式，待校方提供后另行配置。
5. **不新增能力**：不提供假表单、假验证码、假提交按钮、账号查询、重置申请单或普通用户注册入口；不调用任何接口。

### 7.5 验收标准（后续实现时）

- [ ] 默认访问 `/forgot-password` 显示通用五步指引与完整新增说明，保留现有链接与底部说明，无 `form/input/button/textarea/fetch/storage`（若使用切换按钮则按确认后的交互调整断言）。
- [ ] `?role=student`、`?role=teacher`、`?role=admin` 分别显示对应角色文案：学生保留任课教师/院系教务路径，教师不写“联系任课教师”，管理员明确找其他管理员/信息化主管部门且不能重置自己；未知角色回退默认文案。
- [ ] 学生、教师、管理员文案均不泄露账号是否存在、不显示任何个人联系方式、不提供直接重置入口。
- [ ] 普通用户、院系教务角色文案按 §7.3 边界处理；未实现角色不展示可用功能或承诺。
- [ ] 页面在 375px/390px 下无横向滚动；键盘可操作角色选择与 FAQ；深浅色主题使用令牌，无硬编码颜色。
- [ ] 既有 `PublicAuthPages.test.ts`、`LoginView.test.ts`、`AccountCenter.test.ts` 与前端 typecheck/build 通过；后端权限不变（非 ADMIN 403、不能重置自己/停用账号、密码规则与审计不变）。
- [ ] 仅改本功能相关文档/前端页面/测试；不修改 V1～V23 旧迁移、不新增后端接口或依赖、不改开题材料与隐私原版。

### 7.6 待确认项

1. 角色选择控件采用查询参数链接还是可点击标签/按钮（影响现有测试断言方式）；
2. 管理员重置其他管理员是否保留（当前 API 允许，建议保留并增加管理员目标提示）；
3. 院系教务未来是否作为系统角色，以及是否仅作为登记联络人；
4. 各角色线下联系渠道（院系教务办公室、信息化主管部门等）由校方确认后再配置，文档与页面不自行编造。

## 8. 变更记录

- 2026-12-29：按用户要求新增 §7“后续需求增强：忘记密码指引完善与按角色区分（仅需求登记，暂不实现）”；明确学生/教师/管理员/院系教务（规划）/普通用户（APP-01 二期）路径与文案矩阵、页面模块、验收标准与待确认项；同步 `需求实现文档.md` 登记；未改代码/测试/迁移/运行态。
- 2026-12-28 21:00：新建本文件，记录 SEC-01c 方向、需求、接口/状态机设计、目标文案、验收矩阵、当前并行实现状态与收尾提示词；未修改业务代码。
- 2026-12-28 21:22～21:36：收尾轮补齐并验证（仅修改本功能相关前端/测试/文档）：`AccountCenter` 强制改密提示改为“管理员已重置你的密码，请先修改密码后继续使用”并锁定账号安全页、增加强制状态 watch；`router` 守卫改为强制改密时除 `/account` 外全部重定向；`ForgotPasswordView`/`AccountOpenView` 对齐 §4.1 文案并恢复底部说明；`AdminUsers` 补充本人行“不可重置/停用自己”、关闭/卸载清空临时密码、错误状态兜底；`AdminUsers.test.ts` 补复制/关闭清空/403-404-409-422/网络错误/本人原因，`PublicAuthPages.test.ts`、`AccountCenter.test.ts` 同步断言。后端未改实现（沿用已有 V23/重置接口/门禁与两个集成测试）。实跑：后端定向 11/11、全量 24 类 215 项、package 成功；前端定向 66/66、全量 48 文件 316 项、typecheck/build 通过；V23 在 `health_check_test` clean+migrate 通过。工作区未提交，未改 `a2b806d` 历史提交。
