# APP-01 普通用户开放与 uni-app 小程序接入需求文档（含学生端训练打卡）

> 版本：v1.1（规划需求文档 + 一期 Codex 执行说明）  
> 日期：2026-12-29  
> 状态：**一期（校内学生小程序打卡 MVP）已实现并完成 lead 收尾验收（工作区未提交，见下方 22:17 补记）；普通用户开放（二期）仍暂不实现。**  
> 登记位置：已写入 [需求实现文档](需求实现文档.md) 顶部 APP-01 条目、§2.4 与 §2.7（N3/普通市民二期仍属当前范围外；一期已按本文 §11 执行完成，见 22:17 补记；二期另立任务）  
> 关联现状：[需求实现文档](需求实现文档.md) · [SEC-01c 忘记密码与管理员重置密码闭环](SEC-01c_忘记密码与管理员重置密码闭环_需求分析与实现文档.md)  
> 基线说明：当前系统明确将“原生 App/小程序/PWA（N3）”与“普通市民注册”列为范围外；本需求批准后作为**新增立项需求 APP-01**推进，不改变现有校内 PC 端主链路。
>
> **2026-12-29 22:17 一期实现状态补充（工作区未提交）**：APP-01 一期（校内学生小程序打卡 MVP）已实现并由 lead 完成收尾验收：后端新增 `/api/v1/app/**` 独立 Bearer 安全链（`com.healthcheck.app` 包、`V26__app_refresh_tokens.sql`、`app_refresh_tokens` 表；业务表 45 张）；`mobile/` 新建 uni-app + Vue 3 + TypeScript 工程（8 页面：登录 / 强制改密 / 首页 / 训练授权 / 计划与日历 / 打卡 / 打卡记录 / 我的）。实测：`mobile` typecheck、H5 构建、mp-weixin 构建退出码均为 0；H5 以 `VITE_API_BASE_URL=http://127.0.0.1:18080` 对接真实后端（`health_check` 开发库、虚构账号 `student_a`），Edge 无头 390×844 走通 登录 → 首页 → 计划/日历 → 打卡（已完成 / 20 分钟 / RPE 5）→ 打卡记录 → 我的 → 退出登录 全流程，真实接口全部 200/204、无 pageerror、390px 横向溢出 0；测试写入的 1 条打卡记录、3 条 APP 审计与 4 条刷新令牌已清理。后端集成测试（`AppIntegrationTest` 10 项、`AppGrowthDisabledTest` 1 项）通过；最终后端全量（2026-12-29 23:27～23:29，含并行会话新增 V27 与测试）**32 类 / 249 项**通过，Flyway 在 `health_check_test` clean+migrate 至 V27（含 V26）；`package` 因 18080 运行中占用主 target JAR 被锁，以相同源码在隔离副本打包退出码 0（待 18080 重启后重打主 target）。证据：[docs/evidence/app-01-mobile-20261229/](evidence/app-01-mobile-20261229/README.md)、`mobile/README.md` §10、`progress.md` 与 `test-record.md` 末节。未验证：微信开发者工具/真机/HTTPS 合法域名；强制改密、未授权/撤回、`GROWTH_DISABLED`、401 并发刷新、409 冲突、422 字段、弱网等分支的真实后端浏览器实测（由集成测试与 mock 契约自检覆盖）。**二期普通用户开放、独立 `app_users`、教师/管理端小程序、微信/短信/邮箱验证码登录仍未实现。**
>
> **2026-12-29 20:50 现状补充（V24，已实现、工作区未提交）**：用户另要求先开放 PC Web 的登录/注册/找回与角色首页，当前已在现有 `users` 表新增 `GENERAL_USER`（普通用户，`/general`）与 `ACADEMIC_AFFAIRS`（院系教务，`/academic-affairs`）两个 Web 角色，并开放公开自助注册、邮箱/短信验证码找回密码；两者仅可访问各自静态首页、个人中心与站内通知，不可访问校内体测/班级/成绩/教师/管理数据。**这与本文件规划中“普通用户使用独立 `app_users` 表、不混入 `users` 表”的移动端/二期隔离方案不同**：本文件的 uni-app 小程序一期、`/api/v1/app/**` Token 链、独立 `app_users` 与普通用户业务功能仍全部未实现，继续按本文 §11 执行；当前 Web 普通用户角色只是临时收口的账号角色，未来二期如需独立 C 端体系应迁移或并行建设，不将当前 `users.role=GENERAL_USER` 直接视为 APP-01 已完成。**（以上为 20:50 时点口径；uni-app 一期已在 22:17 实现，见上方补记。）**

## 1. 背景与目标

当前系统为校内 PC Web 系统，角色固定为 `STUDENT / TEACHER / ADMIN`，认证采用 Session + CSRF；训练计划与打卡已经实现，入口在 PC 学生端（`POST /api/v1/growth/me/sessions/{sessionId}/log`）。现有能力不应重写，但缺少移动端入口，且尚未向非校内普通用户开放。

本需求包含两个目标：

1. **新增 uni-app 小程序端**：第一优先支持**校内学生登录后在手机上查看训练计划并完成打卡**，与 PC 端共用同一套计划、课次、打卡、决策和统计规则，数据实时一致。
2. **逐步向普通用户开放部分功能**：新增独立 C 端账号与接口边界，普通用户可使用公开内容与个人工具，但不得访问任何校内体测、班级、成绩、教师或管理数据。

