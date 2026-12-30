# 小析助手管理员启停与模型接入（P0）· 实机验收证据

> 执行：lead 收尾验证，2026-12-30 12:19～12:20（Asia/Shanghai）  
> 对象：`GET/PUT /api/v1/ext/admin/assistant/config`、`GET /api/v1/ext/assistant/status`、管理端「模型接入与切换控制台 → 小析助手」页签、学生端入口联动。  
> 环境：本机真实运行中的后端 `http://127.0.0.1:18080`（JAR 构建于 12:02，Flyway V27，开发库 `health_check`）+ 前端 `http://127.0.0.1:5173`（Vite）；Edge headless；账号为开发库虚构演示账号 `admin` / `student_a`（密码 `Demo@1234`）。  
> 脚本：[lead-admin-assistant-live.mjs](lead-admin-assistant-live.mjs)（接口层）、[lead-admin-browser-check.cjs](lead-admin-browser-check.cjs)（真实浏览器）。

## 1. 接口层（真实 18080 / 开发库）

| 请求 | 结果 |
| --- | --- |
| `POST /api/v1/sessions`（admin） | 200，角色 ADMIN |
| `GET /api/v1/ext/admin/assistant/config`（admin） | 200；`enabled=true`、`aiEnabled=true`、`modelMode=GLOBAL`、`providerId=null`、`effectiveModelLabel="智谱 GLM · glm-5.3-flash"`、`effectiveSource=GLOBAL_DEFAULT`、`providers=2`；响应与渠道对象均无 `key/secret/baseurl/token` 字段 |
| `GET /api/v1/ext/assistant/status`（student_a） | 200；`enabled=true`、`aiEnabled=true`、`modelMode=GLOBAL`、`modelLabel="智谱 GLM · glm-5.3-flash"`；无敏感字段 |
| `GET /api/v1/ext/admin/assistant/config`（student_a） | **403 `FORBIDDEN`**（非管理员不可读） |
| `PUT /api/v1/ext/admin/assistant/config` `{enabled:false, modelMode:"GLOBAL", providerId:null}` | **200**，`enabled=false`（登录后重新取 CSRF 令牌） |
| 停用后 `GET /api/v1/ext/assistant/status`（student_a） | 200；`enabled=false`、`reason="小析助手已被管理员停用"` |
| 停用后 `POST /api/v1/ext/assistant/chat`（student_a） | **403 `ASSISTANT_DISABLED`**，`message="小析助手已被管理员停用"`（未触达模型） |
| `PUT` 恢复 `{enabled:true, modelMode:"GLOBAL", providerId:null}` | **200**，`enabled=true` |
| 恢复后 `GET /api/v1/ext/assistant/status`（student_a） | 200；`enabled=true` |

说明：登录后会话 CSRF 令牌会轮换，首次直接沿用登录前令牌的 PUT 返回 403 `CSRF_INVALID`；重新 `GET /api/v1/auth/csrf` 后成功（与前端 `http.ts` 的 CSRF 重试逻辑一致）。

## 2. 真实浏览器（5173 + 18080，Edge headless 1440×900，管理端另查 390×844）

`node .runtime/lead-admin-browser-check.cjs` → **19/19 checks PASS**（结果见 [results.json](results.json)）：

| 检查 | 结果 |
| --- | --- |
| admin 登录 → `/admin/ext/model-console` → 点击「小析助手」页签 | URL 变为 `/admin/ext/model-console?tab=assistant`；GET `assistant/config` 200；页面出现「启用小析 AI 助手」「当前生效模型」「跟随全局默认模型」「指定模型渠道」「保存设置」「已启用」与模型名称；1440 与 390 均无横向溢出 |
| student_a 登录（启用态） | `GET /ext/assistant/status` 200 `enabled=true`；`.xiaoxi-fab` 可见；`03-student-assistant-enabled-1440.png` |
| 管理端真实会话 PUT `enabled=false` → 学生刷新 | 学生 `status` 200 `enabled=false` `reason="小析助手已被管理员停用"`；`.xiaoxi-fab` 数量 **0**；`04-student-assistant-disabled-1440.png` |
| 管理端 PUT `enabled=true` → 学生刷新 | `status` 200 `enabled=true`；`.xiaoxi-fab` 恢复可见；`05-student-assistant-restored-1440.png` |
| 页面错误 | 无 pageerror、无 console error；仅登录页未登录时前端 `/api/v1/me` 会话探测 401（预期） |

截图：
- [01-admin-assistant-settings-1440.png](01-admin-assistant-settings-1440.png) · [02-admin-assistant-settings-390.png](02-admin-assistant-settings-390.png)
- [03-student-assistant-enabled-1440.png](03-student-assistant-enabled-1440.png) · [04-student-assistant-disabled-1440.png](04-student-assistant-disabled-1440.png) · [05-student-assistant-restored-1440.png](05-student-assistant-restored-1440.png)

## 3. 本轮并行验证（同日 lead 实跑）

| 范围 | 命令 | 结果 |
| --- | --- | --- |
| 后端全量 | `backend\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | **255 项全部通过**（0 失败/0 错误/0 跳过，BUILD SUCCESS，01:53 min；日志 `.runtime/lead-backend-full-20261230.log`）；含 `ExtAssistantAdminIntegrationTest` **5/5**、`ExtAssistantIntegrationTest` **9/9** |
| 前端类型检查 | `npm run typecheck` | 退出码 0 |
| 前端全量 | `npm test -- --run` | **66 文件 / 530 项全部通过**（日志 `.runtime/lead-fe-fulltest-20261230.log`） |
| 前端构建 | `npm run build` | 退出码 0（`built in 18.61s`） |
| 桌面端 | `npm run typecheck`、`npm run build` | 退出码均 0（Vite `built in 1.79s`） |
| 互动/提醒 E2E | `node tests/e2e/xiaoxi_companion_verify.mjs` | 退出码 0；Web 3 场景 + 桌面预览 4 场景全部 PASS |

## 4. 开发库遗留（测试副作用，如实记录）

- `ext_feature_flag`：测试前无 `V2_ASSISTANT_ENABLED` 行（默认启用）；本轮验证首次写入并保留 `id=1, enabled=1, lock_version=5, updated_by=1`（与默认启用等价）。
- `audit_logs`：本轮启停产生 6 条 `ASSISTANT_CONFIG_UPDATE`（2800/2801、2804/2805、2808/2809，均记录 `enabled=false/true; modelMode=GLOBAL; provider=GLOBAL; providerId=-; aiEnabled=true`，无密钥/BaseURL）；另有 12:19～12:20 的 admin/student LOGIN 审计若干；全部保留作为真实操作证据。
- `ext_llm_switch_log`：仍只有原 1 条 GLOBAL 默认模型记录；本轮 `modelMode=GLOBAL` 未写入/遗留 `ASSISTANT_CHAT`、`ASSISTANT_MOOD_HINT` BIZ 路由。
- 未切换模型渠道、未改全局默认、未调用真实模型（停用态 chat 在进入模型前即被 403 拦截）。

## 5. 边界与未覆盖

- 未验证「指定模型渠道（SPECIFIC）」的实机保存/生效（由 `ExtAssistantAdminIntegrationTest` 的 5 项集成测试覆盖：渠道健康校验、422 不半更新、清除路由日志与重启回放等）；本轮实机只走 `GLOBAL` 停用/恢复。
- 未验证 10 秒缓存窗口的精确时序（测试与真实浏览器均未掐表）；未做真实模型/高德调用验证；未做其他浏览器/真机/读屏/200% 缩放人工项；未提交/推送。
