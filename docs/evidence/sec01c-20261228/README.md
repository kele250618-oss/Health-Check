# SEC-01c 管理员重置密码 + 强制首次改密：最终验证证据（2026-12-28 21:22～21:36）

> 基线：`HEAD = a2b806d` + 未提交工作区（V23、重置接口/强制改密门禁、前端重置弹窗/强制改密/公开页新口径）。  
> 性质：收尾轮真实实跑记录；**未提交、未推送**。未运行完整浏览器 E2E、真实模型/高德、性能基准。

## 1. 环境

- 后端：Spring Boot 3.3.5 / Java 17（`D:\文件\Java\jdk-17.0.17`）/ Maven Wrapper。
- 测试库：独立 `health_check_test`（`127.0.0.1:3307`，`.env` 的 `TEST_DB_URL`；测试过程含 Flyway clean+migrate 至 V23）；未触碰开发库 `health_check` 数据。
- 前端：Vue 3 + Vite + TypeScript + Vitest 3.2.7；Node 使用本机可用 Node（`npm.cmd` 运行项目脚本）。
- 设备时间：2026-12-28 21:22～21:36（Asia/Shanghai）。

## 2. 命令与结果（实跑）

| 项目 | 命令 | 结果 | 日志 |
| --- | --- | --- | --- |
| 后端定向（新增两类） | `cd backend; .\mvnw.cmd -B "-Dtest=PasswordResetIntegrationTest,UserPasswordResetIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | `Tests run: 11, Failures: 0, Errors: 0, Skipped: 0`；`BUILD SUCCESS`（21:28，13.573 s） | [backend-targeted.log](logs/backend-targeted.log) |
| 后端全量 | `cd backend; .\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | `Tests run: 215, Failures: 0, Errors: 0, Skipped: 0`；**24 个测试类**；`BUILD SUCCESS`（21:30:47，55.684 s）；日志含 `Database: jdbc:mysql://127.0.0.1:3307/health_check_test`、`Successfully applied 23 migrations ... now at version v23` | [backend-full.log](logs/backend-full.log) |
| 后端打包 | `cd backend; .\mvnw.cmd -B -DskipTests package` | `BUILD SUCCESS`（21:30:59，2.372 s） | [backend-package.log](logs/backend-package.log) |
| 前端定向 | `vitest run src/views/__tests__/AdminUsers.test.ts src/views/__tests__/LoginView.test.ts src/__tests__/router.test.ts src/views/__tests__/AccountCenter.test.ts src/views/__tests__/PublicAuthPages.test.ts src/layouts/__tests__/AppLayoutNotifications.test.ts src/utils/__tests__/format.test.ts` | **7 文件 / 66 项通过**，0 失败（21:36，5.21 s；含强制首次改密成功流） | [frontend-targeted.log](logs/frontend-targeted.log) |
| 前端全量 | `npm test -- --run` | **48 文件 / 316 项通过**，0 失败（21:36，14.56 s） | [frontend-full.log](logs/frontend-full.log) |
| 前端类型检查 | `npm run typecheck` | 退出码 0（`vue-tsc --noEmit` 无输出；21:36 复跑） | [frontend-typecheck.log](logs/frontend-typecheck.log) |
| 前端构建 | `npm run build` | 退出码 0；Vite 9.60 s，2443 modules | [frontend-build.log](logs/frontend-build.log) |

> 说明：前端在 21:36 补充“强制首次改密成功流”用例后复跑定向（66 项）与全量（316 项）并重新落盘；typecheck 同步复跑。全量前端 `48 文件/306 项` 为 20:44 TEST-01 时点口径，不是本轮结果。

## 3. 覆盖范围