### 1.1 一期与后续范围划分

| 阶段 | 范围 | 交付重点 |
| --- | --- | --- |
| 一期（学生小程序打卡 MVP） | 校内学生登录、强制改密适配、训练授权、查看当前计划/日历、提交打卡、查看打卡结果/历史、退出登录 | 小程序可完整打卡，PC 端数据一致；不开放普通用户注册 |
| 二期（普通用户基础开放） | 独立 C 端账号、微信/手机号登录（需对应渠道资质）、公开内容、营养参考等只读功能 | 普通用户与校内数据完全隔离；具备隐私政策与账号注销 |
| 三期（扩展） | 普通用户个人训练打卡/记录、H5/App 编译适配、更多公开工具 | 按运营与合规评估逐步开放，不默认一次性全开 |

## 2. 术语与角色边界

| 角色 | 账号来源 | 可访问范围 | 不可访问 |
| --- | --- | --- | --- |
| 校内学生 `CAMPUS_STUDENT` | 现有 `users` 表，`role=STUDENT`，由管理员创建或 CSV 导入；**不开放公开注册** | 小程序学生端：训练授权、本人计划、本人课次打卡、本人打卡结果、改密/退出 | 其他学生数据、班级管理、教师/管理员接口、体测成绩管理接口 |
| 普通用户 `GENERAL_USER` | 新增独立 `app_users` 表，后续通过微信小程序登录或手机号验证创建 | 公开内容、公开营养参考、个人工具（按开放清单） | 所有校内用户、学生、班级、成绩、体测、教师、管理员数据 |
| 教师/管理员 | 现有 `users` 表 | 本需求不提供小程序教师端/管理端；后续另立需求 | 一期不涉及 |

**账号隔离原则**：普通用户不得混入现有 `users` 表，不得仅靠新增一个 `role=GENERAL` 复用校内账号权限逻辑；校内学生也不因使用小程序而变成普通用户账号。Token 中必须带有 `principalType`（`CAMPUS_STUDENT` / `GENERAL_USER`），服务端按类型和 id 解析当前主体。

## 3. 功能需求

### 3.1 校内学生小程序登录与账号

| 编号 | 需求 | 说明 |
| --- | --- | --- |
| FR-S-01 | 学生账号登录 | 小程序提供登录页，使用现有校内账号（登录名/学号）和密码登录；只允许 `role=STUDENT` 且 `enabled=1` 的账号进入学生端。教师/管理员账号在此入口拒绝或提示“请使用校内 PC 端” |
| FR-S-02 | 不自助注册 | 小程序不提供校内学生注册入口；账号仍由管理员在“账号管理”创建或 CSV 导入，口径与 PC 一致 |
| FR-S-03 | 登录失败提示 | 账号不存在/密码错误统一提示“账号或密码错误”，不泄露账号是否存在；连续失败需限流/验证码（至少后端按账号+IP 限制） |
| FR-S-04 | 登录态 | 登录成功返回短期 Access Token + Refresh Token 与用户摘要；客户端只保存 Token，不保存密码；Token 刷新失败或被撤销时回登录页 |
| FR-S-05 | 退出登录 | 退出时调用服务端撤销当前设备 Refresh Token，并清空本地登录态 |
| FR-S-06 | 修改密码 | 小程序“我的”提供修改密码（原密码 + 新密码，沿用现有密码长度 8～72 与强度口径）；修改成功后撤销当前账号所有旧 Token，要求重新登录 |
| FR-S-07 | 管理员重置密码适配 | 管理员在 PC 端重置学生密码后，学生可使用临时密码在小程序登录；后端返回 `mustChangePassword=true` 时，小程序必须强制进入改密页，改密成功前不得进入打卡/计划页面；后端同样拦截并返回 `403 PASSWORD_CHANGE_REQUIRED` |
| FR-S-08 | 账号停用/凭据变更 | 账号被停用或 `credential_version` 变化后，小程序 Token 下一次请求立即失效（401），客户端清理登录态 |
| FR-S-09 | 微信绑定（可选，后置） | 可在“我的”中绑定微信 openid 以支持微信快捷登录；绑定必须由已登录学生主动发起并校验当前密码/验证码；一期可仅做账号密码登录，不把微信绑定作为前置条件 |

### 3.2 校内学生小程序训练打卡（核心）

**总原则：小程序只新增移动端适配接口，不复制一套打卡业务规则；所有校验、决策、计划暂停、幂等、版本冲突和审计继续由现有训练计划/打卡服务统一处理，确保 PC 端与小程序端行为一致。**

