# REST 接口说明

统一前缀：`/api/v1`。请求/响应除文件上传/下载外均为 UTF-8 JSON。

> **文档覆盖说明（2026-12-26 第三轮文档同步）**：全系统 24 个 Controller、139 个映射注解 / 140 条唯一路径。本文正文覆盖认证/账号（含 `PUT /admin/users/{id}/profile`）/项目/规则/批次/CSV/报告/学生/免测/审计、growth（第 12 节）、FR-06（第 13 节），并新增第 14 节补录 ext（V2.0/V2.1）6 个控制器 27 条路径；由此 140 条唯一路径已在本文有对应说明。**2026-12-27 当前工作区为 27 个 Controller、149 个映射注解 / 150 条唯一路径**（在 26/146/147 基础上新增：通知中心未读接口 1 条见第 15 节、个人中心 2 条见第 1 节；通知分页/筛选等完善亦见第 15 节）。接口字段、权限与错误码以当前源码和 `docs/需求实现文档.md` 为准；本文不替代运行验证。
>
> **冻结时点与 post-freeze 说明（H-03，2026-12-27）**：本文件数字/证据以 2026-12-27 02:18 commit `bcbde21` 为冻结时点；其后并行会话有未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；另有品牌名 FitInsight/图 2-1 等并行改动），待 H-04c 复核，不代表最终冻结基线。
> **H-04c 待收口（post-freeze）**：当前工作区前端 **32 文件 138 项**、品牌 FitInsight、H-02 期间 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、性能 02:21 重跑 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0）；以上均未提交，待 H-04c 最终冻结，不得写成最终基线（正式冻结 commit 仍 `bcbde21`）。
> **2026-12-28 00:20 并行增量说明**：当前工作区另有 V15 `credential_version`、V16 公告管理、公告/班级成员导入、账户下拉菜单与切换账号等并行改动；接口/迁移/表格统计待并行会话统一收口，本文件第 1 节个人中心 2 条与 `SESSION_REVOKED` 错误已按最新行为更新。
> **2026-12-28 02:35 EXAM-03 新增**：V18 新增成绩确认/公示/申诉（`score_confirmations`、`score_appeals`），新增 `ScorePublicityController`（`/api/v1/me`，仅 STUDENT）与 `ScoreAppealStaffController`（`/api/v1`，TEACHER/ADMIN）共 7 条路径；接口、状态机、通知与审计见第 16 节。

> **2026-12-29 APP-01 一期新增**：独立小程序无状态安全链 `/api/v1/app/**`（Bearer Access Token + 数据库哈希 Refresh Token 轮换/撤销）、学生登录/刷新/退出/改密、7 个训练适配接口 + 打卡记录只读接口，见 **§18**；迁移 `V26__app_refresh_tokens.sql`。PC 端 Session+CSRF 链与既有接口不变；`mustChangePassword`、`PASSWORD_CHANGE_REQUIRED`、`SESSION_REVOKED` 同时适用于 PC 会话与小程序的语义已在 §1.1 与 §18 分列。

## 1. 认证、会话与 CSRF