- 后端：管理员重置成功（一次性 16 位临时密码、仅存 BCrypt、`must_change_password=1`、`credential_version+1`、`USER_PASSWORD_RESET` 审计无明文/哈希、不发通知、GET 405）；非 ADMIN 403、未登录 401、缺 CSRF 403、禁止重置自己 422 `CANNOT_RESET_SELF`、停用 422 `USER_DISABLED`、不存在 404、非法 id 422、并发 409；旧密码/旧会话失效 401 `SESSION_REVOKED`；临时密码登录与 `GET /me` 返回 `mustChangePassword=true`；强制改密白名单（`GET /me`、`GET /auth/csrf`、`PUT /me/password`、`DELETE /sessions/current`）与其余业务读写 403 `PASSWORD_CHANGE_REQUIRED`（不清会话、资料修改不落库）；改密校验失败保持强制态；改密成功 204、标记清零、版本递增、旧会话失效、新密码登录恢复正常访问；重复重置使旧临时密码/旧临时会话失效；`AccountIntegrationTest` 8 项回归。
- 前端：`AdminUsers` 重置入口（仅启用且非本人、本人行原因提示）、取消不发请求、确认调用、成功弹窗显示、复制、关闭/卸载清空、403/404/409/422/网络错误、不写浏览器存储；`LoginView` 强制改密登录跳 `/account` 与普通登录/切换账号/redirect 回归；`router` 强制改密时除 `/account` 外全部重定向；`AccountCenter` 强制态默认锁定账号安全、提示与无业务请求、改密后退出重登、FAQ/安全提示新文案；`PublicAuthPages` 新文案、无表单/接口/存储与链接断言；`AppLayout` 强制改密期间不拉未读/不建 SSE/隐藏铃铛；`format` 审计标签。

## 4. 未运行 / 边界

- **未运行完整浏览器 E2E，未产出 SEC-01c 专用截图**；本目录仅为自动化测试与构建日志，不构成浏览器端到端验收。
- 未运行真实外部模型/高德、性能基准、物理打印/读屏/跨浏览器。
- 工作区未提交、未推送；不属于 `a2b806d` 基线。仍禁止 `git reset/checkout/stash/clean/commit/push`。
- 本功能未实现：公开注册、短信/邮箱自助找回与验证码、密码过期、MFA、登录限流/锁定、管理员重置的站内通知、演示账号/HTTPS/Secure Cookie。
- 复现后端全量前请确认无并行 Maven/测试；测试库使用独立 `health_check_test`，不要指向开发库 `health_check`。

## 5. 日志校验（SHA-256）

| 文件 | 字节 | SHA-256 |
| --- | --- | --- |
| `logs/backend-targeted.log` | 9906 | `7ED2CB9B5E55A860E83CA3E15E282A1B6F18543DD8D12B6B12109998D37D9E0E` |
| `logs/backend-full.log` | 246752 | `C0136B3131F4FD7DFC5165BEE836F68E7C743A045F0C97A13DABA27EF7D2601A` |
| `logs/backend-package.log` | 3836 | `2FCCF2837E864F57BBD5733CE321AB5C6E0D86380B07D52152002A2004085C0A` |
| `logs/frontend-targeted.log` | 1736 | `DBC79BA5A2F3B09B2A60123745E643B777F4E0F0BB856C77647A88281502D8E8` |
| `logs/frontend-full.log` | 18216 | `FEAD2AFA97D8D1CC7EEF39F1802B46C0535F3578B78EC170D7EDC242FD883E97` |
| `logs/frontend-typecheck.log` | 132 | `1AEFA1DCD7FC146B49D19FB2AC735BFBDBC7D9C714B798541304BB3214EBA3E4` |
| `logs/frontend-build.log` | 21852 | `F2BF22CDE4EABD23A05875337F9F1EABF1B05967262E4F3566198E9A5BAB5D5D` |

关联：`docs/progress.md` §125、`docs/test-record.md` §82、`docs/api.md` §1.1/§2、`docs/SEC-01c_忘记密码与管理员重置密码闭环_需求分析与实现文档.md`。