| 编号 | 需求 | 说明 |
| --- | --- | --- |
| FR-C-01 | 功能开关 | 沿用服务端 `GROWTH_ENABLED`；关闭时小程序训练入口显示“综合提升功能当前未启用”，不展示打卡表单，不绕过服务端校验 |
| FR-C-02 | 训练授权 | 沿用现有分用途授权；打卡前必须存在 `TRAINING` 用途的 `ACTIVE` 授权；未授权时展示授权说明与“同意并开启”按钮；撤回授权后按现有规则处理（需按后端返回结果展示，不在小程序另造规则） |
| FR-C-03 | 查看当前计划 | 小程序展示当前计划、计划状态（ACTIVE/PAUSED/FROZEN 等）、课次列表与日期；无当前计划时展示空态与 PC 端一致的处理指引，小程序不新增自动生成计划规则 |
| FR-C-04 | 查看训练日历 | 可按周/日期范围查看本人课次与打卡状态，只返回当前学生本人数据；跨学生查询必须 403 |
| FR-C-05 | 选择课次打卡 | 仅 `SCHEDULED` 且属于本人当前 ACTIVE 计划的课次允许打卡；支持查看当天待打卡课次列表并进入打卡页 |
| FR-C-06 | 打卡表单 | 字段与现有后端一致：打卡结果 `outcome`（DONE 已完成 / PARTIAL 部分完成 / SKIPPED 跳过 / ABORTED 中止）、`actualMinutes` 实际训练分钟数、`rpe` 主观用力程度 RPE（0～10 整数）、`discomfort` 是否出现身体不适、`reasonCode` 原因编码（可选≤30 字符）、`expectedVersion` 版本号（更新已有打卡时携带） |
| FR-C-07 | 字段校验 | DONE/PARTIAL 以及非不适导致的中止必须填写实际分钟数（1～600）和 RPE（0～10）；SKIPPED 不采集时长与 RPE；校验规则严格复用后端，前端做即时提示但不替代后端校验 |
| FR-C-08 | 打卡提交幂等 | 同一课次重复提交相同内容按现有幂等逻辑返回原记录且不重复累计；小程序提示“已打卡/已返回原记录”，不重复生成记录 |
| FR-C-09 | 版本冲突 | 已有打卡记录修改时须携带当前 `expectedVersion`；冲突返回 `409 VERSION_CONFLICT` 时提示“打卡记录已被更新，请刷新后重试”，重新拉取最新数据 |
| FR-C-10 | 计划状态拦截 | 计划 PAUSED/FROZEN/非 ACTIVE、课次已取消/已有不允许的操作时，展示后端返回的中文原因（如“计划已暂停，不能继续打卡…”“该课次已取消”），不得在小程序端绕过 |
| FR-C-11 | 身体不适与负荷决策 | 沿用 `GrowthLogService` 现有决策：记录 discomfort、RPE、时长后由后端返回 `decisionCode/decisionMessage/planPaused/pausedNow/lighterCandidates/recommendedAction/adjustmentHint`；小程序展示后端决策结果与安全提示，**不做医疗诊断、不自行生成减重/热量缺口结论** |
| FR-C-12 | 打卡后状态刷新 | 打卡成功后立即刷新当前计划/课次/打卡记录与相关周报状态；PC 端刷新后看到同一记录，小程序端不维护独立打卡库 |
| FR-C-13 | 打卡记录与历史 | 小程序可查看本人最近打卡记录（课次、结果、时长、RPE、不适标记、提交时间、决策提示）；不提供删除/篡改他人记录入口 |
| FR-C-14 | 暂停/恢复/调整入口 | 一期只读展示暂停/冻结状态与后端给出的提示（例如暂停原因、需提交恢复申请）；如需在小程序发起暂停/恢复/调整，复用现有接口能力并在二期评估，不在一期自造审批流 |
| FR-C-15 | 弱网与重复点击 | 提交按钮防重复点击；超时或网络失败展示“结果未知，请刷新确认”，用户重新进入课次先以服务端记录为准，避免重复打卡 |
| FR-C-16 | 文案与无术语化 | 面向学生的字段使用中文名称并附简短说明，如“实际训练时长”“主观用力程度（0～10，越大越吃力）”；不直接暴露内部枚举给用户，仅提交接口时使用标准枚举 |

### 3.3 普通用户开放（二期）

| 编号 | 需求 | 说明 |
| --- | --- | --- |
| FR-G-01 | 独立账号体系 | 新增 `app_users`；普通用户通过微信小程序登录（code 换 openid）或手机号验证码注册/登录；具体渠道按上线资质启用，未配置渠道时明确提示暂不可用，不做假验证码/假登录 |
| FR-G-02 | 身份绑定 | 支持一个普通用户绑定多个登录身份（微信、手机号、邮箱）；不把校园 `users` 与 `app_users` 合并；同一学生在小程序中走校内学生身份，不创建普通用户重复账号 |
| FR-G-03 | 公开内容 | 匿名或普通用户可访问 `/api/v1/public/**`：体质健康科普、评分规则说明、公开训练参考内容、公开食物营养参考等；只返回明确标记为公开的字段 |
| FR-G-04 | 普通用户个人功能 | 二期按开放清单提供个人工具（如营养参考查询、个人训练记录）；不得默认开放校内体测成绩、班级名单、教师统计、官方评分结果等数据 |
| FR-G-05 | 普通用户自助找回 | 普通用户没有学校管理员线下核验，必须提供自助找回路径（微信身份免密登录/手机号验证码重置）；管理员重置密码闭环仅适用于校内账号，不适用于普通用户 |
| FR-G-06 | 隐私与账号注销 | 提供隐私政策/用户协议确认、个人信息查看、账号注销（或停用）与数据删除说明；健康相关数据遵循最小必要和明示同意原则 |
| FR-G-07 | 普通用户打卡（三期，可选） | 如开放普通用户训练打卡，另建普通用户个人打卡表与轻量规则，**不复用校内 `GrowthLogService` 的班级/计划约束，也不写入校内成绩/计划表**；本条不纳入一期验收 |