1. `GET /auth/csrf` 获取 CSRF 令牌（同时建立匿名会话）。
2. 写请求（POST/PUT/PATCH/DELETE）必须带请求头 `X-XSRF-TOKEN`。
3. `POST /sessions` 登录；登录成功后服务端更换会话 ID、轮换 CSRF 令牌并保存安全上下文，前端调用 `GET /auth/csrf` 刷新本地令牌。
4. `DELETE /sessions/current` 退出；会话失效后前端再次刷新 CSRF 令牌。
5. 刷新页面时前端先调用 `GET /auth/csrf`，再调用 `GET /me` 恢复登录态。

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/auth/csrf` | 公开 | 返回 `{token, headerName: "X-XSRF-TOKEN", parameterName: "_csrf"}` |
| GET | `/auth/demo-accounts` | 公开 | 仅 `APP_DEMO_ENABLED=true` 时返回演示账号（含演示密码与角色说明），生产置 `false` 返回 `[]` |
| POST | `/sessions` | 公开 + CSRF | `{login, password}`；成功 200 返回当前用户 `{id, login, displayName, role, mustChangePassword}`；失败 401 `INVALID_CREDENTIALS` / `ACCOUNT_DISABLED`；`mustChangePassword=true` 表示该会话须先完成改密（见 §1.1 强制改密门禁，管理员重置后出现） |
| GET | `/me` | 已登录 | 返回 `{id, login, displayName, role, mustChangePassword}`，实时查询 MySQL；强制改密期间仍可访问（白名单） |
| PATCH | `/me/profile` | 已登录 + CSRF | `{displayName}`；`trim` 后须为 1～50 个字符，空/超长返回 422 `VALIDATION_ERROR`（`fieldErrors[].field=displayName`）；成功 200 返回更新后的 `{id, login, displayName, role, mustChangePassword}`；写审计 `USER_DISPLAY_NAME_UPDATE`；身份仅取当前会话，不接受 `userId` 参数；强制改密期间被门禁拦截（403 `PASSWORD_CHANGE_REQUIRED`） |
| PUT | `/me/password` | 已登录 + CSRF | `{currentPassword, newPassword, confirmPassword}`；三字段必填，`newPassword` 8～72 位，`confirmPassword` 必须完全一致（不一致 422 `VALIDATION_ERROR`，`fieldErrors` 指向 `confirmPassword`）；当前密码不匹配 422 `INVALID_CURRENT_PASSWORD`「当前密码不正确」；新旧密码相同 422 `PASSWORD_UNCHANGED`「新密码不能与当前密码相同」；成功 204，仅以 BCrypt 哈希写入 `users.password_hash` 并写审计 `USER_PASSWORD_CHANGE`（审计与响应不含明文/哈希密码）。初始实现不改变会话机制；00:10 后并行增量由 `UserMapper.updatePasswordHash` 同步递增 `users.credential_version`，`AccountStatusFilter` 使该账号其他旧会话在下一次请求返回 401 `SESSION_REVOKED`（当前会话可走退出通道，不新增会话注册表）；前端成功后仍调用退出流程重新登录。**SEC-01c（V23）补充**：强制改密期间 `PUT /me/password` 是唯一放行的写操作；成功时 `updatePasswordHash` 同时置 `users.must_change_password = 0`、递增 `credential_version`，旧会话与当前改密会话后续请求按 401 `SESSION_REVOKED` 失效（`DELETE /sessions/current` 仍放行，前端改密成功后立即退出并重新登录）；密码强度/长度/当前密码/新旧不同等校验不变 |
| DELETE | `/sessions/current` | 已登录 + CSRF | 204；清空安全上下文并写审计 `LOGOUT`；强制改密期间与 `credential_version` 已变更时仍放行，用于退出清理 |
| GET | `/dashboard` | 已登录 | 按角色返回首页指标 `{role, metrics}` |

> 个人中心接口属于 `/api/v1/**` 已认证范围，写请求沿用现有 CSRF 校验。未登录 401 `UNAUTHORIZED`；缺少/失效 CSRF 403 `CSRF_INVALID`；字段/业务校验错误 422（`VALIDATION_ERROR` / `INVALID_CURRENT_PASSWORD` / `PASSWORD_UNCHANGED`）统一使用 `{code, message, fieldErrors}` 结构。`PATCH /me/profile` 与 `PUT /me/password` 均不接收目标用户 id。**2026-12-28 SEC-01c 起**：管理员重置他人密码（`POST /admin/users/{id}/reset-password`）与强制首次改密已实现；**2026-12-29 V24 起**：公开自助注册、邮箱/短信验证码自助找回与新增角色已实现（见 §1.2），仍无密码过期策略、MFA、登录限流/锁定与图形验证码。

### 1.1 管理员重置密码与强制首次改密（SEC-01c，V23，2026-12-28 新增）

> 实现基线：工作区 `V23__user_must_change_password.sql`（`users.must_change_password TINYINT(1) NOT NULL DEFAULT 0`，位于 `credential_version` 之后）、`AccountStatusFilter`、`UserAdminService.resetPassword`、`UserPasswordResetResponse`；前端 `AdminUsers.vue` / `AccountCenter.vue` / `LoginView.vue` / `router/index.ts` / `stores/auth.ts`。**2026-12-28 21:36 最终实测**：后端全量 24 类 215 项、`package` 成功；前端全量 48 文件 316 项、typecheck/build 通过；详见 `progress.md` §125、`test-record.md` §82。本节描述接口契约与行为，不替代实跑结果与证据。

**流程**：忘记密码 → 校内线下核验身份（任课教师/院系教务/系统管理员）→ 管理员在“账号管理”重置并一次性发放临时密码 → 目标用户用临时密码登录 → 被强制改密 → 改密成功后退回登录页、用新密码重新登录；旧密码与旧会话立即失效；全过程留审计，不记录明文临时密码。

**重置接口**：`POST /api/v1/admin/users/{id}/reset-password`

| 项 | 约定 |
| --- | --- |
| 权限/请求 | 仅 `ADMIN`（`@PreAuthorize("hasRole('ADMIN')")` + 服务层 `requireAdmin`）；无请求体；需 CSRF；GET 同一路径为 405（不提供再次查询） |
| 成功 200 | `{userId, login, displayName, temporaryPassword, mustChangePassword: true}`；`temporaryPassword` 仅本次响应返回，不落库/审计/日志/浏览器存储，不可再次查询 |
| 临时密码 | 16 位 `SecureRandom` 强随机；至少包含大写、小写、数字、符号各 1 位；排除易混淆字符；不与登录名相同；仅存 BCrypt 哈希 |
| 重置效果 | `credential_version = credential_version + 1`（目标所有旧会话下一次请求 401 `SESSION_REVOKED`）；`must_change_password = 1`（新登录会话须先改密）；旧密码立即失效；重复重置会生成新临时密码并使上一次临时密码/临时会话失效 |
| 约束/错误 | 不能重置自己 422 `CANNOT_RESET_SELF`；停用账号 422 `USER_DISABLED`；不存在 404 `USER_NOT_FOUND`；并发状态变化 409 `USER_STATE_CHANGED`；非法 id 422 `INVALID_PARAMETER`；缺少 CSRF 403 `CSRF_INVALID`；未登录 401 `UNAUTHORIZED`；非管理员 403 `FORBIDDEN` |
| 审计 | `USER_PASSWORD_RESET`，target=`USER`，记录管理员 id、目标用户 id 与“管理员重置账号 {login} 的密码，要求首次登录修改”；**不写临时密码、旧密码或哈希**；不发送站内通知 |
| 重置后登录 | 临时密码登录成功 200，`mustChangePassword=true`；旧密码登录 401 `INVALID_CREDENTIALS` |

**强制改密门禁（`AccountStatusFilter`）**：

- 会话 `credential_version` 与服务端不一致（改密/管理员重置后）且不是 `DELETE /sessions/current` → 401 `SESSION_REVOKED` 并销毁会话；
- `must_change_password = 1` 的会话仅放行 **4 个接口**：`GET /api/v1/me`、`GET /api/v1/auth/csrf`、`PUT /api/v1/me/password`、`DELETE /api/v1/sessions/current`；其余业务读/写、通知、统计、资料修改等一律 403 `PASSWORD_CHANGE_REQUIRED`（**不清空会话**，便于继续改密或退出）；
- 改密成功（`PUT /me/password`，204）：`must_change_password=0`、`credential_version + 1`；当前会话后续请求按 `SESSION_REVOKED` 失效，`DELETE /sessions/current` 仍放行；前端退出并跳转登录页，新密码登录后恢复正常访问；
- 前端：登录返回 `mustChangePassword=true` → `router.replace({name:'account'})`；路由守卫在强制改密时**除 `/account` 外全部重定向 `/account`**；`AccountCenter` 隐藏页签栏并锁定“账号安全/修改密码”，顶部提示“管理员已重置你的密码，请先修改密码后继续使用”；顶栏通知铃铛/未读轮询/SSE 在强制改密期间不启动；改密成功即退出重新登录；`AdminUsers` 仅对启用且非当前登录账号显示“重置密码”（本人行提示“不可重置/停用自己”），关闭弹窗或卸载时清空临时密码；
- 公开认证页口径（2026-12-28 21:36 更新）：`/register` 仍不开放自助注册；`/forgot-password` 改为“未启用短信/邮箱自助找回 → 联系任课教师/院系教务/系统管理员登记核验 → 系统管理员在账号管理重置并发放临时密码 → 首次登录后须先修改密码”；`AccountCenter` FAQ/安全提示同步为新口径；两页仍无表单/输入框/发送按钮/接口调用，不新增验证码/自助找回；
- 仍未实现：公开注册、短信/邮箱自助找回或验证码、密码过期策略、MFA、登录限流/锁定、管理员重置的站内通知、演示账号/HTTPS/Secure Cookie 等生产项。

**错误响应格式**

```json
{
  "code": "VALIDATION_ERROR",
  "message": "请求参数校验失败",
  "fieldErrors": [
    { "field": "jump.unit", "message": "「立定跳远」单位应为 cm，收到 m；禁止自动换算" }
  ]
}
```

**HTTP 状态约定**

| 状态 | 典型 code | 场景 |
| --- | --- | --- |
| 401 | `UNAUTHORIZED` / `INVALID_CREDENTIALS` / `ACCOUNT_DISABLED` / `SESSION_REVOKED` | 未登录、登录失败、账号被停用（含已登录会话被停用后下一次请求）、改密或管理员重置递增 `credential_version` 后旧会话下一次请求（`SESSION_REVOKED`，当前会话退出通道 `DELETE /sessions/current` 除外） |
| 403 | `FORBIDDEN` / `CLASS_FORBIDDEN` / `CSRF_INVALID` / `PREVIEW_FORBIDDEN` / `REPORT_NOT_PUBLISHED` / `PASSWORD_CHANGE_REQUIRED` | 角色/班级/记录越权、CSRF 失效、访问未发布报告；**`PASSWORD_CHANGE_REQUIRED`：管理员重置后强制首次改密期间，非白名单接口被门禁拦截（不清空会话）** |
| 404 | `*_NOT_FOUND`（含 `USER_NOT_FOUND` 等） | 资源不存在（未授权草稿规则对学生/教师也返回 404） |
| 409 | `VERSION_CONFLICT` / `ACTIVE_TEST_EXISTS` / `ACTIVE_REVISION_EXISTS` / `BATCH_CLOSED` / `EXEMPTION_APPROVED` / `RULE_SET_READONLY` / `PREVIEW_DIGEST_MISMATCH` / `USER_STATE_CHANGED` 等 | 版本/状态/摘要/幂等冲突；`USER_STATE_CHANGED` 为重置密码时目标账号状态已变化 |
| 422 | `VALIDATION_ERROR` / `MISSING_ITEMS` / `RULE_CONFIG_ERROR` / `RULE_VALIDATION_FAILED` / `PREVIEW_HAS_ERRORS` / `FORMAL_CONFIG_INVALID` / `REPORT_NOT_REVIEWED` / `INVALID_CURRENT_PASSWORD` / `PASSWORD_UNCHANGED` / `CANNOT_RESET_SELF` / `USER_DISABLED` / `INVALID_PARAMETER` | 字段错误或业务校验失败；`CANNOT_RESET_SELF`/`USER_DISABLED` 仅用于管理员重置密码，`INVALID_PARAMETER` 含非法路径 id |
| 500 | `INTERNAL_ERROR` | 未预期错误（不返回堆栈） |
| 502 | `CODE_SEND_FAILED` | 找回密码验证码邮件/短信发送失败 |
| 503 | `CHANNEL_UNAVAILABLE` | 找回密码所选发送渠道未配置启用 |

### 1.2 公开注册、自助找回密码与新增角色（V24，2026-12-29 新增）

> 实现基线：`V24__public_auth_and_roles.sql`、`PublicAuthService`、`VerificationCodeDeliveryService`、`AuthController` 4 个公开端点；前端 `AccountOpenView.vue`（`/register`，路由名 `register`）、`ForgotPasswordView.vue`、`LoginView.vue`、`GeneralHome.vue`（`/general`）、`AcademicAffairsHome.vue`（`/academic-affairs`）。与后端匿名接口配合时，写请求仍需先 `GET /auth/csrf` 并携带 `X-XSRF-TOKEN`。测试基线：后端 29 类 225 项、前端 51 文件 360 项、typecheck/build 通过（`progress.md` 末节、`test-record.md` 末节）。

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/auth/public-config` | 公开 | 返回 `{registrationEnabled, registrationRoles, emailAvailable, smsAvailable, devLogDelivery, codeTtlMinutes, resendCooldownSeconds}`；注册关闭时 `registrationEnabled=false`；`registrationRoles` 不含 `ADMIN` |
| POST | `/auth/register` | 公开 + CSRF | `{login, password, displayName, role, sex?, grade?, email?, phone?}`；成功 201 `{id, login, displayName, role, message}`，不自动登录；注册关闭 403 `REGISTRATION_DISABLED`；校验失败 422 `VALIDATION_ERROR` |
| POST | `/auth/password-reset/request` | 公开 + CSRF | `{identifier, channel}`；`identifier` 为账号、邮箱或手机号，`channel` 为 `EMAIL` 或 `SMS`；按邮箱或手机发送 6 位验证码，统一返回 `{message}` 防枚举；重发冷却期内请求同样返回通用成功文案但不重复发送；邮箱/短信未启用 503 `CHANNEL_UNAVAILABLE`；发送失败 502 `CODE_SEND_FAILED` |
| POST | `/auth/password-reset/confirm` | 公开 + CSRF | `{identifier, channel, code, newPassword, confirmPassword}`；成功 200 `{message}`；验证码错误/过期/已使用 422 `CODE_INVALID`；验证码 BCrypt 哈希入库，默认 TTL 10 分钟、最多 5 次尝试、重发冷却 60 秒 |

**角色与注册约束**：

- 角色扩展为 `STUDENT`、`TEACHER`、`ACADEMIC_AFFAIRS`（院系教务）、`GENERAL_USER`（普通用户）、`ADMIN`；公开注册仅允许前四类非管理员角色，`ADMIN` 不允许自助注册。
- 登录名 `^[A-Za-z0-9_.-]{3,30}$` 唯一；密码 8～72 位；`displayName` 去首尾空格后 1～50 字；学生 `sex`（`MALE/FEMALE`）与 `grade`（`UG1`～`UG4`）必填；所有账号必须提供合法邮箱（≤120，转小写）或合法手机号（`^1[3-9]\d{9}$`）至少一项，邮箱与手机号分别唯一。
- 重置成功：更新密码哈希、递增 `credential_version`（旧会话失效）、清除 `must_change_password`，写 `PASSWORD_RESET_SELF` 审计（不记验证码与明文密码）。
- 验证码发送三态：SMTP（`spring-boot-starter-mail`，`MAIL_*` 配置）、可配置短信 HTTP 网关（`AUTH_SMS_ENABLED` / `AUTH_SMS_ENDPOINT` / `AUTH_SMS_API_KEY`）、仅开发日志模式（`AUTH_DEV_CODE_LOG_ENABLED` 默认跟随 `APP_DEMO_ENABLED`，验证码只写后端日志，不返回客户端）。
- 新角色权限边界：`GENERAL_USER` 与 `ACADEMIC_AFFAIRS` 仅可访问各自首页、`/api/v1/me/**` 个人中心与 `/api/v1/notifications/**` 本人通知；`DashboardService` 对其返回空指标；班级/报告/统计/管理/教师业务接口按既有角色校验拒绝（403）。`GET /api/v1/classes` 对未知角色返回空列表，`GET /api/v1/reports/{id}` 对非 ADMIN/TEACHER/STUDENT 返回 403。
- **尚未实现**：真实 SMTP 与真实短信网关联调、注册/登录图形验证码与 IP 限流、注册账号审核/邮箱或短信激活、密码过期策略、MFA、将 `GENERAL_USER` 用于更多公开业务；`APP-01` 一期 uni-app 小程序已实现（见 §18）；独立 `app_users`、普通用户公开注册与移动端二期业务仍未实现。

---

## 2. 账号与班级（管理端）

> 账号列表为服务端分页：`GET /admin/users?role=&keyword=&page=&size=` 返回 `{items,total,page,size,totalPages}`。`page` 从 1 开始（默认 1），`size` 默认 20、允许 1~100，越界返回 422 `VALIDATION_ERROR`；`keyword` 对账号和姓名做不区分大小写的包含匹配，`role` 为 `ADMIN/TEACHER/STUDENT/ACADEMIC_AFFAIRS/GENERAL_USER`（管理员端可筛选与创建五类角色；管理员新建账号仍沿用账号+初始密码方式，不采集邮箱/手机号，因此自助找回仅适用于公开注册且已绑定邮箱或手机号的账号，管理员新建账号继续走管理员重置或线下核验）。列表角色排序为管理员→教师→院系教务→普通用户→学生，同角色按 id 稳定排序，避免翻页时同一条记录跨页漂移；请求页码超过总页数时返回空 `items`，`page/size/totalPages` 仍按请求与总数回显。

| 方法 | 路径 | 权限 | 请求/说明 |
| --- | --- | --- | --- |
| GET | `/admin/users?role=&keyword=&page=&size=` | ADMIN | 服务端分页账号列表，返回 `{items,total,page,size,totalPages}`；每条含 `enabled`、`role`、`sex`、`grade`、`createdAt` |
| POST | `/admin/users` | ADMIN | `{login, password, displayName, role}`；`login` 为 3~30 位字母数字点下划线连字符；密码 8~72 位；重复账号 422 |
| PATCH | `/admin/users/{id}/enabled` | ADMIN | `{enabled: boolean}`；不能停用当前登录管理员（422 `CANNOT_DISABLE_SELF`）；停用后该账号已有会话下一次请求返回 401 |
| POST | `/admin/users/{id}/reset-password` | ADMIN | **SEC-01c，V23**：无请求体、需 CSRF；管理员重置他人密码并返回一次性临时密码 `{userId, login, displayName, temporaryPassword, mustChangePassword: true}`；16 位强随机临时密码（大小写/数字/符号各至少 1 位、排除易混淆字符、不与登录名相同），仅存 BCrypt 哈希；递增 `credential_version` 使目标旧会话下一次请求 401 `SESSION_REVOKED`；置 `must_change_password=1`，新会话须先改密（§1.1）；不能重置自己 422 `CANNOT_RESET_SELF`、停用账号 422 `USER_DISABLED`、不存在 404 `USER_NOT_FOUND`、并发状态变化 409 `USER_STATE_CHANGED`、非法 id 422 `INVALID_PARAMETER`；写审计 `USER_PASSWORD_RESET`（不写临时密码/哈希，不发站内通知）；不提供再次查询（GET 405）；重复重置使上一次临时密码/临时会话失效 |
| PUT | `/admin/users/{id}/profile` | ADMIN | `{sex: "MALE"\|"FEMALE"\|null, grade: "UG1".."UG4"\|null}`；维护学生性别/年级用于 GB_2014 `UGx_M/F` 分组评分；字段留空表示清空；不自动迁移已建档历史记录分组 |
| GET | `/classes` | 已登录 | 按角色返回：管理员全部、教师已授权、学生所在班级；含学生/教师人数 |
| GET | `/classes/{id}/members` | ADMIN / 授权教师 | 返回 `{classInfo, members}`；未授权教师 403 `CLASS_FORBIDDEN` |
| POST | `/admin/classes` | ADMIN | `{name, academicYear, major, groupCode}`；`(name, academicYear)` 唯一；`groupCode` 2~30 位字母数字下划线（自动转大写） |
| PUT | `/admin/classes/{id}` | ADMIN | 同上；修改分组仅影响之后新建体测记录 |
| GET | `/admin/classes/{id}/candidates` | ADMIN | 可加入学生（未归属任何班级、启用）与可授权教师（未在本班） |
| POST | `/admin/classes/{id}/students` | ADMIN | `{userId}`；学生只能归属一个班级；重复 409 `ALREADY_MEMBER` |
| POST | `/admin/classes/{id}/students/import/preview` | ADMIN | 班级名单预检（不写库）：请求 `{content}` 为 CSV 文本，每行一个登录名（首行表头 `登录名`/`login` 可自动识别），单次最多 500 行；返回 `rows/total/validCount/invalidCount`；不存在、非学生、停用、已在本班、已归属其他班级、文件内重复逐行报错 |
| POST | `/admin/classes/{id}/students/import` | ADMIN | 确认导入：只把有效行加入当前班级，无效行跳过并返回逐行原因；`added/skipped/rows`；不创建账号；写 `CLASS_MEMBER_IMPORT` 审计；重复导入不会重复加成员 |
| DELETE | `/admin/classes/{id}/students/{userId}` | ADMIN | 移除班级归属（保留历史成绩） |
| POST | `/admin/classes/{id}/teachers` | ADMIN | `{userId}` 授权教师；可授权多个班级 |
| DELETE | `/admin/classes/{id}/teachers/{userId}` | ADMIN | 撤销授权，立即生效（后续请求 403） |

> **管理员重置密码边界（2026-12-28，SEC-01c；2026-12-29 V24 更新）**：管理员可重置除自己外的启用账号（管理员/教师/院系教务/普通用户/学生）；不能通过该接口修改自己的密码（走个人中心）。临时密码只在重置成功响应中返回一次，前端仅在结果弹窗显示并提供复制，关闭即清空、不写浏览器存储；服务端不落日志/审计、不支持再次查询。**V24 起普通用户、学生、教师与院系教务也可通过邮箱/短信验证码自助找回密码（见 §1.2），管理员重置与线下核验通道仍保留**；密码过期、MFA、登录限流/锁定、演示账号治理、HTTPS/Secure Cookie 仍未实现。被重置用户首次登录后被 `PASSWORD_CHANGE_REQUIRED` 门禁限制在 `/account` 改密；管理员重置后不发送站内通知，需管理员通过安全渠道转交临时密码。
>
> **公开认证页口径（2026-12-29 V24 更新，覆盖 2026-12-28 旧口径）**：`/register` 已开放真实自助注册表单（角色、学生性别/年级、邮箱/手机至少一项）；`/forgot-password` 已开放邮箱/短信验证码两步找回表单，并保留按 `?role=` 的线下指引与管理员重置说明；两页写请求均需 CSRF。`/account` 个人中心仍保留管理员重置后的强制首次改密流程。

## 3. 项目字典

| 方法 | 路径 | 权限 | 请求/说明 |
| --- | --- | --- | --- |
| GET | `/items` | 已登录 | 管理员看全部；其他角色仅启用项目 |
| POST | `/admin/items` | ADMIN | `{code, name, unit, category, description, enabled?}`；`code` 小写字母开头 2~30 位；编码唯一 |
| PUT | `/admin/items/{id}` | ADMIN | 编码不可改；被规则引用时单位不可改（422 `ITEM_UNIT_LOCKED`）且不可停用（422 `ITEM_IN_USE`） |

## 4. 评分规则版本

| 方法 | 路径 | 权限 | 请求/说明 |
| --- | --- | --- | --- |
| GET | `/rule-sets?enabledOnly=` | 已登录 | 管理员可看全部；其他角色仅 `ENABLED` |
| GET | `/rule-sets/{id}` | 已登录 | 非管理员访问草稿返回 404；含规则行、分组、`formalConfig` |
| GET | `/admin/rule-sets/{id}` | ADMIN | 草稿或启用版本详情 |
| POST | `/admin/rule-sets` | ADMIN | 创建 DRAFT；`version` 同编码自动递增；字段见下 |
| PUT | `/admin/rule-sets/{id}` | ADMIN | 仅 DRAFT 可改；ENABLED 返回 409 `RULE_SET_READONLY` |
| POST | `/admin/rule-sets/{id}/validate` | ADMIN | 返回 `{valid, issues[], samples[], weights[], groups[], weightSums[]}` |
| POST | `/admin/rule-sets/{id}/publish` | ADMIN | 校验通过才启用；否则 422 `RULE_VALIDATION_FAILED`，`fieldErrors` 列出问题 |
| POST | `/admin/rule-sets/{id}/clone` | ADMIN | 复制全部规则与正式配置为同编码新版本 DRAFT（原版本不变） |

请求体（`RuleSetRequest`）：

```json
{
  "code": "DEMO_2024",
  "name": "演示规则（程序联调模拟数据）",
  "source": "任务实现文件 DEMO 示例规则",
  "scope": "高校体质健康测试演示 · 第 1 组（DEMO）",
  "roundingMode": "SUM_HALF_UP_1",
  "isDemo": true,
  "formalConfig": null,
  "notes": "模拟数据",
  "rules": [
    { "groupCode": "DEMO", "itemCode": "run50", "unit": "s", "lower": 0, "upper": 8.0, "points": 90, "weight": 0.4 },
    { "groupCode": "DEMO", "itemCode": "run50", "unit": "s", "lower": 8.0, "upper": 9.0, "points": 80, "weight": 0.4 },
    { "groupCode": "DEMO", "itemCode": "run50", "unit": "s", "lower": 9.0, "upper": null, "points": 70, "weight": 0.4 }
  ]
}
```

- `formalConfig`（`isDemo=false` 时必需）：`{maxBonus, cap, grades:[{minTotal, grade}], bonus:[{itemCode, minPoints, bonusPoints}], derived:[{itemCode, offset, components:[{itemCode, factor}]}]}`；`bonus`、`derived` 必须显式为数组（可为空）。缺少任一字段禁止启用正式规则与正式发布。
- 校验规则：区间必须从 0 开始、左闭右开连续覆盖、无重叠无空档、最后一段无上界；两位小数精度下每段存在可录入样例；单位与项目字典一致；同一项目各区间权重一致；按项目去重后权重合计 `1.0000`；派生指标编码必须有规则行且组成项为同分组基础必测项目。

## 5. 批次、录入、评分、复核与更正

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/batches` | 教师（授权班级）/管理员 | 批次列表与统计摘要（学生访问 403） |
| POST | `/classes/{classId}/batches` | 授权教师/管理员 | `{name, term, ruleSetId}`；规则必须已启用；`mode = isDemo ? DEMO : FORMAL`；正式规则创建前再次校验配置 |
| GET | `/batches/{id}` | 授权教师/管理员 | 含 `requiredItems`、`derivedCodes`、`formalConfig`、`stats`、`exemptions` |
| PATCH | `/batches/{id}/status` | 授权教师/管理员 | `{status: "OPEN"｜"CLOSED"}` |
| GET | `/batches/{id}/roster` | 授权教师/管理员 | 名单行：`studentId, login, displayName, groupCode, testId, revision, status, attemptType, total, grade, isCurrent, lockVersion, latestReportStatus, exemptionStatus, exemptionReason` |
| GET | `/batches/{id}/tests?status=&keyword=` | 授权教师/管理员 | 每名学生最新修订的摘要列表 |
| POST | `/batches/{id}/tests` | 授权教师/管理员 | `{studentId, attemptType?: "REGULAR"｜"MAKEUP"}`；已批准免测 409；关闭批次禁止常规建档；常规已有当前发布版须走修订；补测发布时按规则替代当前版 |
| GET | `/tests/{id}` | 授权教师/管理员 | 完整详情：学生/批次/规则信息、`results`（原始值/区间/得分/权重/贡献）、`missingItems`、`breakdown`、`revisions`、`report`、`exemptionStatus`、`canEdit` |
| PUT | `/tests/{id}/results` | 授权教师/管理员 | 全量替换录入值：`{results:[{itemCode, value, unit}]}`；仅 DRAFT/SCORED 可改；数值 >0 且最多两位小数；单位不符 422 `jump.unit`；修改后回到 DRAFT、清空评分并作废旧报告 |
| POST | `/tests/{id}/score` | 授权教师/管理员 | 仅 DRAFT/SCORED；缺项 422 `MISSING_ITEMS`（`fieldErrors` 指出缺失项目编码，`total` 保持空）；规则错误 422 `RULE_CONFIG_ERROR`；成功返回详情（状态 SCORED，保存规则编号/得分/贡献） |
| POST | `/tests/{id}/reports` | 授权教师/管理员 | 仅 SCORED 可发起；返回 `{reportId, status: "PENDING"}`；重复调用返回进行中的任务 |
| POST | `/tests/{id}/review` | 授权教师/管理员 | `{expectedVersion?, comment?}`；版本不一致 409 `VERSION_CONFLICT`；仅 SCORED 可复核；确保存在已完成报告并标记教师预览复核时间；状态 → REVIEWED |
| POST | `/tests/{id}/publish` | 授权教师/管理员 | `{expectedVersion?}`；仅 REVIEWED 且报告已复核可发布；正式规则再次校验；并发/过期版本 409 `VERSION_CONFLICT`；旧当前版归档，新版本成为唯一当前发布版 |
| POST | `/tests/{id}/revisions` | 授权教师/管理员 | `{reason}` 必填；仅当前 PUBLISHED 可创建；复制原始录入值生成新修订 DRAFT（不复制评分/报告）；已有进行中修订 409 `ACTIVE_REVISION_EXISTS` |
| DELETE | `/tests/{id}` | 授权教师/管理员 | 仅 DRAFT 可删除（级联明细），否则 409 `TEST_NOT_DELETABLE` |

> 批次/班级统计分析使用独立接口，见第 13 节；`GET /batches/{id}` 的既有 `stats` 字段语义不变。

**测试详情响应节选**

```json
{
  "id": 1,
  "studentId": 4,
  "studentLogin": "student_a",
  "studentName": "学生甲",
  "revision": 1,
  "status": "SCORED",
  "attemptType": "REGULAR",
  "ruleSetId": 1,
  "ruleSetCode": "DEMO_2024",
  "ruleSetVersion": 1,
  "isDemo": true,
  "total": 86.0,
  "lockVersion": 1,
  "results": [
    {
      "itemCode": "run50", "itemName": "50 米跑", "value": 8.0, "unit": "s",
      "ruleId": 2, "lower": 8.0, "upper": 9.0, "points": 80.0, "weight": 0.4,
      "contribution": 32.0, "derived": false, "components": []
    }
  ],
  "missingItems": [],
  "breakdown": {
    "rawTotal": 86.0, "bonusPoints": 0, "capApplied": 0, "total": 86.0,
    "grade": null, "roundingMode": "SUM_HALF_UP_1", "cap": null, "maxBonus": null
  },
  "report": null
}
```

## 6. CSV 模板、预检与确认导入

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/batches/{batchId}/csv-template` | 授权教师/管理员 | 下载 UTF-8 CSV 模板：表头 `student_login,item_code,value,unit` 与应测学生×必测项目空行（跳过已批准免测学生） |
| POST | `/batches/{batchId}/preview` | 授权教师/管理员 | `multipart/form-data`，字段 `file`；≤1 MB、UTF-8、最多 2000 数据行；返回预检摘要 |
| POST | `/batches/{batchId}/commit` | 授权教师/管理员 | `{previewId, digest}`；校验预检归属、批次、SHA-256 与有效期；已提交则回放原结果 `replayed=true` |

预检响应：

```json
{
  "previewId": "b597a2e0-7e61-4693-9375-817ac3901b44",
  "batchId": 1,
  "filename": "scores.csv",
  "digest": "<sha256 hex>",
  "status": "INVALID",
  "totalRows": 5,
  "validRows": 0,
  "errorCount": 7,
  "errors": [
    {
      "rowNumber": 2,
      "field": "item_code",
      "message": "同一学生（student_c）同一项目（run50）在 CSV 中重复出现，涉及第 2、5 行",
      "relatedRowNumbers": [2, 5],
      "studentLogin": "student_c",
      "itemCode": "run50"
    },
    {
      "rowNumber": 3,
      "field": "unit",
      "message": "「立定跳远」单位应为 cm，收到 m；系统禁止静默换算，请修正后重试",
      "relatedRowNumbers": [],
      "studentLogin": "student_c",
      "itemCode": "jump"
    }
  ],
  "rows": [],
  "expiresAt": "2026-12-24T19:30:00"
}
```

- 行号为 CSV 物理行号，表头为第 1 行，首个数据行为第 2 行。
- 预检逐行校验：列数、必填、学生账号存在/启用/属于本班、项目为必测项（派生指标不可导入）、单位精确匹配、数值 >0 且最多两位小数、同一学生同一项目重复（返回全部行号）、与已有草稿/发布成绩/免测通过状态冲突。
- 合法行存入 `parsed_rows`；`INVALID` 状态禁止提交（422 `PREVIEW_HAS_ERRORS`）。确认导入在一个事务中为无草稿学生新建 DRAFT，或追加到已有 DRAFT；同一预检编号重复提交只产生一组明细。
- 示例文件：`data/demo/demo_scores.csv`（有效）、`data/demo/demo_scores_errors.csv`（含单位 `m`、重复行、精度、未知账号），前端 `public/examples/` 提供下载。

## 7. 报告接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/reports/{id}` | 授权教师/管理员 / 报告对应学生且成绩当前已发布 | 返回报告状态、模型、提示词版本、回退原因、结构化内容；学生响应中 `errorDetail` 置空；越权 403 且不返回内容 |

报告响应 `content` 结构：

```json
{
  "focus": "run50",
  "strength": "jump",
  "facts": ["F1", "F2"],
  "tip": "T01",
  "summary": "立定跳远表现相对较好，可优先关注50 米跑。",
  "source": "TEMPLATE",
  "promptVersion": "v1",
  "generatedAt": "2026-12-24T19:03:10",
  "resolved": {
    "facts": [
      { "code": "F1", "kind": "CURRENT", "itemCode": "run50", "itemName": "50 米跑", "points": "80.0", "text": "50 米跑：80.0 分" },
      { "code": "F2", "kind": "CURRENT", "itemCode": "jump", "itemName": "立定跳远", "points": "90.0", "text": "立定跳远：90.0 分" }
    ],
    "focusName": "50 米跑",
    "strengthName": "立定跳远",
    "tipTitle": "短跑专项练习",
    "tipText": "可采用 30 米加速跑与短距离间歇跑……"
  }
}
```

- `status`：`PENDING`（生成中）、`COMPLETED`（模型生成并通过校验）、`FALLBACK`（固定模板回退，`fallbackReason` 区分原因）、`SUPERSEDED`（重新评分/修改录入值后被替代，不对外返回）。
- 报告绑定修订 `test_id`；只有测试当前已发布时学生才能读取其报告。

## 8. 学生本人接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/me/tests` | STUDENT | 本人当前已发布的各批次成绩摘要（含规则版本、发布时间、报告状态）；不接受他人学号参数 |
| GET | `/me/tests/{id}` | STUDENT | 本人当前已发布成绩详情（单项拆解、加权过程、已发布报告、`levelInfo` 规则等级契约）；他人/未发布/已归档 403 |
| GET | `/me/comparison?baseTestId=&otherTestId=` | STUDENT | 两次本人当前已发布成绩对比；分组、规则版本、项目集合与单位完全一致才 `comparable=true`，否则并列展示并返回原因 |
| GET | `/me/trend?baseTestId=` | STUDENT | 与基准成绩可比的已发布记录趋势点（按发布时间升序）、被排除记录及原因，以及 `levelInfo` 规则等级契约 |
| GET | `/me/batches` | STUDENT | 本人班级批次与最近发布成绩、免测状态 |
| GET | `/me/exemptions` | STUDENT | 本人免测申请列表 |

**学生成绩等级刻度 `levelInfo`**（`StudentTestDetailResponse` 与 `TrendResponse` 均包含，类型为 `RuleLevelInfo`）：

```json
"levelInfo": {
  "levelsEnabled": true,
  "maxTotal": 120,
  "gradeBands": [
    { "name": "优秀", "minTotal": 90 },
    { "name": "良好", "minTotal": 80 },
    { "name": "及格", "minTotal": 60 },
    { "name": "不及格", "minTotal": 0 }
  ],
  "policyNotes": [
    "测试成绩评定达到良好及以上者，方可参加评优与评奖；达到优秀者，方可获体育奖学分。"
  ]
}
```

- `levelsEnabled` 仅当规则版本 `formalConfig.grades` 非空时为 true；`gradeBands` 按 `minTotal` 降序返回，阈值完全从规则配置读取，不在代码中写死 60/80/90；`maxTotal` 取 `formalConfig.cap`，无配置时 100；`policyNotes` 取 `formalConfig.policyNotes` 非空字符串，未配置时返回 `[]`。
- `DEMO_2024`：V28 起配置**演示等级带**（`cap=100`、优秀 90 / 良好 80 / 及格 60 / 不及格 0、`policyNotes` 含演示说明），学生详情/趋势接口 `levelsEnabled=true`，前端当前等级追加“（演示）”并展示说明；**统计分析接口仍按 `describeForAnalytics` 返回 `levelsEnabled=false`、`gradeBands=[]`，不输出优秀率/等级构成**。
- `GB_2014`：`levelsEnabled=true`、`maxTotal=120`、四级 `gradeBands`（优秀 90 / 良好 80 / 及格 60 / 不及格 0），`policyNotes` 含评优评奖/体育奖学分、补测一次、毕业 50 分要求三条官方说明。
- 规则未配置 `grades`（或配置为空/非法）时：`levelsEnabled=false`、`gradeBands=[]`，学生端显示“该规则版本未配置等级”。
- JSON 中的 `120` 与 `120.0`、`90` 与 `90.0` 数值等价；前端按数值读取即可。

## 9. 免测审核

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| POST | `/batches/{batchId}/exemptions` | 学生本人 / 授权教师 / 管理员 | `{reason, studentId?}`；学生只能为本人申请（传他人 `studentId` 403）；批次关闭 409；已有当前发布成绩 409；`PENDING`/`APPROVED` 重复申请 409；被驳回后可重新提交（重置 PENDING） |
| GET | `/batches/{batchId}/exemptions?status=` | 授权教师 / 管理员 | 本批次免测申请；未授权教师 403 |
| POST | `/exemptions/{id}/review` | 授权教师 / 管理员 | `{approved: boolean, comment?}`；非 PENDING 409；批准时若已有当前发布成绩 409 `TEST_ALREADY_PUBLISHED` |
| GET | `/admin/exemptions?status=` | ADMIN | 全部免测申请（最多 300 条） |

## 10. 审计日志

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/admin/audit?limit=100` | ADMIN | 最近审计记录（1~300 条），包含操作人、动作、对象类型/ID、原因与时间 |

统计访问同样写入审计：教师/管理员查看批次分析记 `ANALYTICS_BATCH_VIEW`（`target_type=BATCH`，`target_id=batchId`）；管理员查看全局概览记 `ANALYTICS_OVERVIEW_VIEW`（`target_type=ANALYTICS`）。审计只记录角色、范围、样本量与是否抑制，不记录学生个人明细。

## 11. 典型调用序列

```text
GET  /auth/csrf                         -> token
POST /sessions {login, password}        -> 当前用户
GET  /auth/csrf                         -> 新 token（登录后轮换）
GET  /me                                -> 会话恢复/角色首页

# 教师完成一名学生（API 级流程）
POST /batches/1/preview (file=CSV)      -> previewId, digest, status=READY
POST /batches/1/commit {previewId,digest} -> testIds
POST /tests/{id}/score                  -> total=86.0, results
POST /tests/{id}/reports                -> reportId (PENDING)
GET  /reports/{reportId}                -> FALLBACK (EXTERNAL_DISABLED)
POST /tests/{id}/review {expectedVersion, comment}
POST /tests/{id}/publish {expectedVersion}

# 更正
POST /tests/{id}/revisions {reason}     -> 新修订 DRAFT
PUT  /tests/{newId}/results {...}
POST /tests/{newId}/score
POST /tests/{newId}/reports -> 轮询 -> review -> publish（并发时另一个请求 409 VERSION_CONFLICT）

# 教师查看批次统计（FR-06；口径与字段见第 13 节）
GET  /analytics/teacher/batches/1        -> AnalyticsResponse（scope/ruleSet/sample/metrics/distributions/items/suppressed/dataQuality/notes）
GET  /analytics/admin/overview           -> AdminAnalyticsResponse（仅 ADMIN）
```

## 12. 综合提升平台（growth 模块）

统一前缀 `/api/v1/growth`。全部接口要求已登录会话 + CSRF（写请求带 `X-XSRF-TOKEN`）；错误体沿用 `{code, message, fieldErrors}`，状态码 401/403/404/409/422。

**统一约定**

- **功能开关**：`app.growth.enabled`（环境变量 `GROWTH_ENABLED`）默认 `false`。关闭时除 `GET /growth/status` 外全部返回 `403 GROWTH_DISABLED`，原体测接口不受影响。
- **身份来源**：`/growth/me/**` 一律从会话确定学生本人，不接受 `studentId` 参数；教师端以 `classId`/资源 id 定位并校验班级授权（`CLASS_FORBIDDEN`）。
- **分用途授权**：当前应用提供 4 类用途 `PROFILE`（体质画像与目标模拟）、`TRAINING`（训练计划、打卡与周报）、`NUTRITION`（饮食营养参考：外出就餐/自由查询/食堂选餐）、`LOCATION`（周边运动场所）。未授权调用对应接口返回 `403 CONSENT_REQUIRED`；撤回 `TRAINING` 立即冻结生效计划，撤回 `PROFILE` 撤销待复核周报。数据库 V10 的 CHECK 已允许 6 类（另含 `SCREENING`、`PSYCHOLOGY`），但当前 `GrowthLabels` 尚未开放、后端未强制校验，属于 AI-04 后续/低成本包（扩展筛查、处方、分层报告与综评当前未强制这两类授权）。
- **资格**：训练计划要求存在本人当前已发布成绩且该批次非「免测待审 / 已批准免测」（`NO_PUBLISHED_TEST`、`EXEMPT_PENDING`、`EXEMPT_APPROVED`，在 `status` 中返回原因码）。
- **并发与幂等**：写操作带 `expectedVersion` / `expectedLockVersion` 时按版本校验（`409 VERSION_CONFLICT`）；`POST /me/plans/confirm` 以 `idempotencyKey` 幂等（同键同内容回放，同键不同内容 `409 IDEMPOTENCY_CONFLICT`，预览过期 `409 PREVIEW_EXPIRED`，已确认 `409 PREVIEW_ALREADY_CONFIRMED`，无可行课次 `409 PREVIEW_INFEASIBLE`）。

**主要错误码**

| code | HTTP | 含义 |
| --- | --- | --- |
| `GROWTH_DISABLED` | 403 | 扩展未启用（`GROWTH_ENABLED=false`） |
| `CONSENT_REQUIRED` / `INVALID_PURPOSE` / `INVALID_VERSION` | 403 / 422 | 未开启对应用途授权 / 未知用途 / 版本号过长 |
| `FORBIDDEN`、`CLASS_FORBIDDEN` | 403 | 角色越权 / 非授权班级 |
| `PREVIEW_NOT_FOUND`、`PREVIEW_FORBIDDEN`、`PREVIEW_EXPIRED`、`PREVIEW_INFEASIBLE`、`PREVIEW_ALREADY_CONFIRMED`、`PREVIEW_CORRUPTED` | 404/403/409 | 预览不存在 / 非本人 / 过期 / 无可行安排 / 已确认 / 数据损坏 |
| `IDEMPOTENCY_CONFLICT`、`PLAN_ALREADY_EXISTS`、`PLAN_NOT_FOUND`、`PLAN_NOT_ACTIVE`、`PLAN_PAUSED`、`PLAN_FROZEN`、`PLAN_NOT_PAUSED`、`RESUME_ALREADY_PENDING` | 409/404 | 计划状态与版本约束 |
| `SESSION_NOT_FOUND`、`SESSION_NOT_SCHEDULED`、`SESSION_CANCELLED`、`SESSION_LOGGED`、`SESSION_NOT_ADJUSTABLE`、`SLOT_CONFLICT` | 404/409/422 | 课次状态/冲突 |
| `VERSION_CONFLICT` | 409 | 打卡或调整的版本过期/修改未带当前版本 |
| `NO_LIGHTER_TEMPLATE`、`NOT_LIGHTER`、`NOT_APPROVED_ALTERNATIVE`、`NO_TARGET_SESSION` | 422 | 无已审核较轻替代 / 目标不是更轻模板 / 模板未审核 / 无剩余课次可替换 |
| `ADJUSTMENT_NOT_FOUND`、`ADJUSTMENT_PENDING`、`ALREADY_REVIEWED` | 404/409 | 调整单状态 |
| `SIMULATION_DIRECTION_UNSUPPORTED`、`SIMULATION_NOT_ALLOWED`、`SIMULATION_RULE_ERROR`、`FOCUS_UNSUPPORTED`、`RULE_SET_MISSING` | 422 | 目标模拟被拒（`RANGE` 方向、精度/上下界/白名单不满足、规则不可还原） |
| `TEMPLATE_NOT_FOUND`、`TEMPLATE_CHANGED`、`TEMPLATE_NOT_ENABLED`、`TEMPLATE_NOT_PENDING`、`TEMPLATE_NOT_SUBMITTABLE`、`TEMPLATE_READONLY` | 404/409/422 | 模板治理状态 |
| `DISH_NOT_FOUND`、`DISH_CODE_EXISTS`、`OFFER_NOT_FOUND`、`OFFER_EXISTS` | 404/409/422 | 菜品与供应 |
| `REVIEW_NOT_FOUND`、`REVIEW_NOT_REVOCABLE`、`REVIEW_REVOKED`、`SOURCE_CHANGED`、`NO_PLAN_FOR_WEEK` | 404/409/422 | 周报与来源失效 |
| `MODEL_ROUTE_UNAVAILABLE` | 422 | 手动切换的模型 key 未知或当前不可用（配置不完整/已禁用） |
| `VALIDATION_ERROR` | 422 | 字段校验失败（`fieldErrors`） |

### 12.1 公共

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/growth/status` | 已登录 | `{enabled, featureSwitchNote, consents[], hasPublishedTest, latestTestId, latestBatchName, latestTotal, eligibilityCode, eligibilityMessage, growthModuleVisible}`；任何开关状态均可调用 |
| GET | `/growth/labels` | 已登录 | 字典：用途、维度、方向、时段与时间、场地、器材、计划/打卡/调整/周报状态、食物组、过敏原、餐次、交叉接触（关闭时 403） |
| GET | `/growth/ai/model` | 已登录且 `GROWTH_ENABLED=true` | 当前模型路由状态：`{externalEnabled, mode(AUTO/MANUAL), selectedKey, currentLabel, effectiveOrder[], options[{key,label,provider,model,role,roleLabel}]}`；`options` 首项为 `auto`，其后为主模型 `primary` 与各可用备用模型（如 `zhipu:glm-5.3-flash`）；不返回密钥或接口基址 |
| POST | `/growth/ai/model` | 仅 ADMIN且 `GROWTH_ENABLED=true` | body `{key}`：手动热切换模型（如 `zhipu:glm-5.3-flash`、`primary`，仅用该模型、不自动切换备用）或 `{key:"auto"}` 恢复自动路由；返回切换后的同一状态。全局共享、立即生效、路由状态仅存内存，切换写入 MODEL_ROUTE_SWITCH 审计、重启后端恢复 `AUTO`；未知/不可用 key → 422 `MODEL_ROUTE_UNAVAILABLE`，缺少 key → 422 `VALIDATION_ERROR` |

### 12.2 学生本人端（`/growth/me`）

| 方法 | 路径 | 请求体 | 说明 |
| --- | --- | --- | --- |
| GET | `/consents` | — | 三项用途授权状态（`NOT_GRANTED/ACTIVE/WITHDRAWN`） |
| POST | `/consents/{purpose}/grant` | `{version?}` | 开启或重申授权，返回该用途视图 |
| POST | `/consents/{purpose}/withdraw` | — | 撤回授权（同时冻结计划 / 撤销待复核分析） |
| GET | `/profile?testId=` | — | 体质画像；缺省取本人最新已发布修订；返回 `testId, batchName, total, dimensions[], bodyDimensions[], strengthItems[], focusCandidates[], focusTie, baselineComparable, baselineNote, changes[], notices[]` |
| POST | `/profile/simulate` | `{testId, itemCode, value}` | 目标模拟；返回 `fromValue, toValue, beforePoints, afterPoints, beforeTotal, afterTotal, totalDelta, beforeRangeText, afterRangeText, persisted:false, scenarioNote`；不写库 |
| POST | `/plans/preview` | `{testId?, focus?, days[], slot?, availability[{day,slot}], maxMinutes?, equipment[], venue?, targetSessions?, prescriptionId?}` | 生成周计划预览；普通模式仍需 `focus` 等参数。传 `prescriptionId` 时必须为本人、已发布成绩关联、`APPROVED` 且非 `HIGH` 的指南（否则 `409 PRESCRIPTION_NOT_APPROVED / PRESCRIPTION_HIGH_RISK / PRESCRIPTION_TEST_MISMATCH`）；未显式传 `focus/maxMinutes/targetSessions/时段` 时自动取指南首项、单次时长上限、每周次数及默认可用星期/晚上时段。返回 `previewId, expiresAt, sourceRevision, strategyVersion, focusItemCode, targetSessions, feasible, conflictMessage, sessions[], unfilledReasons[], notes[], prescriptionId, prescriptionSource{...}`；每条 `sessions[]` 与 `session` 带 `prescriptionId, prescriptionGuide, prescriptionSafety[]`，且 `description`/`stopTips` 已写入指南运动类型、强度区间与安全提示 |
| POST | `/plans/confirm` | `{previewId, idempotencyKey}` | 确认计划；预览引用了指南时复验指南状态与 `lock_version`（变更返回 `409 PRESCRIPTION_CHANGED`），落库 `growth_plans.prescription_id` 与 `prescription_snapshot`，并写入每条 `plan_sessions.template_snapshot`；返回 `PlanView`（含 `prescriptionId, prescriptionSource`、快照、版本、状态） |
| GET | `/plans/current` | — | 当前生效计划（`ACTIVE/PAUSED/FROZEN`），无则 `204` |
| GET | `/plans/history` | — | 历史版本列表 |
| GET | `/plans/calendar?from=&to=` | — | 期间课次（含状态、日志摘要） |
| POST | `/plans/{planId}/pause` | `{reasonCode?, note?, expectedLockVersion?}` | 学生主动暂停 |
| POST | `/plans/{planId}/resume-request` | `{note?}` | 申请恢复（创建 `RESUME` 调整单，需教师确认） |
| POST | `/plans/{planId}/adjustments` | `{type, sessionId?, templateCode?, note?}` | 提交调整申请：`LIGHTER`（较轻替代）/`REST`（休息）/`MANUAL`（人工调整） |
| POST | `/sessions/{sessionId}/log` | `{outcome, actualMinutes?, rpe?, discomfort?, reasonCode?, expectedVersion?}` | 打卡；返回 `session`（含 `prescriptionId, prescriptionGuide, prescriptionSafety[]` 与写入指南要点的 `description/stopTips`）、`decisionCode, decisionMessage, planPaused, pausedNow, loadUnits, planLoadUnits, planLoadComplete, lighterCandidates[], recommendedAction, adjustmentHint` |
| POST | `/sessions/{sessionId}/reschedule` | `{newDate, slot, expectedVersion}` | 改期（写入 `session_reschedules`） |
| POST | `/meals/recommend` | `{date?, mealType, budgetCents, allergens[], avoidDishCodes[], maxResults?}` | 食堂搭配；返回 `feasible, message, missingGroups[], combos[{items[], totalPriceCents, coveredGroups[], explanation, cautions[]}], availableItems[], excludedReasons[], notices[]`；`items[]` 含过敏原、交叉接触与菜品档案的每份营养成分表 `nutrition{servingSizeG, energyKcal, proteinG, fatG, carbG, sodiumMg}`（未维护为 `null`） |
| POST | `/meals/swap` | `{date?, mealType, budgetCents, allergens[], avoidDishCodes[], lockedOfferIds[], replaceOfferId}` | 锁定两道换一道并重校验整餐 |
| POST | `/meals/selections` | `{date, mealType, offerIds[]}` | 记录本次选择（不保存预算与忌口） |
| POST | `/meals/nutrition/estimate` | `{offerIds[]}` 或 `{foodText}`（二选一） | 营养估算（蛋白质/脂肪，2026-12-24 增量）。`offerIds` 为 1~4 道在售供应；`foodText` 为自由输入（≤120 字，按 `、，,;；` 或换行分项，≤8 项）。返回 `mode(OFFER/TEXT), items[{name, proteinG, fatG, known}], totalProteinG, totalFatG, source(MODEL/LOCAL), modelName, fallbackReason, fallbackDetail, durationMs, promptVersion, notices[]`。模型调用带路由：自动模式（`mode=AUTO`）下主模型失败（如 DeepSeek 余额不足 HTTP 402）时自动切换备用模型（默认智谱 `glm-5.3-flash`），成功则 `source=MODEL` 且 `modelName` 为实际应答模型、`notices` 含自动切换说明；手动模式（`mode=MANUAL`，见 12.1 `POST /growth/ai/model`）下仅调用所选模型、不自动切换备用，成功时 `notices` 写入“已手动切换至模型 ……”；全部模型失败或输出不合规时回退本地食物成分表（`LOCAL`，未收录食物 `known=false`、数值 `null` 且不计入合计）；不落库、不写审计、不改变推荐结果；需 `NUTRITION` 授权（否则 403 `CONSENT_REQUIRED`） |
| GET | `/reviews?weekStart=` | — | 周报：`stats, cards[], sessions[], reviewId, reviewStatus, explanationVisible, explanation, retestOptions[], notices[], prescriptionId, prescriptionSource`；关联指南时 `cards[]` 含 `CARD_PRESCRIPTION_SOURCE`，说明指南编号、复核教师、运动类型/强度区间与安全提示 |
| POST | `/reviews/generate` | `{weekStart?, baseTestId?, otherTestId?}` | 生成/更新确定性卡片与解释（`PENDING_REVIEW`；候选唯一直接规则渲染，多候选且模型开启才调用模型） |
| GET | `/reviews/history` | — | 本人周报记录列表 |
| POST | `/reviews/{reviewId}/revoke` | — | 撤回本人周报 |

### 12.3 教师端（`/growth/teacher`）

| 方法 | 路径 | 请求体 | 说明 |
| --- | --- | --- | --- |
| GET | `/adjustments?classId=&status=` | — | 授权班级调整/恢复申请队列（返回 `{items[]}`） |
| POST | `/adjustments/{id}/review` | `{decision, comment?, expectedVersion?}` | 审核：同意/拒绝（含恢复确认） |
| GET | `/reviews?classId=&status=` | — | 周报解释复核队列（`ReviewView` 含 `prescriptionId, prescriptionSource` 及 `cards[]` 中的 `CARD_PRESCRIPTION_SOURCE`，教师复查可追溯来源指南） |
| POST | `/reviews/{id}/review` | `{decision, comment?}` | 复核：通过后学生才可见解释正文；驳回记录意见 |
| GET | `/classes/{classId}/growth-summary?weekStart=` | — | 班级周汇总：`suppressed, suppressMessage, participantCount, planCount, dueSessions, doneSessions, partialSessions, completionRateText, commonFocusItems[], pendingAdjustments, pendingReviews, notices[]`；教师端参与人数 `<5` 时 `suppressed=true`；管理员治理视角可查看聚合计数且小样本查看写审计日志（2026-12-25 角色细化） |
| GET | `/templates?status=` | — | 模板列表（只读） |
| POST | `/templates/{id}/review` | `{decision, comment?, expectedLockVersion?}` | 审核模板（启用/驳回） |
| POST | `/templates/{id}/disable` | `{expectedLockVersion?}` | 下架模板（冻结引用中的计划） |

### 12.4 管理员端（`/growth/admin`）

| 方法 | 路径 | 请求体 | 说明 |
| --- | --- | --- | --- |
| GET | `/templates?status=` | — | 模板列表 |
| POST | `/templates` | `TemplateRequest` | 新建草稿模板 |
| PUT | `/templates/{id}` | `TemplateRequest` | 修改草稿/被驳回模板 |
| POST | `/templates/{id}/submit` | `{expectedLockVersion?}` | 提交教师审核 |
| GET | `/dishes` | — | 菜品列表（含每份营养成分表字段 `servingSizeG, energyKcal, proteinG, fatG, carbG, sodiumMg`，未维护为 `null`） |
| POST | `/dishes` | `{code, name, stall, foodGroup, groupMapping[], ingredients, allergens[], allergenInfoComplete, crossContact, servingSizeG?, energyKcal?, proteinG?, fatG?, carbG?, sodiumMg?, enabled?, expectedLockVersion?}` | 新建菜品；营养成分表可选：填写时能量/蛋白质/脂肪/碳水必填、钠与每份重量可选，非负且最多 1 位小数（重量 0~2000 整数、能量 ≤5000、蛋白/脂肪/碳水 ≤500、钠 ≤20000），不维护须全部留空 |
| PUT | `/dishes/{id}` | 同上 | 修改菜品（含过敏原信息完整性、交叉接触、每份营养成分表；全量覆盖，留空营养字段即清空为未维护） |
| GET | `/offers?date=&mealType=` | — | 供应列表（联表返回所属菜品的过敏原、交叉接触与每份营养成分表字段） |
| POST | `/offers` | `{dishId, offerDate, mealType, stall, priceCents, status?, reverify?, expectedLockVersion?}` | 新增供应（写入核验时间 `verified_at`） |
| PUT | `/offers/{id}` | 同上 | 调价 / 售罄 / 重新核验 |

`TemplateRequest` 字段：`code, name, category, targetItemCode, targetDimension, venue, equipment[], difficulty, description, instructions, warmup, cooldown, durationMinutes, intensityLow, intensityHigh, recoveryHours, alternatives[], stopTips, source, expectedLockVersion?`。

### 12.5 典型调用序列（学生甲一周闭环）

```text
GET  /growth/status                                   -> enabled=true, consents=NOT_GRANTED
POST /growth/me/consents/PROFILE/grant {version:"v1"}
POST /growth/me/consents/TRAINING/grant
POST /growth/me/consents/NUTRITION/grant

GET  /growth/me/profile?testId=102                    -> 86.0；SPEED/EXPLOSIVE 已测，其余未测
POST /growth/me/profile/simulate {testId:102, itemCode:"run50", value:7.99}
                                                      -> beforeTotal 86.0, afterTotal 90.0, totalDelta 4.0, persisted=false

POST /growth/me/plans/preview {focus:"run50", days:[2,4], slot:"EVENING", maxMinutes:20,
                               equipment:[], venue:"TRACK", targetSessions:2}
                                                      -> previewId, sessions[], unfilledReasons[], expiresAt
# 按已审核训练指南一键生成（只传 prescriptionId，可另传条件覆盖默认时段/场地/器材）：
POST /growth/me/plans/preview {prescriptionId:301}
                                                      -> previewId, targetSessions, sessions[]（每课次带
                                                         prescriptionId/prescriptionGuide/prescriptionSafety 与指南版 description/stopTips）,
                                                         prescriptionSource（复核教师、运动类型、强度区间、安全提示）
POST /growth/me/plans/confirm {previewId, idempotencyKey:"a-2026w52-1"}
                                                      -> PlanView(id, status ACTIVE, prescriptionId, prescriptionSource, sessions 含快照)

POST /growth/me/sessions/{sessionId}/log {outcome:"DONE", actualMinutes:15, rpe:7, discomfort:false}
                                                      -> decisionCode EASE_WITH_ALTERNATIVE, loadUnits 105,
                                                         lighterCandidates[], recommendedAction CONFIRM_LIGHTER_OR_REST
POST /growth/me/plans/{planId}/adjustments {type:"LIGHTER", sessionId, templateCode:"SPRINT_ARM", note}
                                                      -> PENDING -> 教师 POST /growth/teacher/adjustments/{id}/review {decision:"APPROVE"}

POST /growth/me/meals/recommend {mealType:"LUNCH", budgetCents:1000, allergens:[]}
                                                      -> combos[]（三类覆盖，totalPriceCents ≤ 1000）
POST /growth/me/meals/swap {mealType:"LUNCH", budgetCents:1000, lockedOfferIds:[a,b], replaceOfferId:c}
POST /growth/me/meals/selections {date, mealType, offerIds:[...]}
# 以下 POST /growth/ai/model 仅限 ADMIN，学生与教师只读
GET  /growth/ai/model                                 -> mode AUTO, effectiveOrder [deepseek-flash, glm-5.3-flash]
POST /growth/ai/model {key:"zhipu:glm-5.3-flash"}     -> mode MANUAL, selectedKey zhipu:glm-5.3-flash, effectiveOrder [glm-5.3-flash]
POST /growth/ai/model {key:"auto"}                    -> mode AUTO（恢复主模型失败自动切备用）
POST /growth/me/meals/nutrition/estimate {offerIds:[6,9]}
                                                      -> mode OFFER, source MODEL, modelName glm-5.3-flash（主模型 DeepSeek 402 → 自动路由智谱备用模型）
POST /growth/me/meals/nutrition/estimate {foodText:"米饭一碗、鸡胸肉 150 克、卤蛋一个"}
                                                      -> mode TEXT, source MODEL, totalProteinG 45.2, totalFatG 8.6（全部模型失败时才回退 LOCAL）

POST /growth/me/reviews/generate {weekStart, baseTestId:101, otherTestId:102}
                                                      -> reviewStatus PENDING_REVIEW, explanationVisible=false
教师 POST /growth/teacher/reviews/{id}/review {decision:"APPROVE", comment}
GET  /growth/me/reviews?weekStart=...                 -> explanationVisible=true, explanation{templateText, tipText, source, modelName, fallbackReason}
```

### 12.6 关键响应字段示例（节选，字段名与实测一致）

```json
// POST /growth/me/profile/simulate（A1 实测）
{
  "testId": 102, "itemCode": "run50", "itemName": "50 米跑", "unit": "s", "direction": "LOWER",
  "fromValue": 8.00, "toValue": 7.99, "reachable": true,
  "beforePoints": 80, "afterPoints": 90, "beforeTotal": 86.0, "afterTotal": 90.0, "totalDelta": 4.0,
  "persisted": false,
  "notes": ["情景计算不写回成绩、报告或历史记录，也不预测训练效果", "8.00 秒档需填 7.99 秒 ..."]
}

// POST /growth/me/sessions/{id}/log（A5 实测）
{
  "decisionCode": "EASE_WITH_ALTERNATIVE",
  "decisionMessage": "本次自报用力程度（RPE 7）高于模板上限（6）：可选择已审核的较轻替代或休息，确认后才会调整下一次安排。",
  "planPaused": false, "pausedNow": false,
  "loadUnits": 105, "planLoadUnits": 105, "planLoadComplete": true,
  "recommendedAction": "CONFIRM_LIGHTER_OR_REST",
  "lighterCandidates": [{"code": "SPRINT_ARM", "name": "...", "intensityHigh": 4}]
}

// POST /growth/me/meals/nutrition/estimate（2026-12-24 实测：主模型 DeepSeek 返回 402 后自动路由到备用模型 glm-5.3-flash）
{
  "mode": "OFFER",
  "items": [
    {"name": "米饭", "proteinG": 5.0, "fatG": 0.6, "known": true},
    {"name": "番茄炒蛋", "proteinG": 13.0, "fatG": 15.0, "known": true}
  ],
  "totalProteinG": 18.0, "totalFatG": 15.6,
  "source": "MODEL", "modelName": "glm-5.3-flash",
  "fallbackReason": null, "fallbackDetail": null,
  "durationMs": 4149, "promptVersion": "nutrition-estimate-v1",
  "notices": [
    "蛋白质与脂肪为估算值，……不构成营养、医疗、减重或补剂建议……",
    "估算按食堂常规一份计算，不影响推荐排序、预算与过敏原筛选结果。",
    "主模型 deepseek-flash 调用失败，已自动切换至备用模型 glm-5.3-flash（zhipu）。",
    "本次结果由模型 glm-5.3-flash 估算，并通过服务端字段与数值范围校验；模型不参与推荐排序与过敏原判断。"
  ]
}
// 全部模型均失败或模型输出不合规时（如仅配置 DeepSeek 且 402）：回退本地食物成分表
// source=LOCAL, modelName=local-food-table-v1, fallbackReason=HTTP_ERROR, fallbackDetail="模型 deepseek-flash 调用失败：模型服务返回 HTTP 402"；未收录食物 known=false 且不计入合计。

// POST /growth/ai/model {key:"zhipu:glm-5.3-flash"} 手动热切换后（2026-12-24 实测）：仅调用所选模型，不再显示“自动切换”提示
{
  "mode": "MANUAL", "selectedKey": "zhipu:glm-5.3-flash",
  "currentLabel": "手动指定：glm-5.3-flash（zhipu） · 仅使用该模型，不自动切换",
  "effectiveOrder": ["glm-5.3-flash"],
  "options": [
    {"key": "auto", "label": "自动路由（主模型失败自动切备用）", "role": "AUTO", "roleLabel": "自动路由"},
    {"key": "primary", "label": "deepseek-flash（DeepSeek · 主模型）", "role": "PRIMARY", "roleLabel": "主模型"},
    {"key": "zhipu:glm-5.3-flash", "label": "glm-5.3-flash（智谱 · 备用模型）", "role": "FALLBACK", "roleLabel": "备用模型"}
  ]
}
// 随后 POST /growth/me/meals/nutrition/estimate {offerIds:[6,9]} 实测：
// source=MODEL, modelName=glm-5.3-flash, totalProteinG=18.7, totalFatG=18.6, durationMs=4446；
// notices 含“已手动切换至模型 glm-5.3-flash（zhipu），本次仅使用该模型，不自动切换备用模型。”
// 手动切到主模型（POST {key:"primary"}，DeepSeek 仍返回 402）时不再回退智谱：
// source=LOCAL, modelName=local-food-table-v1, fallbackReason=HTTP_ERROR, fallbackDetail="模型 deepseek-flash 调用失败：模型服务返回 HTTP 402", durationMs=498
```

> 周报解释在复核前 `explanationVisible=false`，`explanation` 中的解释正文不下发；教师复核通过后才返回 `conclusionText/templateText/tipText` 与 `source`（`TEMPLATE`/`MODEL`/`FALLBACK`）、`modelName`、`fallbackReason`、`durationMs`。

### 12.7 食物营养库与饮食营养查询（2026-12-25 新增，V13）

营养数据三层取数：**菜品档案（每份）→ 后台食物营养库 `food_library`（每 100 克按份量折算）→ 大模型估算（仅未收录且外部模型启用时）**。代码内不写死任何食物数据；食物营养库与营养查询不依赖食堂、班级或学生身份（普通市民角色尚未开放）。

#### 管理端：食物营养库（2026-12-26 AUD-06 收口：`GET` 为 `requireStaff` 只读，供 TEACHER/ADMIN 查看；`POST`/`PUT`/`llm-lookup` 仅 `ADMIN`，教师调用返回 403 `FORBIDDEN`）
| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/v1/growth/admin/foods?keyword=&category=` | 列表（TEACHER/ADMIN 只读）；`keyword` 匹配名称/别名（≤30 字），`category` 取 `STAPLE/PROTEIN/VEGETABLE/FRUIT/DAIRY/DRINK/SNACK/MIXED/OTHER` |
| `POST /api/v1/growth/admin/foods` | 仅 ADMIN 手动新增（`source` 省略或 `ADMIN`）；名称唯一 |
| `PUT /api/v1/growth/admin/foods/{id}` | 仅 ADMIN 修改；必须携带 `expectedLockVersion`，冲突返回 409 `LOCK_CONFLICT`；更新保留原来源与模型名 |
| `POST /api/v1/growth/admin/foods/llm-lookup` | 仅 ADMIN 调用大模型检索营养草稿（不自动入库，管理员确认后再 `POST /admin/foods`，`source=LLM` 且必须带 `modelName`） |

`FoodRequest` 字段：`name`（≤30）、`aliases[]`（≤5 个，每个≤20）、`category`、`energyKcal100g`（0~900）、`proteinG100g`/`fatG100g`/`carbG100g`（0~100）、`sodiumMg100g`（可空 0~20000）、`defaultServingG`（1~2000 整数）、`servingLabel`（≤10）、`servings[{label,grams}]`（≤4）、`allergens[]`（`NONE/EGG/SOY/PEANUT/GLUTEN/MILK/FISH/SHELLFISH/NUTS`）、`allergenInfoComplete`、`enabled`、`expectedLockVersion`（修改必填）、`source`（`ADMIN`/`LLM`）、`modelName`（`LLM` 必填≤80）。数值最多 2 位小数。

`FoodView` 字段：`id, name, aliases[], category, categoryLabel, energyKcal100g, proteinG100g, fatG100g, carbG100g, sodiumMg100g, defaultServingG, servingLabel, servings[], allergens[], allergenLabels[], allergenInfoComplete, source, sourceLabel, modelName, enabled, lockVersion, createdAt, updatedAt`。

大模型检索：
```jsonc
// POST /growth/admin/foods/llm-lookup  { "names": ["黄焖鸡米饭", "螺蛳粉"] }  // 1~5 个、不重复、每个≤30 字
// 200 -> { "modelName": "glm-5.3-flash", "provider": "zhipu", "durationMs": 23423,
//          "items": [ { "name": "黄焖鸡米饭", "aliases": [...], "category": "MIXED", "energyKcal100g": 145.0,
//                       "proteinG100g": 6.5, "fatG100g": 5.2, "carbG100g": 19.5, "sodiumMg100g": 450.0,
//                       "defaultServingG": 550, "servingLabel": "一份", "servings": [{"label":"一份","grams":550}],
//                       "allergens": ["SOY","GLUTEN"], "allergenInfoComplete": false, "note": "..." } ] }
// 422 MODEL_UNAVAILABLE   外部大模型未启用（MODEL_EXTERNAL_ENABLED=false）或配置缺失，提示手动录入
// 422 MODEL_CALL_FAILED   主备模型均调用失败
// 422 MODEL_OUTPUT_INVALID 模型输出未通过校验（NON_JSON / EXTRA_FIELD / ITEM_COUNT_MISMATCH / ITEM_NAME_MISMATCH / OUT_OF_RANGE / BANNED_CONTENT 等）
// 422 VALIDATION_ERROR     names 为空、重复、超 5 个或名称过长
```
提示词版本 `food-lookup-v1`；输出必须为纯 JSON 且只含 `items`，条目数量/顺序/名称与输入一致，字段白名单为 `name, aliases, category, energyKcal100g, proteinG100g, fatG100g, carbG100g, sodiumMg100g, defaultServingG, servingLabel, servings, allergens, allergenInfoComplete, note`；`note` 不超过 80 字且禁止治疗/排毒/节食等表述。

#### 学生端（及未来通用身份）：外出就餐食物浏览与营养查询

**`GET /api/v1/growth/me/nutrition/foods?keyword=&category=`**（2026-12-25 补充，外出就餐一等场景）：返回**启用中**的 `FoodView[]`（最多 120 条），供学生端「外出就餐」页点选校外餐馆、外卖、宿舍自选食物并按份量组合这一餐；`keyword` 匹配名称/别名（≤30 字），`category` 取值同上，非法类别返回 422 `VALIDATION_ERROR`。与 `/me/nutrition/lookup` 一样受 `GROWTH_ENABLED`、学生身份与 `NUTRITION` 用途授权约束（未授权 403 `CONSENT_REQUIRED`）；停用食物不会返回；组合只在页面本地计算，不保存、不写日志。

`POST /api/v1/growth/me/nutrition/lookup`（与既有 `POST /api/v1/growth/me/meals/nutrition/estimate` 等价），`offerIds`（食堂在售供应，1~4 道）与 `foodText`（自由输入，最多 8 项，可带份量如“米饭一碗”“鸡胸肉 150 克”“苹果两个”）二选一。

`NutritionItemView`：`name, known, source`（`DISH` 菜品档案 / `LIBRARY` 食物营养库 / `MODEL` 大模型估算 / `UNKNOWN` 未收录）、`sourceLabel, matchedName, grams, energyKcal, proteinG, fatG, carbG, sodiumMg`，以及 **`allergens[]`（过敏原编码）、`allergenLabels[]`（中文名，取 `GrowthLabels.ALLERGEN_LABELS`）、`allergenInfoComplete`**（2026-12-25 补充）。过敏原只来自菜品档案或后台食物营养库：`DISH`/`LIBRARY` 保留标注并把 `NONE` 占位过滤为空数组；`MODEL` 与 `UNKNOWN` 不判断过敏原，`allergens=[]` 且 `allergenInfoComplete=false`。  
`NutritionEstimateResponse`：`mode, items[], totalEnergyKcal, totalProteinG, totalFatG, totalCarbG, totalSodiumMg, source`（`LIBRARY`/`MODEL`/`UNKNOWN`）、`modelName, fallbackReason, fallbackDetail, durationMs, promptVersion`（`nutrition-estimate-v2`）、`notices[]`（新增过敏原口径提示：“过敏原提示仅取自菜品档案或后台食物营养库中已标注的信息……大模型估算项不判断过敏原；外出就餐、外卖请以商家或包装标识为准”）。

```jsonc
// 实测：POST /growth/me/nutrition/lookup { "foodText": "米饭一碗、苹果一个、鸡胸肉 150 克" }
// 200 -> totalEnergyKcal 528, totalProteinG 37.0, totalFatG 4.5, totalCarbG 80.2, totalSodiumMg 355.2, source "LIBRARY", modelName null
//        items[0] { name:"米饭一碗", matchedName:"米饭", grams:200, source:"LIBRARY", sourceLabel:"食物营养库", energyKcal:232, proteinG:5.2, fatG:0.6, carbG:51.8, sodiumMg:2, allergens:[], allergenLabels:[], allergenInfoComplete:true }
// 实测（2026-12-25 补充过敏原）：“螺蛳粉一碗、米饭一碗、番茄炒蛋 200 克”→ totalEnergyKcal 974.4、totalProteinG 29.4；
//        items[0] 螺蛳粉一碗：grams 500、energyKcal 600、allergens ["PEANUT","SOY"]、allergenLabels ["花生","大豆"]、allergenInfoComplete false
//        items[2] 番茄炒蛋 200 克：energyKcal 142.4、allergenLabels ["蛋类"]、allergenInfoComplete true
// 未收录食物：外部模型启用时 source=MODEL（如 glm-5.3-flash 估算，grams 为 null，过敏原不判断）；外部模型关闭或输出不合规时 known=false、source=UNKNOWN，不计入合计。
```

`GET /api/v1/growth/labels` 新增字典：`foodCategories`、`foodSources`（`SEED/ADMIN/LLM`）、`nutritionItemSources`（`DISH/LIBRARY/MODEL/UNKNOWN`）；`purposes.NUTRITION` 名称与说明为“饮食营养参考（校内外）与食堂选餐”（含浏览食物营养库组合外出就餐、自由输入查询与食堂选餐），食堂推荐（`/me/meals/recommend`）行为不变。

前端页面（2026-12-25 补充）：`StudentGrowthMeals.vue` 顶部按场景切换「外出就餐 / 自由查询 / 食堂选餐（可选）」，默认进入外出就餐；支持按名称/别名搜索、按类别筛选、勾选忌口过敏原做本地命中提醒、最多 8 项食物组合、份量（常见份量或自定义克数）实时折算合计与过敏原提醒，并可一键带入自由查询核对；组合不保存。`AdminGrowthFoodLibrary.vue` 为校内外通用食物数据后台，管理员可手动维护或大模型检索入库。

## 13. 统计分析与可视化（FR-06 阶段 1 + 阶段 2 核心）

> 实现说明：教师批次分析、学生等级契约、小样本抑制与后端测试已实现；管理员全局概览接口、规则版本覆盖/模型质量聚合，以及管理员前端分析页 `/admin/analytics`、教师/管理员 CSV/PNG 导出与浏览器打印已随本次代码提供；教师/管理员统计访问和管理员小样本审计字段已落库并由测试覆盖。性能基准：冻结基线（`bcbde21`）证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；未更新落盘报告），12-26 01:25 历史落盘报告 329.9 ms；post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c；目标 ≤1,000 ms。审计规程的校方确认与 A17 剩余验收仍属后续，不宣称全部完成。
> 与早期草案的差异：实际路径是 `/analytics/teacher/batches/{batchId}`（不是 `/batches/{id}/analytics`）；学生等级字段是 `levelInfo`（不是 `gradeScale`）；教师聚合返回 `AnalyticsResponse`（不是 `BatchAnalyticsView`）。字段对照见 13.5，前端与测试以本节为准。

### 13.1 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/analytics/teacher/batches/{batchId}` | 授权教师（本班）/ ADMIN | 返回 `AnalyticsResponse`；对象级权限沿用 `AccessService.requireStaffBatchAccess`：教师仅已授权班级，管理员按既有治理范围。未授权教师 403 `CLASS_FORBIDDEN`，批次不存在 404 `BATCH_NOT_FOUND`，未登录 401，学生 403；查看写审计 `ANALYTICS_BATCH_VIEW` |
| GET | `/analytics/admin/overview?ruleSetId=&term=&classId=&dimension=` | ADMIN | 返回 `AdminAnalyticsResponse`；`dimension` 取 `CLASS`（默认）/`MAJOR`/`YEAR`/`GRADE`，非法值回退 `CLASS`；按所选规则版本为每个班级取最新批次；写审计 `ANALYTICS_OVERVIEW_VIEW` |

### 13.2 口径（A13/A15）

- **数据源**：只取当前发布版 `tests.is_current=1 AND status='PUBLISHED'`；草稿、已评分、已复核、已归档、被替代修订及其他非当前记录一律不进入统计。已批准免测学生（`APPROVED`）不计入已测与有效样本；待审核免测（`PENDING`）仍计入应测。
- **样本**（`sample`，与 `BatchStats` 口径一致）：
  - `totalStudents`：班级在册学生数；
  - `exempt`：免测审核通过（`APPROVED`）人数；
  - `pendingExemption`：免测待审核（`PENDING`）人数；
  - `expected = totalStudents - exempt`（应测）；
  - `tested`：当前发布版且未批准免测的学生数；
  - `validPublished`：当前发布版中总分非空且未批准免测的学生数，作为所有比例的分母；
  - `pendingMakeup = expected - tested`（待补测/待录入）。
- **小样本抑制**：`validPublished < 5`（含 0 人）时 `suppressed=true`，`metrics=null`、`distributions.grades=[]`、`distributions.scoreBands=[]`、`items=[]`；`suppressionReason` 区分空态（0 人：“当前暂无有效的已发布成绩，无法生成统计。”）与小样本（1~4 人：“有效已发布样本不足 5 人，已隐藏汇总指标与图表。”）；`sample` 与 `dataQuality` 仍返回，不得用 0% 代替无数据。
- **等级**：统计分析侧 `ruleSet.levelInfo.levelsEnabled` 仅在规则版本**非 DEMO** 且 `formalConfig.grades` 非空时为 true；`maxTotal` 取 `formalConfig.cap`，无配置时 100；`gradeBands` 为规则配置的等级下限（按 `minTotal` 降序）。
  - `DEMO_2024`：统计口径强制 `levelsEnabled=false`、`gradeBands=[]`、`maxTotal=100`；`passRate/goodRate/excellentRate/failRate=null`，`distributions.grades=[]`，`metrics.note` 说明未配置等级；`scoreBands` 仍按 0~100 展示。注意：学生端 `me/tests`、`me/trend` 的 DEMO `levelInfo` 返回演示等级带（见第 8 节），两者口径刻意不同。
  - `GB_2014`：`levelsEnabled=true`、`maxTotal=120`、四级 `gradeBands`；`passRate`/`goodRate`/`excellentRate`/`failRate` 的阈值分别取规则中 `及格`（或 `合格`）/`良好`/`优秀` 的 `minTotal`（GB 为 60/80/90），由总分计算分子；`metrics.note=null`。
- **等级构成** `distributions.grades[]`：`{name, count, ratio}`；按 `gradeBands` 顺序输出（含 0 人等级），`ratio=count/validPublished`（0~1，四位小数）；无等级配置时为空数组。
- **分数段** `distributions.scoreBands[]`：`{name, count, ratio}`；区间随 `maxTotal` 动态生成：
  - 100 分：`0–59.9 / 60–69.9 / 70–79.9 / 80–89.9 / 90–100`；
  - 120 分：`0–59.9 / 60–69.9 / 70–79.9 / 80–89.9 / 90–99.9 / 100–109.9 / 110–120`；
  - 上限不足 60 时合并为 `0–maxTotal` 单段；末段包含满分端点，0 分落入首段；各段人数之和等于 `validPublished`。
- **单项** `items[]`：`{itemCode, itemName, unit, applicable, n, missing, averagePoints, passRate}`：
  - `applicable`：本批当前发布版中、所在分组规则配置了该项目的学生数（如国标男生组只有 `run1000`、女生组只有 `run800`，不互相计为缺测）；
  - `n`：上述适用学生中该项已有有效得分（`results.points` 非空）的人数，是 `averagePoints` 与 `passRate` 的分母；
  - `missing = applicable - n`：适用但缺测人数；缺测不进入分母、不补 0；
  - `averagePoints`：`n` 人单项得分均值（1 位小数），`n=0` 时为 `null`；
  - `passRate`：`{value, numerator, denominator}`，`numerator` 为单项得分 ≥60 的人数，`denominator=n`；`n=0` 时为 `null`；
  - 项目按项目字典 `display_order` 排序；只要分组配置了该项目，即使 `n=0` 也会列出并显示 `missing`，但 `averagePoints`/`passRate` 保持 `null`（不补 0）。
- **数据质量**：`dataQuality.students` 为在册学生数，`missingSex`/`missingGrade` 为 `users.sex`/`users.grade` 为空的学生数（按在册学生计，含免测学生）；当前响应没有 `missingResults` 字段，单项层面的缺测由 `items[].missing` 表达。
- **隐私**：响应只含聚合计数、比例与规则版本信息，不返回学生姓名、学号、个人排名、个人明细或单项个人得分；教师/管理员查看均写审计。管理员 `groups[]` 为分组聚合；分组 `validPublished < 5` 时该组 `passRate/goodRate/excellentRate/averageTotal` 均为 `null` 且 `suppressed=true`，只保留 `sample` 计数用于展示 n。
- **舍入**：`Rate.value` 与 `Count.ratio` 为 0~1、四位小数（HALF_UP）；`averageTotal` 与 `averagePoints` 保留 1 位小数；人数为整数。

### 13.3 `AnalyticsResponse` 响应示例（合成夹具实测节选）

DEMO 批次（无等级配置；`AnalyticsIntegrationTest` 测试库合成夹具）：

```json
{
  "scope": { "role": "TEACHER", "classId": 1, "className": "2024级 社会体育指导与管理 1 班", "batchId": 1, "batchName": "2026 年秋季学期模拟体测", "term": "2026-2027 学年第一学期" },
  "ruleSet": {
    "id": 1, "code": "DEMO_2024", "name": "演示规则（程序联调模拟数据）", "version": 1, "demo": true,
    "levelInfo": { "levelsEnabled": false, "maxTotal": 100, "gradeBands": [] }
  },
  "generatedAt": "2026-12-26T00:52:48",
  "sample": { "totalStudents": 5, "exempt": 0, "pendingExemption": 0, "expected": 5, "tested": 5, "validPublished": 5, "pendingMakeup": 0 },
  "metrics": {
    "completionRate": { "value": 1.0000, "numerator": 5, "denominator": 5 },
    "passRate": null, "goodRate": null, "excellentRate": null, "failRate": null,
    "averageTotal": 79.0, "note": "该规则版本未配置等级，不显示及格率、良好率、优秀率与等级构成。"
  },
  "distributions": {
    "grades": [],
    "scoreBands": [
      { "name": "0–59.9", "count": 0, "ratio": 0.0000 },
      { "name": "60–69.9", "count": 0, "ratio": 0.0000 },
      { "name": "70–79.9", "count": 2, "ratio": 0.4000 },
      { "name": "80–89.9", "count": 3, "ratio": 0.6000 },
      { "name": "90–100", "count": 0, "ratio": 0.0000 }
    ]
  },
  "items": [
    { "itemCode": "run50", "itemName": "50 米跑", "unit": "s", "applicable": 5, "n": 5, "missing": 0, "averagePoints": 80.0, "passRate": { "value": 1.0000, "numerator": 5, "denominator": 5 } },
    { "itemCode": "jump", "itemName": "立定跳远", "unit": "cm", "applicable": 5, "n": 5, "missing": 0, "averagePoints": 90.0, "passRate": { "value": 1.0000, "numerator": 5, "denominator": 5 } }
  ],
  "suppressed": false,
  "suppressionReason": null,
  "dataQuality": { "students": 5, "missingSex": 3, "missingGrade": 5 },
  "notes": [
    "统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。",
    "有效样本：当前发布版总分非空且未批准免测的学生；比例分母均为有效样本数。",
    "该规则版本为 DEMO 模拟数据，仅用于演示，不能作为正式评分标准。",
    "该规则版本未配置等级，等级构成与等级类比率不显示。"
  ]
}
```

GB_2014 批次（有等级配置，总分 120/100/90/60/0 边界；1 人待审核免测计入应测；节选）：

```json
{
  "scope": { "role": "ADMIN", "classId": 2, "className": "2024级 国标演示 2 班", "batchId": 5, "batchName": "旧版待补测对照批次", "term": "2026-2027 学年第一学期" },
  "ruleSet": {
    "id": 2, "code": "GB_2014", "name": "国家学生体质健康标准（2014年修订）大学组", "version": 1, "demo": false,
    "levelInfo": {
      "levelsEnabled": true, "maxTotal": 120,
      "gradeBands": [ { "name": "优秀", "minTotal": 90 }, { "name": "良好", "minTotal": 80 }, { "name": "及格", "minTotal": 60 }, { "name": "不及格", "minTotal": 0 } ]
    }
  },
  "sample": { "totalStudents": 6, "exempt": 0, "pendingExemption": 1, "expected": 6, "tested": 5, "validPublished": 5, "pendingMakeup": 1 },
  "metrics": {
    "completionRate": { "value": 0.8333, "numerator": 5, "denominator": 6 },
    "passRate": { "value": 0.8000, "numerator": 4, "denominator": 5 },
    "goodRate": { "value": 0.6000, "numerator": 3, "denominator": 5 },
    "excellentRate": { "value": 0.6000, "numerator": 3, "denominator": 5 },
    "failRate": { "value": 0.2000, "numerator": 1, "denominator": 5 },
    "averageTotal": 74.0, "note": null
  },
  "distributions": {
    "grades": [
      { "name": "优秀", "count": 3, "ratio": 0.6000 },
      { "name": "良好", "count": 0, "ratio": 0.0000 },
      { "name": "及格", "count": 1, "ratio": 0.2000 },
      { "name": "不及格", "count": 1, "ratio": 0.2000 }
    ],
    "scoreBands": [
      { "name": "0–59.9", "count": 1, "ratio": 0.2000 },
      { "name": "60–69.9", "count": 1, "ratio": 0.2000 },
      { "name": "70–79.9", "count": 0, "ratio": 0.0000 },
      { "name": "80–89.9", "count": 0, "ratio": 0.0000 },
      { "name": "90–99.9", "count": 1, "ratio": 0.2000 },
      { "name": "100–109.9", "count": 1, "ratio": 0.2000 },
      { "name": "110–120", "count": 1, "ratio": 0.2000 }
    ]
  },
  "items": [
    { "itemCode": "bmi", "itemName": "BMI", "unit": "kg/m²", "applicable": 5, "n": 0, "missing": 5, "averagePoints": null, "passRate": null },
    { "itemCode": "run50", "itemName": "50 米跑", "unit": "s", "applicable": 5, "n": 5, "missing": 0, "averagePoints": 74.0, "passRate": { "value": 0.8000, "numerator": 4, "denominator": 5 } },
    { "itemCode": "jump", "itemName": "立定跳远", "unit": "cm", "applicable": 5, "n": 5, "missing": 0, "averagePoints": 90.0, "passRate": { "value": 1.0000, "numerator": 5, "denominator": 5 } }
  ],
  "suppressed": false,
  "suppressionReason": null,
  "dataQuality": { "students": 6, "missingSex": 1, "missingGrade": 1 },
  "notes": [
    "统计范围为当前已发布版本；草稿、归档与已替代修订不纳入。",
    "有效样本：当前发布版总分非空且未批准免测的学生；比例分母均为有效样本数。"
  ]
}
```

> 上例 `items` 为节选；完整列表按项目字典 `display_order` 返回 `bmi`、`vital_capacity`、`run50`、`sit_reach`、`jump`、`pullup`、`run1000`，其中 `vital_capacity`/`sit_reach`/`pullup`/`run1000` 在本夹具中 `n=0`、`missing=5`、`averagePoints/passRate=null`。`bmi` 单位来自项目字典（`kg/m²`）。

小样本与空样本：

```jsonc
// validPublished = 4（5 名在册、1 名批准免测）
{ "sample": { "totalStudents": 5, "exempt": 1, "pendingExemption": 0, "expected": 4, "tested": 4, "validPublished": 4, "pendingMakeup": 0 },
  "suppressed": true, "suppressionReason": "有效已发布样本不足 5 人，已隐藏汇总指标与图表。",
  "metrics": null, "distributions": { "grades": [], "scoreBands": [] }, "items": [] }

// validPublished = 0（尚无当前发布成绩）
{ "sample": { "totalStudents": 5, "exempt": 0, "pendingExemption": 0, "expected": 5, "tested": 0, "validPublished": 0, "pendingMakeup": 5 },
  "suppressed": true, "suppressionReason": "当前暂无有效的已发布成绩，无法生成统计。",
  "metrics": null, "distributions": { "grades": [], "scoreBands": [] }, "items": [] }
```

> `validPublished = 0` 与 `1~4` 都会 `suppressed=true`；前端据 `suppressionReason`（或 `sample.validPublished === 0`）展示空态/小样本隐藏，而不是 0%。

**缺测不补 0 示例**（5 条当前发布记录，jump 仅 4 人有有效得分）：

```json
{ "itemCode": "jump", "itemName": "立定跳远", "unit": "cm", "applicable": 5, "n": 4, "missing": 1,
  "averagePoints": 90.0, "passRate": { "value": 1.0000, "numerator": 4, "denominator": 4 } }
```

### 13.4 管理员全局概览（阶段 2 部分实现）

`GET /analytics/admin/overview` 返回 `AdminAnalyticsResponse`，仅管理员可用：

- 筛选：`ruleSetId`（缺省选当前使用有效样本最多的规则版本）、`term`、`classId`、`dimension`（`CLASS/MAJOR/YEAR/GRADE`，非法值回退 `CLASS`）；每个班级取所选规则版本下最新批次。
- 聚合：`sample/metrics/distributions/items` 与教师接口使用同一口径与抑制规则；`groups[]` 为按维度分组的聚合行 `{groupId, key, label, subLabel, sample, passRate, goodRate, excellentRate, averageTotal, suppressed}`；分组 `validPublished<5` 时比率与平均分置空、`suppressed=true`。
- 治理：`ruleSetCoverage[]` `{id, code, name, version, enabled, demo, levelsEnabled, batchCount, classCount, validPublished}`（`batchCount` 为该规则版本批次数，`validPublished` 为各批次当前发布有效样本数之和，非去重学生数）；`modelQuality` `{reportsCompleted, reportsFallback, reportsPending, reportsSuperseded, aiCalls, aiFallbacks, aiConflicts}`（仅聚合计数，不含提示词、模型输入输出或个人事实）；`classes[]/ruleSets[]/terms[]` 为筛选选项；`dataQuality` 同上。
- 隐私与审计：不返回学生姓名、学号、个人明细或单项个人得分；响应原文不含报告内容、冲突明细、复核意见、提示词或模型输入输出（仅聚合计数）。统计访问写审计：常规事件 `ANALYTICS_OVERVIEW_VIEW` / `ANALYTICS_BATCH_VIEW` 的 `reason` 含角色、筛选条件、样本量与抑制标记；管理员整体 `suppressed=true` 或存在 `suppressed=true` 分组（以及教师小样本）时另写 `ANALYTICS_SMALL_SAMPLE_VIEW`（管理员 target=`ANALYTICS`/所选 ruleSetId；教师 target=`BATCH`/batchId），含 `reason` 说明；不写学生姓名/学号/个人分数/提示词/模型文本。详见 13.7 与 `docs/evidence/fr06/admin-small-sample-audit.md`。PNG/CSV/打印已完成；完整浏览器回归等阶段 2 收尾由 W4-C 继续，不宣称 A16/A17 全部完成。

### 13.5 与早期草案字段对照（便于前端/答辩对齐）

| 早期草案（`fr06_execution_plan.md` 初稿） | 当前实现 |
| --- | --- |
| `GET /batches/{id}/analytics` | `GET /analytics/teacher/batches/{batchId}`（管理员：`GET /analytics/admin/overview`） |
| `BatchAnalyticsView` 顶层 `batchId/batchName/...` | `AnalyticsResponse` 的 `scope{role,classId,className,batchId,batchName,term}` 与 `ruleSet{id,code,name,version,demo,levelInfo}` |
| `stats`（`BatchStats` 11 个计数） | `sample{totalStudents,exempt,pendingExemption,expected,tested,validPublished,pendingMakeup}`；`GET /batches/{id}` 的 `stats` 字段保持不变 |
| `ruleSetVersion`、`isDemo`、`gradingEnabled`、`maxTotal` | `ruleSet.version`、`ruleSet.demo`、`ruleSet.levelInfo.levelsEnabled`、`ruleSet.levelInfo.maxTotal` |
| `validSample`、`suppressed` | `sample.validPublished`、`suppressed`（`suppressionReason` 说明原因） |
| `gradeDistribution[{grade,minTotal,count,percent}]` | `distributions.grades[{name,count,ratio}]`；`minTotal` 在 `ruleSet.levelInfo.gradeBands[{name,minTotal}]` |
| `scoreBands[{label,min,max,count,percent}]` | `distributions.scoreBands[{name,count,ratio}]`（`name` 即区间标签；`ratio` 为 0~1 四位小数） |
| `itemStats[{itemCode,itemName,participants,passCount,passRate,averageScore}]` | `items[{itemCode,itemName,unit,applicable,n,missing,averagePoints,passRate{value,numerator,denominator}}]` |
| `dataQuality{missingSex,missingGrade,missingResults}` | `dataQuality{students,missingSex,missingGrade}`；单项缺测看 `items[].missing`，无 `missingResults` |
| 学生 `gradeScale{gradingEnabled,maxTotal,grades[{grade,minTotal}]}` | 学生 `levelInfo{levelsEnabled,maxTotal,gradeBands[{name,minTotal}]}`（`StudentTestDetailResponse`、`TrendResponse` 均含） |

### 13.6 自动化覆盖

- `backend/src/test/java/com/healthcheck/AnalyticsIntegrationTest.java`（13 项）：DEMO 无等级、GB_2014 有等级与阈值、仅 current published（归档/已复核/已评分/非当前发布/草稿均排除）、小样本 `<5` 抑制、`n=5` 可见、空样本 `n=0` 抑制、无个人信息（教师/管理员响应原文不含账号姓名）、缺测单项不补 0（`n`/`missing`/`averagePoints`/`passRate` 分母）、`0/60/90/100/120` 分数段与等级边界、待审核免测计入应测/待补测、授权/未授权/学生/管理员/401/404 权限矩阵、`levelInfo` 学生详情与趋势、教师/管理员统计访问审计、管理员小样本审计字段、治理聚合与个人明细排除。
- 运行命令：`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（冻结基线 17 类 155 项：H-01 01:25、H-04b 02:14:03；`docs/regression/20261227-0214/results.txt`）；`.\mvnw.cmd -B -DskipTests package`。
- 性能基准（独立运行，**不进入默认 `mvn test`**）：`backend/src/test/java/com/healthcheck/perf/AnalyticsPerformanceBenchmark.java`（类名不以 `Test` 结尾）；命令：`.\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" "-DargLine=-Djdk.attach.allowAttachSelf=true" "-Dperf.report=../docs/evidence/fr06/analytics-perf-5000.json" test`。夹具 5,000 学生 / 10,000 条当前发布成绩 / 20,000 results / 10,000 reports / 10,000 AI 审计；结果：冻结基线（`bcbde21`）证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；未更新落盘报告），12-26 01:25 历史落盘报告 329.9 ms；post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c；教师 1,000 人大班 79.4/115.4 ms（目标 ≤1,000 ms）；历史证据 `docs/evidence/fr06/analytics-perf-5000.{json,md}`。
- 前端测试：`npm test -- --run`（冻结基线 29 个测试文件、124 项通过；H-04b 冻结前 31.4 s；教师/管理员分析页、筛选、CSV/PNG/打印、学生等级带与 EChart 无障碍）。

### 13.7 性能基准与管理员小样本审计（W4-A 实测）

**性能基准**（2026-12-26，本机 Windows 11 + Oracle JDK 17.0.17 + MySQL 8.0.45，测试库 `health_check_test`，未触碰 `health_check`）：

- 夹具：5,000 名学生（80 个常规班 × 50 人 + 1 个大班 × 1,000 人）、81 个班级、162 个批次（每班 DEMO + GB）、10,000 条 current published tests（DEMO 5,000 + GB 5,000）、20,000 条 results、10,000 条 reports、10,000 条 AI 审计、400 条 PENDING 免测、0 条 APPROVED 免测。
- 方法：MockMvc 完整 GET 请求（安全过滤/控制器/服务/SQL/JSON 序列化/审计写入），3 次预热 + 30 次测量，nearest-rank p50/p95；载荷为 UTF-8 响应字节；另有直接调用生产 Mapper 的查询耗时（2 次预热 + 10 次，含 JDBC 往返与 MyBatis 映射，不含 MVC/序列化/审计写入）。未开启缓存/预聚合，未新增索引或修改 SQL 语义；夹具准备（Flyway + 写入 + ANALYZE TABLE）耗时 75.9s，不计入请求延迟。
- 端到端结果：

| 场景 | p50 ms | p95 ms | max ms | 载荷 bytes |
| --- | ---: | ---: | ---: | ---: |
| 管理员 GB 按班级（81 组，5,000 有效） | 309.9 | 329.9 | 337.4 | 44,901 |
| 管理员 GB 按年级（4 组，5,000 有效） | 293.0 | 321.7 | 330.6 | 10,240 |
| 管理员 GB 按专业（4 组，5,000 有效） | 294.3 | 325.0 | 335.8 | 10,336 |
| 管理员 DEMO 按班级（81 组，5,000 有效） | 172.6 | 202.7 | 208.9 | 32,884 |
| 管理员 GB 按班级（classId=81，1,000 有效） | 120.1 | 165.4 | 168.4 | 8,984 |
| 教师 GB 大班（batchId=1081，1,000 有效） | 85.6 | 115.4 | 124.4 | 3,314 |
| 教师 DEMO 常规班（batchId=1，50 有效） | 10.4 | 12.7 | 14.2 | 1,976 |

- 结论（**12-26 01:25 历史落盘基准**）：最差 p95 = 329.9 ms ≤ 1,000 ms 目标；冻结基线（`bcbde21`）以 00:53 独立日志 398.5 ms 为准（post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c）；瓶颈为 `findItemStats`（GB 场景 avg 171.9 ms，约占 Mapper 合计 58%），`findGroupStats` 约 37.4 ms，`findScoreBuckets`/`findGradeCounts`/`findRuleSetCoverage` 各约 24~26 ms；未新增索引。更大规模时的优化建议、各 Mapper 明细与限制见 `docs/evidence/fr06/analytics-perf-5000.md` 与原始数据 `analytics-perf-5000.json`。
- **管理员小样本审计**：事件与字段见 13.4；实测 `health_check_test.audit_logs` 41 条 ANALYTICS_* 记录（`ANALYTICS_OVERVIEW_VIEW` 13、`ANALYTICS_BATCH_VIEW` 16、`ANALYTICS_SMALL_SAMPLE_VIEW` 12），覆盖整体抑制、分组抑制、空样本、教师小样本与无覆盖班级；均不含个人明细/提示词/模型内容。证据：`docs/evidence/fr06/admin-small-sample-audit.md` / `admin-small-sample-audit.json`。
- A16 治理证据（模型质量精确计数、规则版本覆盖、无个人明细/模型文本）见 `docs/evidence/fr06/a16-governance.md`。

## 14. 扩展能力 ext（V2.0 / V2.1，第三轮文档补录）

> 统一前缀 `/api/v1/ext`；全局开关 `EXT_V2_ENABLED` 默认 `false`，关闭时 `/api/v1/ext/**` 返回 `403 EXT_V2_DISABLED`。权限由 `ExtAccessService` 与服务层对象校验共同执行。**当前扩展分层报告/综合评分生成即见、冲突仅提示、以规则层为准（AUD-03）；AI-01 复核门控、AI-04 强制 SCREENING/PSYCHOLOGY 授权与 HIGH 冻结成长计划尚未实现；AI-05 综评仍会将心理/劳动自由文本作为脱敏快照/审计载荷落库**，不得据本节宣称已完整实现 V2.1 安全合规。

### 14.1 `/ext/admin`（模型接入与切换控制台；`ADMIN` 且登录名在 `app.ext-v2.super-admin-logins` 白名单，默认 `admin`）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/ext/admin/console?limit=50` | 控制台聚合状态（渠道、当前路由、默认渠道、灰度/占位图配置、最近切换日志；`amapConfigured` 等） |
| POST | `/ext/admin/providers` | 新建模型渠道（Base URL 走 `ExtEndpointGuard` SSRF 校验；密钥以密文保存，不回显明文） |
| PUT | `/ext/admin/providers/{id}` | 修改渠道 |
| POST | `/ext/admin/providers/{id}/probe` | 连通性探测（超时/HTTP 状态/延迟等） |
| POST | `/ext/admin/providers/{id}/default` | 设为默认渠道 |
| POST | `/ext/admin/routes/switch` | 手动切换当前路由（写切换日志） |
| POST | `/ext/admin/routes/clear` | 清除手动路由，恢复自动路由 |
| GET | `/ext/admin/placeholders` | 场所占位图配置列表 |
| PUT | `/ext/admin/placeholders/{poiTypeCode}` | 修改某 POI 类型占位图配置 |
| GET | `/ext/admin/flags` | 灰度开关列表（管理端控制台「灰度开关与回退」面板调用，返回 `id/flagKey/scopeType/scopeKey/enabled/description/updatedBy/lockVersion/createdAt/updatedAt`；未知 `flagKey` 也原样返回展示） |
| PUT | `/ext/admin/flags/{flagKey}` | 修改灰度开关（body `scopeType/scopeKey/enabled/description`；仅 `GLOBAL/CLASS`，`GLOBAL` 的 `scopeKey` 固定 `*`，`CLASS` 为正整数班级 ID；停用 `enabled=false` 即回退纯规则、无删除接口；10 秒 TTL，仅管理员可写并留审计；管理端保存前二次确认） |
| GET | `/ext/admin/assistant/config` | 小析助手配置（仅超级管理员；返回 `enabled/aiEnabled/modelMode/providerId/effectiveModelLabel/effectiveSource/providers[]`；`providers` 仅 `id/providerCode/providerName/modelName/healthStatus/priority/isDefault`，不含 BaseURL/密钥/掩码密钥） |
| PUT | `/ext/admin/assistant/config` | 保存小析助手总开关与接入模型（body `enabled/modelMode/providerId`；`modelMode=GLOBAL/SPECIFIC`；SPECIFIC 校验渠道存在、启用且非 `UNHEALTHY`，`UNKNOWN` 先探测；失败 422 不半更新；写 `ASSISTANT_CONFIG_UPDATE` 审计） |

> 管理端入口（AUD-05，2026-12-26 22:39）：既有管理员路由 `/admin/ext/model-console` 的「灰度开关与回退」面板（`AdminExtFeatureFlags.vue`）调用上述两条接口，前端封装为 `getExtFeatureFlags()` / `updateExtFeatureFlag(flagKey, payload)`；后端权限门禁与错误结构不变，前端区分 403 权限不足、422 参数错误与网络失败并可重试，未新增路由。未配置开关键默认启用，CLASS 优先于 GLOBAL；无百分比灰度。

### 14.2 `/ext/students/me`（扩展报告/综评，仅学生本人）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/ext/students/me/reports/layered?testId=` | 读取分层报告（无缓存时可触发/回退规则层结果） |
| POST | `/ext/students/me/reports/explain` | 生成/刷新分层报告解读（受全局开关与灰度控制，失败回退规则） |
| GET | `/ext/students/me/quality-evaluation?testId=` | 读取综合评分（F7） |
| POST | `/ext/students/me/quality-evaluation` | 生成综合评分（支持 `exerciseCheckins`/`laborPracticeHours` 结构化演示输入及心理自评/劳动概述自由文本，**当前尚未强制 `PSYCHOLOGY` 授权与教师复核门控，自由文本落脱敏快照/审计**） |
| GET | `/ext/students/me/reports/export?testId=` | 导出分层报告 CSV |

### 14.3 `/ext/students/me/nutrition`（扩展营养建议，仅学生本人）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/ext/students/me/nutrition` | 生成扩展营养建议（基于规则目标范围 + 模型/回退，保存 `ext_nutrition_advice`） |
| GET | `/ext/students/me/nutrition?testId=` | 读取最近一次营养建议 |
| GET | `/ext/students/me/nutrition/history?testId=` | 读取历史营养建议 |

### 14.4 `/ext/students/me/prescriptions`（FITT-VP 训练处方学生端，仅学生本人）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/ext/students/me/prescriptions` | 创建处方草案（触发健康筛查分级；`HIGH` 当前仅转诊并撤回既有处方，尚未冻结 growth 计划；**未强制 `SCREENING` 同意门控**） |
| GET | `/ext/students/me/prescriptions` | 列出本人生成的处方 |
| GET | `/ext/students/me/prescriptions/{id}` | 查看本人处方详情 |
| POST | `/ext/students/me/prescriptions/{id}/submit` | 提交教师复核 |
| GET | `/ext/students/me/prescriptions/{id}/timeline` | 只读审批时间轴（仅处方归属学生本人，须通过已发布成绩/授权校验）：返回本处方按写入顺序聚合的生成、提交、通过、驳回、修订、升级转诊/转诊节点；越权或不存在返回 404/403，不泄露他人处方存在性 |

### 14.5 `/ext/teachers/prescriptions`（处方复核，教师/管理员且限授权班级）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/ext/teachers/prescriptions?state=` | 待复核/已复核处方列表（仅授权班级） |
| GET | `/ext/teachers/prescriptions/{id}` | 处方详情（班级归属校验） |
| GET | `/ext/teachers/prescriptions/{id}/timeline` | 只读审批时间轴（仅授权教师/管理员可查看任教班级学生的处方）：与 14.4 学生端相同的时间轴节点，未授权 403、不存在 404 |
| POST | `/ext/teachers/prescriptions/{id}/review` | 复核通过/驳回并留痕（状态机约束）；通过/驳回/升级转诊时按 V27 向学生发送对应站内通知 |

时间轴节点字段：`id`（生成节点可用 `-1`）、`action`、`actionLabel`、`actorId`、`actorName`、`actorRole`、`actorRoleLabel`、`time`、`comment`、`fromState`、`toState`。数据由处方创建信息和 `ext_ai_audit_log` 按 `prescriptionId` 聚合；仅生成草案时返回生成节点；`HIGH` 无审批流时返回高风险转诊节点。时间轴是只读视图，不创建或修改处方状态。

### 14.6 `/ext/venues`（高德周边运动场所）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/ext/venues/search?longitude=&latitude=&radius=&keywords=&types=&limit=&page=&offset=` | 高德 v5 周边 POI 搜索；需学生本人并具备 `LOCATION` 授权（否则 `403 CONSENT_REQUIRED`）；WGS-84→GCJ-02，坐标仅当次请求使用不落库；来源 `AMAP_V5` / `AMAP_V5_FAILED_CACHE` / `LOCAL_CACHE_NO_KEY`，地点照片三态（真实图/占位图/无图）与缓存见 `ext_venue_cache`。分页：`limit` 为每页条数（默认 20，1~50），`page`（1 起始）与 `offset`（0 起始）二选一、同时传以 `page` 为准；返回体含 `page{page,pageSize,total,totalPages,hasNext,hasPrev}` |

### 14.7 与 growth 模型路由的边界（AUD-04）

- `GET /api/v1/growth/ai/model`：已登录可读（受 `GROWTH_ENABLED` 约束）；`POST /api/v1/growth/ai/model`：**仅 ADMIN** 可切换成长模型路由（`AUTO/MANUAL`）并写审计；学生端饮食页仅只读显示“当前模型”，管理端在 `/admin/ext/model-console` 与成长模型路由入口操作。
- 模型热切换状态仅存内存，重启恢复 `AUTO`；手动模式只调用所选模型、不回退备用；**不返回任何密钥或 Base URL**。

## 15. 通知中心、账号批量导入与国标上报样例导出（2026-12-27 功能补齐，EXAM-04/05/07）

> CSRF：所有写请求（POST/PUT/PATCH/DELETE）均需 `X-XSRF-TOKEN`；登录后令牌轮换需重新 `GET /auth/csrf`。通知写入为尽力而为（失败不影响业务主流程，记 `log.warn`）。

### 15.1 站内通知中心（EXAM-04，三角色）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/notifications` | 已登录 | 本人通知列表。兼容模式：不传 `page`/`size` 时按 `limit`（默认 20，范围 1～100）取最近通知，`total=items.size`、`page=1`、`size=实际 limit`。分页模式：传 `page` 或 `size` 任一进入，`page` 默认 1（小于 1 按 1），`size` 默认 10（范围 1～50，超过 50 按 50）；按 `id DESC` 稳定倒序；同时传 `limit` 与 `page`/`size` 时以 `page`/`size` 为准。筛选：`type` 可选，必须为 `REPORT_PUBLISHED` / `EXEMPTION_REVIEWED` / `MAKEUP_CREATED` / `SYSTEM` / `EXEMPTION_SUBMITTED` / `GROWTH_ADJUSTMENT_REQUESTED` / `GROWTH_RESUME_REQUESTED` / `SCORE_APPEAL_SUBMITTED` / `SCORE_APPEAL_ACCEPTED` / `SCORE_APPEAL_REJECTED` / `SCORE_APPEAL_CORRECTED` / `GROWTH_REVIEW_SUBMITTED` / `PRESCRIPTION_APPROVED` / `PRESCRIPTION_REJECTED` / `PRESCRIPTION_REFERRAL`，非法值 400 `INVALID_NOTIFICATION_TYPE`；`unreadOnly` 可选布尔，`true` 时仅返回 `read_at IS NULL`；`archivedOnly` 可选布尔，`true` 时仅返回本人归档（`archived_by_user=1`）的记录，忽略 `unreadOnly` 并支持 `type` 筛选。两种模式均支持上述筛选。响应 `{items, unreadCount, total, page, size}`：`unreadCount` 始终为全局未读数、不受筛选影响；`total` 为当前筛选真实总数；越界页返回空 `items` 且 `total` 不变。每条通知仍含 `type`、`title`、`content`、`link`、`readAt`、`createdAt`、未读标记 |
| GET | `/notifications/unread-count` | 已登录 | 未读数 `{unreadCount}`；顶栏铃铛在进入应用、路由切换、页面可见时每 60s 及 `visibilitychange` 回到可见时刷新（隐藏暂停）；SSE 连接正常时以 SSE 事件即时更新 |
| GET | `/notifications/preferences` | 已登录 | 本人通知偏好：`{dndEnabled, dndStartTime, dndEndTime, dndActive, optionalTypes:{...}, mandatoryTypes:[...], channels:{IN_APP,EMAIL,SMS,WECHAT}, availableChannels:["IN_APP"], unavailableChannels:["EMAIL","SMS","WECHAT"]}`；时间为 `HH:mm` 或 null；未保存过按可选类型全开、DND 关、IN_APP on、外部渠道 off 返回 |
| PUT | `/notifications/preferences` | 已登录 | 更新本人通知偏好（需 CSRF）：`dndEnabled`、`dndStartTime`、`dndEndTime`、`optionalTypes`、`channels`。`dndEnabled`/map 为 null 保留当前值；时间字段 null 表示清空该时间；两个时间均空且 DND 开启=全天，两个都有值=按窗口（支持跨午夜、开始含/结束不含、开始=结束为全天），只填一个或非法时间 422；未知类型/渠道或 null map 值 422 `VALIDATION_ERROR` |
| GET | `/notifications/stream` | 已登录 | SSE 未读流（`text/event-stream`）：连接后先推送初始 `unread` 事件，事件数据为 `{"unreadCount":N}`；30 分钟超时由浏览器 EventSource 自动重连；60s 轮询保留为降级，不发送通知正文/标题 |
| POST | `/notifications/{id}/read` | 已登录 | 标记单条已读，返回更新后的 `NotificationView`；仅本人未读可标记（他人/不存在统一 404，幂等重复标记成功） |
| POST | `/notifications/{id}/unread` | 已登录 | 标记单条未读，返回更新后的 `NotificationView`：已读→未读（`read_at` 置空）；仅本人，已未读时幂等返回当前状态；他人/不存在统一 404 `NOTIFICATION_NOT_FOUND`；不写审计、不发通知 |
| POST | `/notifications/read-all` | 已登录 | 全部已读，返回 `{marked}` |
| DELETE | `/notifications/{id}` | 已登录 | 删除本人单条通知（软删除并标记 `archived_by_user=1`；立即从本人列表、筛选与未读计数中排除，进入本人「已归档」）；他人/不存在/已删除统一 404 `NOTIFICATION_NOT_FOUND`；管理员也只能操作自己的通知，不提供代删；不写审计 |
| POST | `/notifications/{id}/restore` | 已登录 | 恢复本人归档通知（`deleted_at` 置空、`archived_by_user=0`），返回 `NotificationView`；仅本人本人归档可恢复，公告已撤回的副本不可恢复（等公告恢复后用户可再恢复）；他人/不存在/未归档/公告已撤回统一 404；管理员不能代恢复；不写审计 |

事件来源：教师创建补测（MAKEUP_CREATED，通知该学生）、管理员发布批次报告（REPORT_PUBLISHED，通知批次全体有成绩学生，链接 `/student/history`）、免测审核完成（EXEMPTION_REVIEWED，通知申请学生，含批次名与审核意见）。

教师侧事件：学生提交/重新提交免测申请 → 班级内启用教师（`EXEMPTION_SUBMITTED`，链接 `/teacher/batches/{batchId}`）；学生提交训练计划人工调整申请 → 班级内启用教师（`GROWTH_ADJUSTMENT_REQUESTED`，链接 `/teacher/growth/adjustments`）；学生申请恢复已暂停训练计划 → 班级内启用教师（`GROWTH_RESUME_REQUESTED`，同链接）；学生生成训练周报待复核 → 班级内启用教师（`GROWTH_REVIEW_SUBMITTED`，链接 `/teacher/growth/reviews`）。仅通知班级已授权且启用的教师，不发给未授权教师或管理员；通知写失败不影响主流程。

处方审批事件（V27，2026-12-29）：教师/管理员通过处方复核 → 学生（`PRESCRIPTION_APPROVED`）；驳回 → 学生（`PRESCRIPTION_REJECTED`，含驳回意见）；人工升级为转诊建议 → 学生（`PRESCRIPTION_REFERRAL`，含转诊意见）；链接指向学生处方详情或时间轴入口。通知与审计均不改变处方状态机；高风险筛查联动撤方时旧处方时间轴补写系统升级转诊节点。

> 通知列表、筛选、未读计数、标记已读/未读与全部已读均只作用于 `deleted_at IS NULL` 的记录；公告撤回产生的投递副本也使用同一软删除字段（`archived_by_user=0`），用户本人删除为 `archived_by_user=1`，仅后者可在「已归档」中由本人恢复。`archivedOnly=true` 只返回用户本人归档，不包含公告撤回产生的副本。
>
> 通知偏好与免打扰（V21/V22）：可选类型为 `REPORT_PUBLISHED`、`EXEMPTION_REVIEWED`、`MAKEUP_CREATED`、`SCORE_APPEAL_ACCEPTED`、`SCORE_APPEAL_REJECTED`、`SCORE_APPEAL_CORRECTED`；强制类型为 `SYSTEM`、`EXEMPTION_SUBMITTED`、`GROWTH_ADJUSTMENT_REQUESTED`、`GROWTH_RESUME_REQUESTED`、`GROWTH_REVIEW_SUBMITTED`、`SCORE_APPEAL_SUBMITTED`。可选站内通知须同时满足 `channels.IN_APP=true`、对应类型开启、当前不在 DND 时间窗；强制类型绕过偏好始终站内投递。DND 时间按服务端 `Asia/Shanghai` 判定（开始含、结束不含；开始=结束全天）；单边/非法时间 422。`channels` 为全局渠道偏好（非类型×渠道矩阵）；`EMAIL`/`SMS`/`WECHAT` 仅保存偏好，当前没有发送实现。DND/类型/IN_APP 关闭期间 `notify` 不生成对应站内通知，重新开启不补发；已有通知不删除。SSE 只推送未读数量，不包含通知标题/正文；REST 列表仍逐次校验本人权限。

### 15.2 账号 CSV 批量导入（EXAM-07，ADMIN）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| POST | `/admin/users/import/preview` | ADMIN | 两阶段预检：解析 multipart CSV 文件（≤500 行），逐行返回 `row/valid/error`；校验表头自动识别、登录名唯一（文件内 + 库内已有，单次 IN 查询）、角色/性别/年级枚举、非学生不得填性别/年级、密码 8~72；**预检不写库** |
| POST | `/admin/users/import` | ADMIN | 正式导入：仅写入预检有效行（文件内重复/库内冲突跳过），返回 `{created, skipped, rows[]}`（不含密码回显）；写 USER_IMPORT 审计 |

CSV 列：`username,name,password,role,sex,grade,class_id(可选)`；学生可省略性别/年级（后续维护），教师/管理员不得携带。前端入口：`/admin/users`「批量导入」对话框（预检表格行级错误 → 导入有效行）。

### 15.3 国标上报样例导出（EXAM-05，ADMIN）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/admin/batches/{batchId}/national-export` | ADMIN | 按批次导出**已发布当前记录**（`PUBLISHED` + `is_current=1`）CSV：BOM + CRLF + 引号转义；列含学号/姓名/性别与年级中文/分组/类别/修订标记/总分/等级/各项目值与单位/缺测标注/规则版本/生成时间；`warnings[]` 数据校验告警（演示规则标记、性别或年级缺失、未发布记录数、免测通过数、空批次）；`scopeNote` 明确为**样例格式、非官方口径**（官方模板未确认前不对接）。写 NATIONAL_EXPORT 审计。前端入口：`/admin/overview` 导出弹窗 |

### 15.4 系统公告管理（ADMIN，2026-12-28 读侧升级后续）

系统公告仅 ADMIN 管理，标题 1～120 字、内容 1～500 字、`link` 可选且仅支持以 `/` 开头、不能以 `//` 开头的站内路径；写操作继续要求 CSRF。公告状态为 `DRAFT` / `PUBLISHED` / `REVOKED`；发布时向当前所有启用账号（含管理员）写一条 `type=SYSTEM` 的通知，编辑已发布公告同步修改投递副本并保留用户已读状态，撤回使用通知软删除（不删除公告及接收记录）；草稿可删除；已撤回公告可恢复发布。响应 `AnnouncementView` 含 `id/title/content/link/status/createdBy/recipientCount/createdAt/updatedAt/publishedAt/revokedAt`。

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/admin/announcements` | ADMIN | 管理列表（含草稿、已发布、已撤回），按 `id DESC`，带当前接收记录数 `recipientCount` |
| POST | `/admin/announcements` | ADMIN | 新建草稿；返回 `AnnouncementView`，写 `ANNOUNCEMENT_CREATE` 审计；不投递 |
| PUT | `/admin/announcements/{id}` | ADMIN | 编辑草稿或已发布公告（已撤回报 409）；已发布时同步更新投递副本；写 `ANNOUNCEMENT_UPDATE` |
| POST | `/admin/announcements/{id}/publish` | ADMIN | 仅 `DRAFT` 可发布；向所有启用账号群发 SYSTEM 通知；写 `ANNOUNCEMENT_PUBLISH` |
| POST | `/admin/announcements/{id}/revoke` | ADMIN | 仅 `PUBLISHED` 可撤回；状态改 `REVOKED`，软删除投递副本、保留接收记录；写 `ANNOUNCEMENT_REVOKE` |
| POST | `/admin/announcements/{id}/restore` | ADMIN | 仅 `REVOKED` 可恢复发布；状态改 `PUBLISHED`、清 `revoked_at`，恢复公告级撤回的通知副本（`archived_by_user=0`）；用户本人归档的副本不恢复；写 `ANNOUNCEMENT_RESTORE` |
| DELETE | `/admin/announcements/{id}` | ADMIN | 仅 `DRAFT` 可删除，204；已发布/已撤回报 409；写 `ANNOUNCEMENT_DELETE` |

错误：公告不存在 404 `ANNOUNCEMENT_NOT_FOUND`；状态不允许 409 `ANNOUNCEMENT_STATE_CONFLICT`；参数/链接校验失败 422 `VALIDATION_ERROR` 且 `fieldErrors` 指向 `title/content/link`。前端入口：`/admin/announcements`（管理端菜单「系统公告」）。

## 16. 成绩确认、公示与申诉（EXAM-03，V18，2026-12-28 新增）

> 本次新增 2 个 Controller：`ScorePublicityController`（`/api/v1/me`，仅 STUDENT）与 `ScoreAppealStaffController`（`/api/v1`，TEACHER/ADMIN）；V18 新增 `score_confirmations`、`score_appeals` 两表并扩展通知 `chk_notifications_type`。既有成绩发布/更正修订状态机、`MyTestSummary`、`StudentTestDetailResponse`、`TestDetailResponse` 字段不变。所有 POST 均需 `X-XSRF-TOKEN`。

### 16.1 公示期与状态口径

- 公示期：`publicityEndsAt = tests.published_at + healthcheck.score-publicity.window-days`（默认 7，允许 1~30）；每次请求动态计算；当前时间 `<= publicityEndsAt` 视为公示期内，过期返回 409 `PUBLICITY_WINDOW_CLOSED`。
- 仅 `tests.is_current = 1 AND tests.status = 'PUBLISHED'` 的当前发布版本可确认/申诉；旧归档版本不可操作。
- 确认：`score_confirmations` 每个 `(test_id, student_id)` 至多一条；重复确认幂等（即使公示期结束也返回当前状态）；确认不改变成绩，不影响公示期内申诉。
- 申诉：`score_appeals` 每个 `(test_id, student_id)` 终身一条；撤回后不可再次提交；状态 `PENDING → WITHDRAWN / REJECTED / ACCEPTED → CORRECTED`。
- 申诉理由去首尾空白后 10~500 字；处理意见去首尾空白后 2~500 字。**参数校验沿用项目统一异常风格：空值/长度不符返回 422 `VALIDATION_ERROR` 且 `fieldErrors` 指向 `reason` / `note`（非 400）**。
- 学生访问他人成绩/申诉统一 404（`TEST_NOT_FOUND` / `APPEAL_NOT_FOUND`），不泄露存在性；教师/管理员通过 `AccessService.requireStaffBatchAccess/requireStaffTestAccess` 校验班级授权，未授权 403。

### 16.2 学生端（`/api/v1/me`，仅 STUDENT）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/me/score-publicity` | 返回本人当前发布成绩列表 `ScorePublicityView[]`，按 `publishedAt` 倒序；字段：`testId,batchId,batchName,term,revision,attemptType,total,grade,publishedAt,publicityEndsAt,inPublicityWindow,confirmed,confirmedAt,appeal,canConfirm,canAppeal,canWithdraw`。无当前发布成绩返回 `[]`。**口径（2026-12-28 裁决 A）**：仅返回当前已发布版本；更正修订发布后旧成绩归档，原申诉 `CORRECTED` 不再出现在本接口，学生通过 `SCORE_APPEAL_CORRECTED` 通知与“全部记录”新成绩查看，教师/管理员列表仍展示 `CORRECTED` |
| POST | `/me/tests/{id}/confirmation` | 确认本人当前发布成绩；幂等；成功返回更新后的 `ScorePublicityView`，写 `SCORE_CONFIRMED` 审计（target=TEST）；非本人/非当前发布按规则 404/409；过期 409 `PUBLICITY_WINDOW_CLOSED` |
| POST | `/me/tests/{id}/appeals` | body `{reason}`（10~500 字）；仅本人当前发布且公示期内；创建 `PENDING` 申诉并返回 `ScoreAppealView`；写 `SCORE_APPEAL_SUBMITTED` 审计；通知该班启用教师 `SCORE_APPEAL_SUBMITTED`（链接 `/teacher/batches/{batchId}?tab=appeals`）；重复/撤回后再提交 409 `APPEAL_ALREADY_EXISTS`；过期 409 `PUBLICITY_WINDOW_CLOSED`；404 `TEST_NOT_FOUND` |
| POST | `/me/score-appeals/{id}/withdraw` | 仅本人、仅 `PENDING`；改 `WITHDRAWN` 并写 `SCORE_APPEAL_WITHDRAWN`；返回 `ScoreAppealView`；非本人 404 `APPEAL_NOT_FOUND`；非 PENDING 409 `APPEAL_NOT_PENDING` |

### 16.3 教师/管理员端（`/api/v1`，TEACHER/ADMIN）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/batches/{batchId}/score-appeals?status=&keyword=` | 批次申诉列表 `ScoreAppealStaffView[]`（含学生姓名/学号、成绩总分/等级/修订、理由、状态、处理人/时间/意见、关联修订 id/修订号/状态）；`status` 可选 `PENDING/ACCEPTED/REJECTED/WITHDRAWN/CORRECTED`，`keyword` 匹配学生姓名/学号；需批次访问权；未授权教师 403 `CLASS_FORBIDDEN` |
| POST | `/score-appeals/{id}/reject` | body `{note}`（2~500 字）；需成绩所属班级访问权；仅 `PENDING`；改 `REJECTED`，记录处理人/时间/意见；写 `SCORE_APPEAL_REJECTED`；通知学生 `SCORE_APPEAL_REJECTED`（链接 `/student/history?tab=appeals`）；返回 `ScoreAppealView` |
| POST | `/score-appeals/{id}/accept` | body `{note}`（2~500 字）；需成绩所属班级访问权；仅 `PENDING`；校验当前发布；调用既有 `TestService.createRevision` 创建 DRAFT 更正修订（原因 `成绩申诉受理：` + note，截断至 500 字）；申诉改 `ACCEPTED` 并记录 `revision_test_id`；写 `SCORE_APPEAL_ACCEPTED`；通知学生 `SCORE_APPEAL_ACCEPTED`；返回 `{appeal, revisionTestId}`。若已有进行中修订返回 409 `ACTIVE_REVISION_EXISTS`，申诉保持 `PENDING`；非当前发布 409 `NOT_CURRENT_PUBLISHED` |

### 16.4 更正修订发布与自动办结

`TestService.publish` 发布替代旧版（`oldId`）的更正修订后，直接通过 `ScoreAppealMapper.findOpenByTestId(oldId)` + `markCorrected` 将旧成绩上 `PENDING/ACCEPTED` 申诉更新为 `CORRECTED`，补写 `revision_test_id = 新成绩 id`、`resolved_at`（已有则保留、空则当前时间）与 `resolution_note`（已有处理意见保留、空则“更正成绩已发布”）；写 `SCORE_APPEAL_CORRECTED` 审计；通知学生 `SCORE_APPEAL_CORRECTED`（链接 `/student/history?tab=appeals`）。本地通知失败不影响发布主流程；`TestService` 仅注入 `ScoreAppealMapper`，不注入 `ScoreAppealService`，避免循环依赖。

> 学生端展示口径（裁决 A）：`/me/score-publicity` 只读当前发布版本；原申诉 `CORRECTED` 状态在教师/管理员批次申诉列表、通知、审计中保留，学生端通过 `SCORE_APPEAL_CORRECTED` 通知与“全部记录”中的新成绩查看。学生页不再渲染“已更正”申诉状态分支，也不承诺本页自动更新为“已更正”。

### 16.5 配置、通知类型与审计动作

- 配置：`healthcheck.score-publicity.window-days`（环境变量 `SCORE_PUBLICITY_WINDOW_DAYS`），默认 7，`@Min(1) @Max(30)`；非法值启动校验失败。
- 通知类型（V18 起共 11 类）：新增 `SCORE_APPEAL_SUBMITTED`（成绩申诉）、`SCORE_APPEAL_ACCEPTED`（申诉受理）、`SCORE_APPEAL_REJECTED`（申诉驳回）、`SCORE_APPEAL_CORRECTED`（成绩更正）；同步 `NotificationService` 常量/`ALLOWED_TYPES`、V18 CHECK、前端 `NOTIFICATION_TYPE_LABELS`。
- 审计动作：`SCORE_CONFIRMED`（target=TEST）、`SCORE_APPEAL_SUBMITTED`、`SCORE_APPEAL_WITHDRAWN`、`SCORE_APPEAL_ACCEPTED`、`SCORE_APPEAL_REJECTED`、`SCORE_APPEAL_CORRECTED`（后五者 target=SCORE_APPEAL）。
- 前端入口：学生 `/student/history?tab=appeals`（页签“成绩确认与申诉”）；教师 `/teacher/batches/{batchId}?tab=appeals`（页签“成绩申诉”，PENDING 行可驳回/受理更正，受理成功跳 `/teacher/tests/{revisionTestId}`）。

## 17. 体测组织进度与教师工作量（FR-08，2026-12-28 新增，只读）

> 只读聚合接口，无迁移、无新依赖、无模型/高德调用，不写审计、通知、成绩或其他业务状态。新增 DTO `AdminTeacherWorkloadResponse`；不改既有 `BatchSummary`、`AnalyticsResponse`、`AdminAnalyticsResponse` 等结构。前端仅增强 `/admin/overview`。

### 17.1 管理员聚合接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/analytics/admin/teacher-workload?term=` | ADMIN（`@PreAuthorize("hasRole('ADMIN')")`） | 管理员按学期查看教师工作量与全校体测组织进度；未登录 401，教师/学生 403；GET 不改状态，不需要 CSRF |

查询参数 `term` 可选：服务端先去首尾空白，空字符串/未传视为全部学期；按 `batches.term` 精确匹配。指定学期无匹配批次返回 200 空结果，不返回 422/500。`availableTerms` 为全部 `batches.term` 去重并按最近批次 id 降序。

### 17.2 响应字段

```json
{
  "selectedTerm": "2026-2027 学年第一学期",
  "availableTerms": ["2023-2024 学年第二学期", "2026-2027 学年第一学期", "2025-2026 学年第二学期"],
  "summary": {
    "teacherCount": 4,
    "batchCount": 2,
    "classCount": 2,
    "expectedCount": 5,
    "testedCount": 2,
    "exemptCount": 1,
    "pendingExemptionCount": 0,
    "pendingMakeupCount": 3,
    "completionRate": { "value": 0.4000, "numerator": 2, "denominator": 5 }
  },
  "teachers": [
    {
      "teacherId": 2,
      "displayName": "王老师",
      "login": "teacher1",
      "enabled": true,
      "authorizedClassCount": 2,
      "authorizedClassNames": ["2024级 社会体育指导与管理 1 班", "2024级 运动训练 2 班"],
      "batchCount": 1,
      "batchClassCount": 1,
      "expectedCount": 2,
      "testedCount": 1,
      "exemptCount": 1,
      "pendingExemptionCount": 0,
      "pendingMakeupCount": 1,
      "completionRate": { "value": 0.5000, "numerator": 1, "denominator": 2 }
    }
  ],
  "notes": [
    "人数按批次累计，完成率为已测（当前已发布）人数/应测人数。",
    "教师工作量按批次创建人归属；管理员创建的批次不计入教师工作量，仅计入全校汇总。",
    "本页仅展示聚合计数，不展示学生个人明细，不作为教师绩效考核依据。"
  ]
}
```

口径：

- `summary.teacherCount` 为当前响应中的教师账号数（全部学期/有批次学期为所有 `role='TEACHER'` 账号，含停用；指定学期无匹配批次时为 0 且 `teachers=[]`）；`batchCount`/`classCount` 统计筛选学期全部批次（含管理员创建/无创建人批次）。
- 教师范围为全部 `users.role='TEACHER'` 账号（含停用，`enabled` 原样返回）；`authorizedClassCount/authorizedClassNames` 取当前 `members.role_in_class='TEACHER'` 的班级，不随学期变化。
- 教师负责批次仅统计筛选学期内 `batches.created_by = teacher.id`；管理员创建/无创建人批次不计入任何教师，但计入全校 `summary`。`batchCount` 与 `batchClassCount` 分别按负责批次数量、负责批次涉及班级去重数统计。
- 所有人数直接复用 `BatchService.stats(batchId)` 的 `BatchStats`，按批次累加（同一学生跨批次累计）：`expectedCount=totalStudents-exemptCount`、`testedCount` 为当前已发布且未免测人数、`pendingMakeupCount=expectedCount-testedCount`、`exemptCount`/`pendingExemptionCount` 同 `BatchStats`。教师按 `batchCount` 降序、`teacherId` 升序，不显示名次/排名。
- `completionRate` 复用 `AnalyticsResponse.Rate(value,numerator,denominator)`；`value = BigDecimal.valueOf(numerator).divide(denominator, 4, HALF_UP)`（0~1）。`expectedCount<=0` 返回 `null`；汇总完成率用汇总后的 `testedCount/expectedCount` 计算，不平均教师完成率。前端无法计算/分母为 0 显示“—”，不以 0% 代替无数据。
- 指定学期无匹配批次时 HTTP 200：`summary` 各项 0、`completionRate=null`、`teachers=[]`，`notes` 增加“所选学期暂无体测批次”。
- 响应只含聚合计数与教师姓名/登录名、授权班级名；不返回学生姓名、学号、登录名、成绩、等级或明细，不返回密码/密钥。
- 前端：`frontend/src/api/admin.ts` 的 `getAdminTeacherWorkload(term?)` 调用本接口（`term` 为空不传/undefined）；`/admin/overview` 的“体测组织进度与教师工作量”区块独立加载/错误/重试，学期筛选同步过滤下方批次列表，并新增负责教师、应测、已测/已发布、待补测、完成率列。
- 自动化：`TeacherWorkloadIntegrationTest` 7 项覆盖 401/403、全部学期汇总、指定学期、空白/未知 term、管理员创建批次、授权班级、BatchStats 口径、应测为 0、停用教师与无学生明细；前端对应测试见 `progress.md`/`test-record.md`。

## 18. 校内学生小程序接口（APP-01 一期，2026-12-29 新增）

> 范围：仅一期「校内学生小程序打卡 MVP」。普通用户注册/登录/公开内容、`app_users`、微信/短信/邮箱验证码登录、教师端/管理端小程序均未实现（二期另立需求）。
> 技术形态：独立无状态安全链（`SecurityFilterChain` 仅匹配 `/api/v1/app/**`），使用 `Authorization: Bearer <accessToken>`；不使用 Cookie/Session/CSRF，不改变 PC 端 `/api/v1/**` 的 Session+CSRF 链。`/api/v1/app/auth/**` 的登录/刷新/退出显式免 Token。
> 迁移：`V26__app_refresh_tokens.sql`（在 V25 之后新增，不改 V1～V25 旧迁移）；`app_refresh_tokens` 只存 Refresh Token 的 SHA-256 哈希与 `credential_version` 快照，不存明文；Access Token 为 HMAC-SHA256 签名，不落库。

### 18.1 认证接口

| 方法 | 路径 | 鉴权 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/v1/app/auth/student/login` | 公开 | 请求 `{login, password, clientType, deviceId}`（`clientType` 仅 `H5`/`WECHAT_MINI`/`APP`，缺省 `H5`；`deviceId` 缺省 `unknown-device`，≤80 字符）；仅 `users.role='STUDENT'` 且 `enabled=1` 可登录 |
| POST | `/api/v1/app/auth/refresh` | 公开（凭 Refresh Token） | 请求 `{refreshToken}`；轮换后旧 Refresh Token 立即失效，返回新 Access/Refresh Token |
| POST | `/api/v1/app/auth/logout` | 公开（凭 Refresh Token） | 请求 `{refreshToken}`；撤销当前设备 Refresh Token，幂等返回 204（Token 不存在/已撤销同样 204） |
| GET | `/api/v1/app/me` | Bearer | 返回 `{id, login, displayName, role, principalType:"CAMPUS_STUDENT", mustChangePassword, growthEnabled}`；强制改密期间仍可访问 |
| PUT | `/api/v1/app/me/password` | Bearer | 请求 `{currentPassword, newPassword, confirmPassword}`；`newPassword` 8～72 位；`confirmPassword` 可省略，若提供必须一致；成功 204 |

登录/刷新成功 200 响应：

```json
{
  "accessToken": "<HMAC 签名 token>",
  "refreshToken": "<随机不透明 token>",
  "expiresIn": 1800,
  "user": {
    "id": 4,
    "login": "student_a",
    "displayName": "学生甲",
    "role": "STUDENT",
    "principalType": "CAMPUS_STUDENT",
    "mustChangePassword": false
  }
}
```

错误口径（统一 `{code, message, fieldErrors}`）：

| 状态 | code | 场景 |
| --- | --- | --- |
| 401 | `INVALID_CREDENTIALS` | 账号不存在/密码错误（统一“账号或密码错误”）；不区分账号是否存在 |
| 403 | `STUDENT_ONLY` | 教师/管理员等非 STUDENT 账号尝试登录学生端，或 Token 对应用户角色已变化 |
| 403 | `ACCOUNT_DISABLED` | 账号已停用（登录、刷新时） |
| 429 | `TOO_MANY_ATTEMPTS` | 同一账号+来源地址在窗口内登录失败达到上限（默认 5 次 / 300 秒）；或刷新接口每来源地址每分钟超过上限（默认 60 次） |
| 401 | `UNAUTHORIZED` | 受保护接口缺少 Bearer Token |
| 401 | `ACCESS_TOKEN_INVALID` | Access Token 签名/格式无效或被篡改 |
| 401 | `ACCESS_TOKEN_EXPIRED` | Access Token 已过期，应调用 `/auth/refresh` 换新 |
| 401 | `SESSION_REVOKED` | 账号 `credential_version` 与 Token 签发时不一致（管理员重置密码、用户改密、账号停用后） |
| 401 | `REFRESH_TOKEN_INVALID` / `REFRESH_TOKEN_REVOKED` / `REFRESH_TOKEN_EXPIRED` | Refresh Token 不存在 / 已撤销或轮换重放 / 已过期 |
| 403 | `PASSWORD_CHANGE_REQUIRED` | `must_change_password=1` 期间访问除 `GET /app/me`、`PUT /app/me/password` 以外的受保护接口 |
| 404/409/422 | 同 PC 端 growth 接口 | 见 §12 与 §18.2 |

强制改密闭环：管理员在 PC 端调用 `POST /api/v1/admin/users/{id}/reset-password`（SEC-01c）→ 目标 `credential_version+1`、`must_change_password=1`，目标全部小程序 Refresh Token 撤销；旧 Access Token 下一次请求 401 `SESSION_REVOKED`；用临时密码登录得到 `mustChangePassword=true`，仅可访问 `/app/me` 与 `/app/me/password`；改密成功后清零标记、再次递增 `credential_version`、撤销全部 Refresh Token，旧 Token 立即失效，新密码登录后恢复业务接口。账号停用同样撤销全部 Refresh Token 并递增 `credential_version`，重新启用后旧 Token 也不可复用。

### 18.2 学生训练适配接口

全部需要 Bearer Student Token；`GROWTH_ENABLED=false` 时除 `status` 外返回 403 `GROWTH_DISABLED`；未授权对应用途返回 403 `CONSENT_REQUIRED`（`CONSENT_REQUIRED` 用于小程序跳转训练授权页）；当前学生身份只由服务端 Token 解析并重新查询 `users`，不接受前端传入 userId。

| 方法 | 路径 | 复用服务 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/app/student/growth/status` | `GrowthAccessService.status` | 功能开关、4 类授权状态与计划资格；`enabled=false` 时仍 200，供首页显示未启用 |
| GET | `/api/v1/app/student/growth/consents` | `GrowthAccessService.consentViews` | 4 类授权（PROFILE/TRAINING/NUTRITION/LOCATION） |
| POST | `/api/v1/app/student/growth/consents/{purpose}/grant` | `GrowthAccessService.grantConsent` | body 可空或 `{version:"v1"}`；未知用途 422 `INVALID_PURPOSE` |
| POST | `/api/v1/app/student/growth/consents/{purpose}/withdraw` | `GrowthAccessService.withdrawConsent` | 撤回 TRAINING 会冻结生效中计划（与 PC 一致） |
| GET | `/api/v1/app/student/growth/plans/current` | `GrowthPlanService.current` | 200 `PlanView` 或 204（无计划）；需 TRAINING 授权 |
| GET | `/api/v1/app/student/growth/plans/calendar?from=&to=` | `GrowthPlanService.calendar` | `SessionView[]`；缺省本周起 20 天，最长 60 天；需 TRAINING 授权 |
| POST | `/api/v1/app/student/growth/sessions/{sessionId}/log` | `GrowthLogService.submitLog` | 请求/响应字段与 PC 端 `POST /api/v1/growth/me/sessions/{id}/log` 完全一致（`outcome/actualMinutes/rpe/discomfort/reasonCode/expectedVersion` → `LogResponse`） |
| GET | `/api/v1/app/student/growth/logs?limit=50` | `GrowthLogService.history`（只读新增） | 本人打卡记录 `LogHistoryItem[]`：`{logId, sessionId, planId, date, slot, startTime, name, category, outcome, outcomeLabel, actualMinutes, rpe, discomfort, reasonCode, loadUnits, version, updatedAt, decisionCode, decisionMessage}`；`limit` 默认 50、范围 1～200；按课次日期倒序 |

打卡字段与决策完全复用 PC 端：时长 1～600、RPE 0～10、`SKIPPED` 不采集时长/RPE、`DONE/PARTIAL/SKIPPED/ABORTED`；幂等重放返回原记录；版本冲突 409 `VERSION_CONFLICT`；计划暂停/冻结/非执行/课次取消分别 409 `PLAN_PAUSED`/`PLAN_FROZEN`/`PLAN_NOT_ACTIVE`/`SESSION_CANCELLED`；不适触发 `PAUSE_DISCOMFORT` 并暂停计划；访问他人课次 403 `FORBIDDEN`，不存在课次 404 `SESSION_NOT_FOUND`。小程序写入的打卡记录与 PC 端读取的是同一 `session_logs` / `growth_plans` 数据，PC 端刷新立即可见。

### 18.3 安全与限流边界

- Access Token 不含密码/身份证明信息之外的敏感字段，不写日志；Refresh Token 仅存 SHA-256 哈希；`APP_AUTH_TOKEN_SECRET` 仅从环境变量读取，留空时进程内随机生成（重启后旧 Token 失效），生产必须显式配置。
- 限流为单实例内存计数（登录失败：账号+来源地址；刷新：来源地址），重启归零；不等同于网关/WAF 级防护；不信任 `X-Forwarded-For`。
- 不开放公开注册、自助找回、短信/邮箱验证码、教师/管理端小程序、MFA；普通用户（`GENERAL_USER`）与院系教务（`ACADEMIC_AFFAIRS`）Web 角色不可登录小程序（403 `STUDENT_ONLY`）。
- 与 PC 端链路互相隔离：小程序 Bearer Token 访问 PC `/api/v1/**` 返回 401；PC Session Cookie 访问 `/api/v1/app/**` 返回 401；PC 端 CSRF 校验不受影响。

## 19. 小析 AI 助手对话问答（XX-05，2026-12-29 新增）

> 范围：已登录用户可用的轻量对话问答；不写数据库、不保存对话历史、不调用真实外部模型作为测试通过条件。前端入口为 Web 嵌入的「小析」面板（`frontend/src/components/XiaoXiAssistant.vue`）。Windows 桌面版「小析」当前仅有天气/每日摘要/状态参考卡片，尚未接入本聊天区。

### 19.1 已有助手接口（与前文共用同一控制器）

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/ext/assistant/status` | 已登录 | 小析可用性只读状态：`enabled/aiEnabled/modelMode/modelLabel/reason`，不含 BaseURL/密钥；初始加载或请求失败时前端不渲染入口 |
| GET | `/api/v1/ext/assistant/weather?adcode=` | 已登录 | 高德实况天气代理，30 分钟进程缓存；无 Key/上游失败返回降级态，不泄露 Key |
| GET | `/api/v1/ext/assistant/daily-summary` | STUDENT | 今日待执行课次、周完成率、已复核周报摘要、未读数、近 3 天负荷与饮食；按 TRAINING/NUTRITION 授权裁剪 |
| POST | `/api/v1/ext/assistant/mood-hint` | STUDENT | 状态相关性参考，模型失败回退规则模板，固定免责声明与安全引导；总开关关闭返回 403 `ASSISTANT_DISABLED` |
| POST | `/api/v1/ext/assistant/chat` | 已登录（Session + CSRF） | 本人脱敏摘要的多轮问答；模型失败回退本地规则模板，红旗不适词直接安全引导；总开关关闭返回 403 `ASSISTANT_DISABLED` |

### 19.2 `POST /api/v1/ext/assistant/chat`

请求（JSON；必须携带当前 Session 与 `X-XSRF-TOKEN`，与既有 PC POST 一致）：

```json
{
  "message": "我今天练什么？",
  "history": [
    { "role": "user", "content": "上周测得怎么样？" },
    { "role": "assistant", "content": "上次已发布成绩中，50 米跑可以继续巩固。" }
  ]
}
```

- `message`：去掉首尾空白后 1～500 字；空值/超长返回 422 `VALIDATION_ERROR`（`fieldErrors` 指向 `message`）。
- `history`：可省略/为空数组；`role` 仅接受 `user`/`assistant`，`content` 1～500 字；一次最多提交 10 轮（20 条）。服务端只将**最近 8 轮**（16 条）送入模型，超出部分丢弃；传入非法角色或格式返回 422。
- 身份只取当前登录用户；请求体没有 `userId`，不能指定他人。服务端按该 `userId` 读取本人当前已发布成绩、本人今日待打卡课次、近 3 天饮食摘要（须已开启对应 TRAINING/NUTRITION 授权）与最近天气；不使用姓名/学号/登录名/证件号/班级名单/他人数据。本人当前已发布成绩还用于维度画像、优势/关注项与**只替换单项原始值的情景模拟**（详见 §19.3）；这两项还要求已开启 PROFILE（体质画像与目标模拟）授权，未开启时只返回授权提示，不生成也不编造画像/模拟结果。
- 模型调用沿用 `ExtLlmRouterService`（主备路由、熔断与切换）；发给模型的当前问题与历史会脱敏当前账号/姓名、身份证号、手机号及学号类字段，并要求模型不得复述或编造身份信息。模型输出经 JSON 解析、长度（≤360 字）、句数（≤4 句）与禁用词（诊断/处方/药物/补剂/减重等）校验；不通过或上游失败自动回退本地规则问答。开启 PROFILE 授权时，模型事实中另含只读 `profile`（维度、优势/关注项与已测原始值），供非画像类问题参考；维度画像与情景模拟本身的回答不调用模型。
- 红旗词（胸痛/胸部疼痛/胸口疼/胸闷/晕厥/晕倒/呼吸困难/喘不上气/喘不过气/严重低落/极度低落/严重焦虑/惊恐发作/绝望/自杀/自伤/想死/不想活）在**当前问题或保留的历史**命中时，不调用模型，直接返回固定安全引导，并建议停止运动、联系体育教师/校医/学校心理中心。
- 频率限制：同一用户每 60 秒最多 10 次请求（单实例内存计数，重启归零）；第 11 次返回 429 `TOO_MANY_ATTEMPTS`。不同用户互不影响。
- 响应不含完整对话的保存副本；对话只在客户端组件内存中保留，清空会话仅清本页消息，不调用后端删除接口。

响应示例：

```json
{
  "reply": "可以按今天的待打卡课次来安排；50 米跑先从起跑与摆臂练习开始。训练前充分热身、及时补水，如有不适请停止并联系体育教师或校医。",
  "source": "MODEL",
  "aiGenerated": true,
  "modelName": "assistant-mock",
  "fallbackReason": null,
  "disclaimer": "AI生成 · 仅供参考，不构成医疗或心理诊断",
  "safetyGuidance": null,
  "usedFacts": ["SCORE", "TRAINING", "NUTRITION", "WEATHER", "HISTORY"],
  "generatedAt": "2026-12-29T22:50:00"
}
```

- `source`：`MODEL`（模型成功）/ `RULE`（模型不可用或输出校验失败后的本地温和规则，或维度画像、单项情景模拟的确定性规则结果）/ `SAFETY`（红旗固定安全引导）。`aiGenerated` 仅在 `MODEL` 时为 `true`。
- `modelName`：模型名、`rule-qa-template-v1`、`rule-profile-v1`、`rule-simulation-v1` 或 `safety-guidance-v1`；`fallbackReason` 在模型失败回退时为 `MODEL_UNAVAILABLE`，安全引导时为 `SAFETY_RED_FLAG`，确定性画像/情景模拟规则分别为 `RULE_PROFILE` / `RULE_SIMULATION`（此时不调用模型）。
- `disclaimer` 固定为“AI生成 · 仅供参考，不构成医疗或心理诊断”；`safetyGuidance` 在安全引导时返回固定文案，其余为 `null`。
- `usedFacts` 标识本次可用的本人摘要维度：`SCORE`（已发布成绩短板，最多取最近成绩中最低的 2 项）、`PROFILE`（本次已读取维度画像/优势/关注项；须 PROFILE 授权）、`SIMULATION`（本次已按单项原始值重算情景结果）、`TRAINING`（今日待打卡课次）、`NUTRITION`（近 3 天饮食摘要）、`WEATHER`、`HISTORY`；未授权/无数据时不会注入对应内容。天气为按校园默认 adcode 的最近天气摘要，不含用户定位。
- 前端对每条助手气泡固定展示 `disclaimer` 与来源标签；提供快捷推荐问题、发送中状态、失败重试与“清空会话”。本次未实现会话跨设备同步、服务端会话存储、真实语音或工具调用。

### 19.3 维度画像与单项情景模拟（2026-12-30 新增）

- **画像**：读取本人**最新一次当前已发布成绩**，复用 `/api/v1/growth/me/profile` 的同一套只读计算（`dimension_mappings`）：速度、爆发力、耐力、柔韧性、力量五个维度标注已测/未测/未配置，身体形态单列，并给出相对优势项目、可关注薄弱项目与并列提示。原始值、单项得分来自已发布成绩；“未测/未配置”不参与优势/关注判断。作答示例：`依据你当前最新一次已发布成绩（总分 X 分），维度画像：速度 已测：50 米跑 9.1 秒 70.0 分；……相对优势：……；可关注：……`。
- **情景模拟**：一次只替换一个已测、可模拟项目的原始值，复用与正式评分相同的 `ScoringEngine` 重算单项得分、总分与差额（示例：`把 50 米跑改成 7.99 秒，总分能到多少？` / `如果 50 米跑 7.99 秒会怎样？`）。结果明确标注“不写回成绩、报告或历史记录，不预测训练效果”，并说明仅替换该项、其他项目保持原值；在内存中计算，不写数据库。区间型（如 BMI）与派生指标不可直接替换；不做单位自动换算；同一评分区间内得分不变时会明确说明。原始值为 0、负数、超过两位小数或项目不在本次成绩中时，返回相应校验提示，不执行模拟。
- **授权与边界**：`chat` 仅在 `app.growth.enabled=true` 且本人 PROFILE 授权 ACTIVE 时生成维度画像/情景模拟；未授权返回“请在授权设置开启「体质画像与目标模拟」……”提示，平台未启用或暂无已发布成绩时给出对应提示，不读取或编造画像/模拟数据。`PROFILE`/`SIMULATION` 仅表示本次实际使用的只读数据；历史画像/模拟结果不落库。非学生角色不进入该确定性处理，也不读取他人成绩。
- **识别与澄清**：可识别常见项目名/简称（如 50 米跑、立定跳远、BMI）及“如果/改成/变成/换成/调到”等意图；无法确定项目、数值或单位，或一次提到多个项目时，返回补充信息请求（必要时列出本次可模拟项目），不执行模拟、不写回成绩。
- **模型与提示边界**：画像/模拟回答直接由确定性规则生成，不让模型自由编造分数；模型仍可依据只读 `facts.profile` 回答“怎么提高 50 米跑”等训练建议类问题，并被明确要求不得编造模拟结果。该确定性规则是服务端能力分支，不改变模型路由/开关；**不是**对模型开放任意工具调用。

### 19.4 管理员启停与接入模型（2026-12-30 新增，P0）

- **总开关**：`V2_ASSISTANT_ENABLED`（GLOBAL `*`，持久化到既有 `ext_feature_flag`，未配置默认启用；10 秒缓存）。关闭后 `POST /ext/assistant/chat`、`POST /ext/assistant/mood-hint` 在摘要组装/模型调用前返回 `403 ASSISTANT_DISABLED`；`weather`、`daily-summary` 保持不变。`GET /ext/assistant/status` 始终可读，关闭时 `modelLabel=null`、`reason` 给出停用提示。管理端保存停用需二次确认。
- **模型选择**：`modelMode=SPECIFIC` 时把 `BIZ:ASSISTANT_CHAT` 与 `BIZ:ASSISTANT_MOOD_HINT` 两条路由指向同一 `providerId`；`modelMode=GLOBAL` 清除两条业务路由并回退全局默认；不改变全局默认渠道与其它业务路由。保存前校验渠道存在、启用、健康状态非 `UNHEALTHY`；`UNKNOWN` 则复用探测接口，探测失败返回 `422 PROVIDER_UNHEALTHY`；非法参数/缺渠道返回 `422 INVALID_ASSISTANT_CONFIG`，不存在/停用分别返回 `422 PROVIDER_NOT_FOUND` / `422 PROVIDER_DISABLED`，校验失败时不写开关与路由。
- **配置返回**：`GET /ext/admin/assistant/config` 返回 `enabled/aiEnabled/modelMode/providerId/effectiveModelLabel/effectiveSource/providers[]`；`aiEnabled` 当前固定 `true`（P1 规则模式开关 `V2_ASSISTANT_CHAT` 仅预留常量未启用）；`effectiveSource` 为 `SPECIFIC/GLOBAL_DEFAULT/FALLBACK/NONE`；`providers[]` 仅返回已启用渠道展示字段，不包含 `baseUrl`、密钥、掩码密钥。保存写 `audit_logs.action=ASSISTANT_CONFIG_UPDATE`，`reason` 仅记录 `enabled/modelMode/provider/providerId`，不含密钥/BaseURL/对话。
- **清除路由持久化**：既有 `ext_llm_switch_log` 不新增迁移；`ExtLlmRouterService.clearRoute` 写 `switch_type=MANUAL` 且 `trigger_reason` 以“清除路由：”开头的清除日志，`rebuildRoutesFromLogs()` 识别后抑制同范围更早路由日志，保证切回全局默认后重启不会复活旧 BIZ 路由。清除/指定保存异常时补偿原开关与原路由。
- **前端入口**：管理端 `/admin/ext/model-console` 新增「小析助手」页签（`AdminAssistantSettings.vue`，位于模型渠道之后、模型路由之前）；学生端 `AppLayout.vue` 依据 `/ext/assistant/status` 决定是否渲染 `XiaoXiAssistant`（初始/失败不渲染，登录、路由切换、页面可见与 60 秒轮询刷新；收到 `ASSISTANT_DISABLED` 立即隐藏并提示一次）。