## 4. 非功能与安全需求

| 编号 | 要求 |
| --- | --- |
| NFR-01 | 校内原有 PC 端继续使用 Session + CSRF；新增 `/api/v1/app/**` 使用 Bearer Token 无状态鉴权，不依赖 Cookie/CSRF；两套安全链互不影响，禁止全局关闭 CSRF |
| NFR-02 | Token 方案：短期 Access Token（建议 15～30 分钟）+ Refresh Token（数据库仅存哈希，支持轮换、撤销、过期）；退出登录、修改密码、管理员重置密码、账号停用后旧 Token 必须失效 |
| NFR-03 | 授权最小化：校内学生 Token 只能访问 `/api/v1/app/student/**` 及 `/api/v1/app/me` 等明确接口，绝不能访问 `/api/v1/admin/**`、`/api/v1/growth/teacher/**`、`/api/v1/growth/admin/**` 或其他学生的资源；服务端对每个资源做归属校验 |
| NFR-04 | 复用服务层：小程序打卡调用现有 `GrowthLogService`/`GrowthPlanService`/`GrowthAccessService` 或抽出的共享应用服务，禁止复制校验/决策逻辑造成两端不一致 |
| NFR-05 | Token、密码、微信 AppSecret、短信密钥不得写入日志、数据库明文、前端源码或仓库；微信 AppSecret 只放后端环境变量；接口全链路 HTTPS |
| NFR-06 | 登录、验证码、注册、Token 刷新接口必须有频率限制/防刷；公开只读接口按需限流；所有 C 端写操作沿用统一错误码与字段校验格式（422 风格） |
| NFR-07 | 数据库只新增 Flyway `V24+` 迁移，不改 V1～V23 旧迁移；校内既有表（`users`、训练计划/打卡表等）不因 C 端引入而破坏性改造 |
| NFR-08 | 小程序端不引入 Element Plus，使用 uni-app 兼容组件（uni-ui 或 uview-plus 择一）；适配 375px/390px、安全区、基础加载/空态/失败态；不做复杂动画与额外依赖 |
| NFR-09 | 兼容现有测试与功能：PC 端登录、公开认证页、学生成长/打卡、管理员账号管理、SEC-01c 强制改密不得回归；不改变现有 Web API 契约 |
| NFR-10 | 不提供医疗诊断、处方、减重目标或补剂建议；所有训练反馈沿用现有规则与安全提示，页面明确“本系统不替代医疗建议” |

## 5. 接口设计建议

### 5.1 认证与通用

```text
POST /api/v1/app/auth/student/login      // 校内学生账号密码登录（一期）
POST /api/v1/app/auth/general/login      // 普通用户登录（二期，按渠道）
POST /api/v1/app/auth/refresh            // Refresh Token 轮换
POST /api/v1/app/auth/logout             // 撤销当前设备 Token
GET  /api/v1/app/me                      // 当前主体、角色、mustChangePassword、功能开关
PUT  /api/v1/app/me/password             // 改密（校内学生清除 mustChangePassword；普通用户走自身逻辑）
POST /api/v1/app/auth/general/register   // 普通用户注册（二期，如需）
```

登录响应示例（仅字段约定，最终以实现文档为准）：

```json
{
  "accessToken": "...",
  "refreshToken": "...",
  "expiresIn": 1800,
  "user": {
    "id": 1001,
    "displayName": "学生甲",
    "principalType": "CAMPUS_STUDENT",
    "role": "STUDENT",
    "mustChangePassword": false
  }
}
```

### 5.2 校内学生小程序训练打卡

```text
GET  /api/v1/app/student/growth/status
GET  /api/v1/app/student/growth/consents
POST /api/v1/app/student/growth/consents/{purpose}/grant
POST /api/v1/app/student/growth/consents/{purpose}/withdraw
GET  /api/v1/app/student/growth/plans/current
GET  /api/v1/app/student/growth/plans/calendar?from=&to=
POST /api/v1/app/student/growth/sessions/{sessionId}/log
```

- 以上接口必须在服务端校验：当前主体为 `CAMPUS_STUDENT`、账号启用、`must_change_password=0`、`GROWTH_ENABLED=true`、课次属于当前学生、计划/课次状态允许、训练授权有效；
- 请求/响应字段复用现有训练领域 DTO 语义（`outcome/actualMinutes/rpe/discomfort/reasonCode/expectedVersion` 与决策响应字段），不返回教师/管理端敏感字段；
- 错误码与 PC 一致：`401`（Token 失效/撤销）、`403 PASSWORD_CHANGE_REQUIRED` / `FORBIDDEN`、`409 PLAN_PAUSED` / `PLAN_NOT_ACTIVE` / `SESSION_CANCELLED` / `VERSION_CONFLICT`、`422 VALIDATION_ERROR`、`404 SESSION_NOT_FOUND` 等。

### 5.3 公开与普通用户接口（二期）

```text
GET  /api/v1/public/...                  // 匿名只读公开内容
GET  /api/v1/app/general/...             // 普通用户个人功能（按开放清单逐项启用）
```

- `/api/v1/public/**` 只允许匿名只读白名单接口，必须独立 Controller 与 DTO；
- 普通用户 Token 的 `principalType=GENERAL_USER` 不得被学生端/校内端接口接受。

## 6. 数据模型建议（新增迁移 V24+）

> 具体版本号以实施时实际最高迁移 +1 为准，禁止修改旧迁移；以下为逻辑表设计，不直接建表。

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `app_users` | `id`, `nickname`, `avatar_url`, `status`, `created_at`, `updated_at` | 普通用户账号；`status=ACTIVE/DISABLED` |
| `app_identities` | `id`, `principal_type`, `principal_id`, `provider`, `provider_user_id`, `created_at` | 通用登录身份绑定：`principal_type=CAMPUS_STUDENT/GENERAL_USER`；`provider=WECHAT_MINI/PHONE/EMAIL`；对 `(provider, provider_user_id)` 唯一；校内学生微信绑定也走此表，不修改 `users` 主键/角色 |
| `app_refresh_tokens` | `id`, `principal_type`, `principal_id`, `token_hash`, `client_type`, `device_id`, `expires_at`, `revoked_at`, `created_at`, `last_used_at` | Refresh Token 只存哈希；支持按设备撤销；Token 刷新轮换时旧 token 置 `revoked_at` |
| `app_personal_checkins` | 见三期评估 | 仅普通用户个人打卡使用，不与校内 `growth_*` 训练表混用；一期不建 |

- 校内学生使用现有 `users`、训练计划/课次/打卡表，**不新建第二套学生账号和打卡表**；
- Access Token 建议采用短时效签名 Token 或服务端会话表；无论哪种方案，每次请求必须能校验账号启用状态与 `credential_version`/撤销状态，确保管理员重置密码和停用账号立即生效；
- 普通用户数据与校内数据物理分表、接口分流；涉及手机号等个人信息时按最小必要存储并脱敏展示。

## 7. uni-app 端设计

### 7.1 工程与技术栈

- 新建独立目录 `mobile/`（或 `frontend-uniapp/`），不把 PC `frontend/` 的 Element Plus 页面复制过去；
- Vue 3 + TypeScript + Vite + uni-app + Pinia + uni-ui 或 uview-plus；
- 统一 `src/utils/request.ts`：环境变量配置 API 根地址；自动带 `Authorization: Bearer <accessToken>`；401 尝试用 Refresh Token 刷新并合并并发刷新请求，刷新失败清登录态跳登录；统一处理 `PASSWORD_CHANGE_REQUIRED`、`CONSENT_REQUIRED`、`GROWTH_DISABLED`、网络错误；
- Token 存储使用 `uni.setStorageSync`（小程序/App/H5 平台封装），不存密码、不打印到控制台；退出/改密/失效时清理；
- 微信小程序上线前配置 HTTPS 合法域名；H5 配置 CORS；App 按平台要求配置隐私清单。

### 7.2 页面清单（一期）

| 页面 | 功能 | 关键状态 |
| --- | --- | --- |
| 登录页 | 校内学生账号 + 密码登录；去公开内容入口（二期） | 空值、Caps Lock 可选提示、登录失败、限流提示、服务不可用 |
| 强制改密页 | `mustChangePassword=true` 时强制展示；原密码/临时密码 + 新密码确认；成功后回登录页 | 校验错误、改密失败、成功退出 |
| 首页 | 功能入口：训练打卡、我的计划/日历、我的（占位公开内容入口） | 功能开关关闭、未授权提示 |
| 训练授权页 | 查看/授予/撤回 `TRAINING` 训练授权，展示授权用途与说明 | 未授权拦截、撤回确认、撤回结果 |
| 当前计划/日历页 | 当前计划状态、周课次列表、当天待打卡课次、空态 | 无计划、计划暂停/冻结、课次已取消 |
| 打卡页 | 选择结果、填写时长/RPE、不适开关、原因、提交；展示后端决策结果与安全提示 | 字段校验、重复提交幂等提示、版本冲突、网络异常重试、计划已暂停 |
| 打卡记录页 | 本人打卡历史与反馈摘要 | 空态、加载失败、刷新 |
| 我的 | 当前账号、修改密码、退出登录、关于/隐私说明（二期） | 改密后重新登录、Token 失效回登录 |

### 7.3 文案示例

- 打卡页标题：`训练打卡`
- 结果选项：`已完成` / `部分完成` / `已跳过` / `中途停止`
- 字段：`实际训练时长（分钟）`、`主观用力程度（0～10，越大越吃力）`、`训练中是否出现身体不适`
- 未授权：`完成训练打卡需要先开启“训练计划与打卡”授权`
- 已完成：`本次打卡已记录`
- 重复提交：`该课次已有相同打卡记录，未重复累计`
- 计划暂停：`计划已暂停，暂不能打卡；如需恢复请按页面提示提交恢复申请`
- 安全提示：`如训练中出现明显不适，请立即停止并联系老师或就医；本系统不替代医疗诊断`

## 8. 验收标准

### 8.1 一期（学生小程序打卡）必须全部通过

1. 管理员创建的 `STUDENT` 账号可在小程序登录；`TEACHER/ADMIN` 或停用账号不能进入学生端；无公开注册入口。
2. 学生首次登录若 `mustChangePassword=true`，只能进入改密页；改密成功前调用计划/打卡接口返回 `403 PASSWORD_CHANGE_REQUIRED`；改密成功后可重新登录并打卡。
3. 未授予 `TRAINING` 授权不能打卡并返回明确授权拦截；授权后可见计划、日历与课次。
4. 小程序打卡与 PC 端使用同一数据：在小程序提交 DONE/PARTIAL/SKIPPED/ABORTED 后，PC 端刷新立即看到相同打卡记录、决策结果与计划状态变化。
5. 字段校验一致：时长 1～600、RPE 0～10、SKIPPED 不采集时长/RPE、不适标记触发既有决策/暂停规则；非法输入返回 422 字段错误。
6. 重复提交相同打卡幂等返回、不重复累计；版本冲突返回 409 并提示刷新；计划暂停/冻结/课次取消返回对应冲突提示。
7. 越权测试：学生 A 的 Token 访问学生 B 的课次打卡返回 403；学生 Token 访问 `/api/v1/admin/**`、教师/管理端接口返回 403；普通 Token 不能冒用校内接口。
8. Token 测试：过期 Access Token 刷新成功；Refresh Token 轮换后旧 Refresh Token 失效；退出登录、修改密码、管理员重置密码、账号停用后旧 Token 下一次请求 401。
9. 小程序端覆盖登录、强制改密、授权、计划、日历、打卡、记录页面加载/空态/失败态，无控制台敏感信息输出；真机/开发者工具与 PC 端联合验证至少 1 条完整打卡闭环。
10. 后端全量测试、前端 PC 端相关测试、uni-app typecheck/build 通过，测试仅使用独立测试库；不回归现有 PC 功能。

### 8.2 二期（普通用户开放）验收

1. 普通用户只能通过独立 `app_users` 登录，能访问 `/api/v1/public/**` 和明确开放的普通用户接口；访问任何校内接口返回 401/403。
2. 普通用户可使用已启用的登录方式，具备自助找回路径；未配置的渠道明确提示不可用，不伪造成功。
3. 隐私政策/用户协议可查看并确认；提供账号注销/停用与数据处理说明；手机号等敏感字段脱敏展示，日志无明文密码/Token。
4. 开放功能清单逐项验收，未列入清单的功能不暴露入口且接口不可访问；校内 PC 端与一期学生小程序打卡不回归。

## 9. 实施顺序建议

1. **先做后端基础层**：设计并评审 `app_*` 表与 Token 方案；新增独立无状态安全链；实现学生登录/刷新/退出/改密适配，以及 `/api/v1/app/student/growth/**` 适配接口（调用现有服务，不复制业务规则）；补集成测试与越权测试。
2. **再做 uni-app 小程序壳与打卡闭环**：`mobile/` 工程、request 封装、登录/强制改密/授权/计划/日历/打卡/记录/我的；开发者工具与 PC 联调，确认真实数据一致。
3. **然后开放普通用户能力**：准备 `app_users` 与身份绑定、微信/手机号渠道资质、公开内容接口、隐私合规与注销；上线前做灰度和安全测试。
4. **最后再考虑扩展**：普通用户个人训练打卡、H5/App 编译适配、教师端/管理端移动化等另立需求，不与一期混做。

## 10. 明确不做（一期范围外）

- 不做校内学生公开注册、不做普通用户与校内账号合并；
- 不做小程序教师端/管理端、不做体测成绩录入/修改/统计导出；
- 不接短信/邮箱自助找回普通用户以外的未实现渠道，不做假验证码/假登录；
- 不做可穿戴数据、心率、位置轨迹、拍照识别、社区/排行/支付/广告；
- 不做医疗诊断、减重目标、补剂建议；
- 不修改现有 PC Session+CSRF 机制、不修改旧迁移、不破坏 SEC-01c 强制改密与既有训练打卡接口。

## 11. Codex 执行说明（一期：校内学生小程序打卡 MVP）

> 给 Codex：**只执行一期**。二期普通用户注册/登录/公开内容/`app_users` 业务、教师端/管理端小程序均不在本轮；不要自行扩大范围。执行前先按以下顺序阅读项目规则与现状，再改代码。

### 11.1 阅读顺序与工作区保护

1. 读取：`AGENTS.md` → `docs/guides/AI开发提示词.md` → `01_任务指导书.md` → `02_任务实现文件.md`。
2. 读取：本文档 §1.1 一期范围、§2、§3.1、§3.2、§4、§5、§6、§7、§8.1、§10，以及 [需求实现文档](需求实现文档.md) 顶部 APP-01 条目、SEC-01c 条目、§0 当前口径。
3. 只读核对现有代码：
   - 后端：`SecurityConfig`、`AccountStatusFilter`、`AuthService`、`AccountService`、`UserMapper`、`User`、`SecurityUser`、`GrowthStudentController`、`GrowthLogService`、`GrowthPlanService`、`GrowthAccessService`、`LogDtos`、`PlanDtos`、`backend/src/main/resources/db/migration/` 最新迁移；
   - 前端：`frontend/src/api/growth.ts`、`frontend/src/views/student/StudentGrowthPlan.vue`、`StudentGrowthConsents.vue`、`StudentGrowthReviews.vue`，核对现有打卡字段与提示口径。
4. **工作区保护**：执行前运行 `git status --short`。当前工作区存在 SEC-01c、公开认证页、UI 修复等未提交改动，必须全部保留；禁止 `git reset / checkout / stash / clean / commit / push`，不得覆盖或回退已有代码与文档。

### 11.2 后端实现清单

1. **新增 Flyway 迁移**：以当前实际最高迁移版本 +1 命名（当前快照最高为 V23），禁止修改旧迁移。一期新增 `app_refresh_tokens` 表（`id、principal_type、principal_id、token_hash、client_type、device_id、expires_at、revoked_at、created_at、last_used_at`），Token 只存哈希；一期 `principal_type` 仅使用 `CAMPUS_STUDENT`，复用 `users` 表，不建 `app_users`，不修改 `users.role` 枚举与旧数据。
2. **新增独立无状态安全链**：`/api/v1/app/**` 使用 Bearer Token，不依赖 Cookie/CSRF；现有 PC `/api/v1/**` 继续 Session + CSRF，禁止全局关闭 CSRF 或放宽现有权限。显式放行 `POST /api/v1/app/auth/student/login`、`POST /api/v1/app/auth/refresh`；其余 app 接口需 Token。
3. **学生登录**：`POST /api/v1/app/auth/student/login`，请求包含 `login、password、clientType、deviceId`。仅允许 `users.role='STUDENT' AND enabled=1`；账号不存在/密码错误统一提示“账号或密码错误”；教师/管理员账号拒绝进入学生端；返回 Access Token、Refresh Token、过期时间及 `user{id, login, displayName, role, principalType:'CAMPUS_STUDENT', mustChangePassword}`。
4. **Token 生命周期**：Access Token 短期有效（建议 15～30 分钟）；Refresh Token 存数据库哈希，支持轮换、撤销、过期，轮换后旧 Refresh Token 失效；每次请求校验用户存在、`enabled=1`、`role=STUDENT`，并核对 `users.credential_version` 与签发时一致；管理员重置密码、用户改密、账号停用后旧 Token 下一次请求立即 401；不把密码/Token 明文写入日志。
5. **退出与改密**：`POST /api/v1/app/auth/logout` 撤销当前设备 Refresh Token；`PUT /api/v1/app/me/password` 校验原密码 + 新密码（沿用 8～72 位规则），成功清除 `must_change_password`、递增 `credential_version`、撤销该学生全部 Refresh Token；`GET /api/v1/app/me` 返回 `mustChangePassword`。当 `must_change_password=1` 时仅允许 `GET /api/v1/app/me`、`PUT /api/v1/app/me/password`、`POST /api/v1/app/auth/refresh`、`POST /api/v1/app/auth/logout`，其余学生端接口返回 `403 PASSWORD_CHANGE_REQUIRED`。
6. **学生训练适配接口**（只调用现有服务，不复制业务规则）：
   - `GET /api/v1/app/student/growth/status`
   - `GET /api/v1/app/student/growth/consents`
   - `POST /api/v1/app/student/growth/consents/{purpose}/grant`
   - `POST /api/v1/app/student/growth/consents/{purpose}/withdraw`
   - `GET /api/v1/app/student/growth/plans/current`
   - `GET /api/v1/app/student/growth/plans/calendar?from=&to=`
   - `POST /api/v1/app/student/growth/sessions/{sessionId}/log`
   - 必须复用 `GrowthAccessService` / `GrowthPlanService` / `GrowthLogService` 等现有服务，保持 `GROWTH_ENABLED` 开关、`TRAINING` 授权、仅本人课次、计划/课次状态、`DONE/PARTIAL/SKIPPED/ABORTED`、时长 1～600、RPE 0～10、discomfort、幂等、`expectedVersion` 版本冲突、身体不适与计划暂停决策与 PC 端完全一致；
   - 当前学生身份必须由服务端解析 Token 后重新查询 `users` 得到，禁止信任前端 userId；访问他人课次返回 403；不返回教师/管理端敏感字段。
7. **限流与错误口径**：登录/刷新接口做基础防刷/失败限流；错误沿用项目统一结构和 422 字段校验风格（401、403 `PASSWORD_CHANGE_REQUIRED`/`FORBIDDEN`、404、409、422 等）。

### 11.3 uni-app 小程序端实现清单

1. 新建独立目录 `mobile/`，不改 `frontend/` 的 Element Plus 页面；技术栈 Vue 3 + TypeScript + Vite + uni-app + Pinia + uni-ui 或 uview-plus（二选一，依赖最少）。
2. 统一 `src/utils/request.ts`：环境变量配置 API 根地址；自动带 `Authorization: Bearer <accessToken>`；401 时合并并发刷新 Token 并重放请求，刷新失败清登录态跳登录；统一处理 `PASSWORD_CHANGE_REQUIRED` 跳强制改密页、`CONSENT_REQUIRED` 跳授权页、`GROWTH_ENABLED=false` 展示未启用、422 字段错误、409 冲突；Token 仅用 `uni.setStorageSync` 保存，禁止保存密码或打印敏感信息。
3. 页面至少包含：登录页（仅学生账号密码，无注册入口）、强制改密页、首页、训练授权页、当前计划/日历页、打卡页（结果选择/时长/RPE/身体不适/原因编码/提交与后端决策反馈）、打卡记录页、我的（改密/退出/关于与隐私说明占位）。
4. 打卡表单字段和校验与后端一致；展示后端返回的决策文案与安全提示，不做医疗诊断、减重或补剂建议；处理重复提交幂等提示、409 版本冲突刷新、弱网重试提示；页面不直接暴露内部枚举英文给用户。
5. 适配 375px/390px 与安全区，包含 loading/空态/错误重试；微信小程序配置 `manifest.json` 与开发说明，AppID 用环境变量或占位符，不写任何密钥/AppSecret。**不实现普通用户注册/登录/公开内容、教师端、管理端。**

### 11.4 测试、验证与文档同步

1. 后端新增集成测试（独立 `health_check_test` 测试库，禁止指向开发库，清理临时账号，不动演示账号）：学生登录成功、教师/管理员/停用账号拒绝；Token 过期/刷新轮换/退出/改密/管理员重置/停用后失效；强制改密门禁与改密后恢复；越权（学生 A 打卡学生 B 课次 403、学生 Token 访问 admin/teacher 接口 403）；小程序打卡与 PC 端数据一致（字段校验、授权、计划暂停/冻结、课次取消、幂等、版本冲突、discomfort 决策）；PC 端 Session+CSRF 与 SEC-01c 不回归。
2. 后端运行：新增定向测试；`.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test`；`.\mvnw.cmd -B -DskipTests package`，记录真实类数/用例数/退出码。
3. 前端：`frontend/` 运行 typecheck、相关登录/路由/AccountCenter/AdminUsers 测试与 build；`mobile/` 配置 typecheck 与 H5/mp-weixin 构建并实际运行，缺依赖或真机限制需如实说明，不虚构通过。
4. 文档同步：更新本文档状态为“一期已实现（写明实际验证结果）”、`docs/api.md`（`/api/v1/app/**` 与 Token 说明）、`docs/database.md`（新迁移与 `app_refresh_tokens`）、`docs/需求实现文档.md`（APP-01 一期状态；普通用户仍未实现）；新增 `mobile/README.md`（环境变量、运行与构建方式，不写密钥）。
5. 严格禁止：普通用户注册/登录/公开内容/`app_users` 业务；微信/短信/邮箱验证码登录；教师/管理端小程序；可穿戴/拍照/社区/排行/支付/医疗诊断；修改旧迁移、开题材料/报告/PPT/隐私原版；无关依赖或页面；`git commit/push`。

### 11.5 Codex 完成后回复格式

中文回复：1）读取与对齐清单；2）新增/修改文件清单；3）后端与前端/mobile 实测命令、退出码、用例数；4）APP-01 一期完成项与未完成项（明确普通用户开放未做）；5）未执行 commit/push 的确认。

## 12. 变更记录

- 2026-12-29（22:17）：一期（校内学生小程序打卡 MVP）实现完成并收尾验收；新增 `backend` `com.healthcheck.app` / `mobile/` / `V26__app_refresh_tokens.sql`，`api.md` §18、`database.md`、`需求实现文档` 与 `mobile/README.md` 同步。实测：后端定向 `AppIntegrationTest` 10/10、`AppGrowthDisabledTest` 1/1；全量记录 32 类/246 项；`mobile` typecheck、H5、mp-weixin 构建退出码均 0，H5 真实后端（18080）全流程通过。未验证微信开发者工具/真机/HTTPS 合法域名及部分异常分支的真实浏览器链路；二期普通用户开放、`app_users`、教师/管理端小程序未实现；工作区未提交、未推送。
- 2026-12-29（晚，执行前）：项目核查补充——当时工作区尚无 `mobile/` 目录，可直接新建；**注意迁移版本**：若工作区已包含 `V24`（`GENERAL_USER`/`ACADEMIC_AFFAIRS`），一期 `app_refresh_tokens` 迁移请以 `backend/src/main/resources/db/migration/` 实际最高版本 +1 命名（不要写死 `V24`）。构建思路：1）后端独立无状态 Bearer Token 安全链（`/api/v1/app/**`）+ 复用现有 `Growth*Service` 不复制业务规则；2）独立 `mobile/`（uni-app + Vue 3 + TypeScript + Vite + Pinia）工程，统一 `request.ts` 处理 Token 刷新并发合并、`PASSWORD_CHANGE_REQUIRED` 强制改密跳转、`CONSENT_REQUIRED` 授权跳转与弱网幂等；3）先跑通「学生登录 → 计划/日历 → 打卡 → 记录」MVP，二期再按合规要求接微信/手机号与普通用户隔离体系。
- 2026-12-29：新增 §11 Codex 一期执行说明（仅校内学生小程序打卡 MVP，普通用户开放仍不做），更新文档状态为 v1.1；同步更新 `需求实现文档.md` APP-01 条目；仅文档，未改代码。
- 2026-12-28：创建 APP-01 需求文档，整理普通用户开放、uni-app 小程序接入、校内学生小程序训练打卡范围、接口/数据/页面/验收标准与分阶段实施顺序；仅文档，未改代码。