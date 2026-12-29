# APP-01 一期 · 校内学生小程序打卡 MVP（mobile/）

> 技术栈：Vue 3.4.21 + TypeScript 5.4.5 + Vite 5.2.8 + uni-app（vue3 dist-tag） + Pinia 2.1.7。  
> 范围：**只做一期**——校内学生登录、强制改密、训练授权、当前计划/日历、打卡、打卡记录、我的；不提供普通用户注册/登录/公开内容、微信/短信/邮箱验证码登录、教师端/管理端小程序。  
> 状态：代码、README、typecheck 已完成；H5 / 微信小程序构建结果与未验证项见 §10。

---

## 1. 一期功能边界

**已实现**

- 学生账号密码登录（无注册入口；`clientType` 在 H5 为 `H5`、微信小程序为 `WECHAT_MINI`；`deviceId` 本地随机生成并持久化）。
- 强制改密：`mustChangePassword=true` 时登录后只能进入改密页；改密成功清理本地会话并回登录页；该页也作为“我的-修改密码”入口，非强制时显示返回。
- 首页：学生姓名/账号、综合提升平台开关、训练授权状态、功能入口、加载/失败重试、下拉刷新；`growth disabled` 明确提示“综合提升平台未启用”。
- 训练授权：展示 PROFILE / TRAINING / NUTRITION / LOCATION 的说明与状态；支持授予、撤回（撤回二次确认）；TRAINING 未授权提示“完成训练打卡需要先开启“训练计划与打卡”授权”。
- 计划/日历：加载 `/plans/current` 与 `/plans/calendar`（默认本周起 20 天，可上一周/本周/下一周）；无计划、未授权、暂停、冻结、已取消、无课次等状态清晰展示；展示 `notices`；课次显示日期、时间、名称、时长、状态、已打卡结果；当前 ACTIVE 计划下的 SCHEDULED 课次可进入打卡页；支持下拉刷新与失败重试。
- 打卡页：`已完成/部分完成/已跳过/中途停止` 对应 `DONE/PARTIAL/SKIPPED/ABORTED`；时长 1～600、主观用力 0～10（整数）、身体不适开关、可选原因编码（仅提交 `reasonCode`，页面只显示中文）；展示后端 `decisionMessage`、`planPaused`/`pausedNow` 安全提示、`loadUnits`/`planLoadUnits`、`adjustmentHint`、较轻替代参考；幂等提示（后端 `decisionMessage` 含“幂等”）；版本冲突 409 提示并自动重载最新记录；其他 409 展示对应中文并可返回计划页；422 字段错误映射到字段；弱网“结果未知，请刷新确认”；固定安全提示；提交防重复点击。
- 打卡记录：最近 50 条，展示日期、课次名称、结果、时长、主观用力、不适标记、系统反馈 `decisionMessage`；空态、加载中、失败重试、下拉刷新。
- 我的：账号信息、训练授权/计划/记录快捷入口、修改密码、退出登录、关于与隐私说明占位（不含医疗诊断、减重目标或补剂建议；明确“不替代医疗诊断”）。
- 自行封装 `request.ts`：Bearer、401 并发单飞刷新与一次重放、强制改密/授权跳转、`GROWTH_DISABLED` 交给页面、422 `fieldErrors`、409 `code`、统一网络错误；不引入 Element Plus/uni-ui/uview。

**明确不做（一期范围外）**

- 普通用户注册/登录、公开内容、`app_users`、微信/短信/邮箱验证码登录、微信绑定、教师端/管理端小程序、App 端打包。
- 不新增/修改后端接口；不连接或迁移数据库；不修改 `frontend/`、`backend/`、`docs/`、`tests/`、开题材料/PPT/隐私文件。
- 不提供医疗诊断、处方、减重目标或补剂建议；不接入可穿戴、拍照、社区、排行、支付、广告。

---

## 2. 目录结构

```text
mobile/
├── index.html                  H5 入口（viewport-fit=cover 以支持安全区）
├── package.json
├── pnpm-lock.yaml              依赖锁定（pnpm 11 生成）
├── pnpm-workspace.yaml         pnpm 配置：hoisted 布局、本地 store、构建脚本白名单
├── tsconfig.json
├── vite.config.ts              uni-app Vite 插件；H5 dev 端口 5174
├── .env.example                VITE_API_BASE_URL 示例（不含密钥）
├── .gitignore
├── src/
│   ├── main.ts                 createSSRApp + Pinia
│   ├── App.vue                 全局样式（rpx、375/390、安全区、按钮/表单/提示条等）
│   ├── manifest.json           uni-app 配置（占位 AppID、H5 hash 路由、mp-weixin 占位 appid）
│   ├── pages.json              8 个页面路径与标题
│   ├── env.d.ts                Vite 环境变量与 *.vue 类型声明
│   ├── types/api.ts            接口类型（与后端 DTO 对齐）
│   ├── utils/
│   │   ├── request.ts          统一请求封装（核心，见 §5）
│   │   ├── token.ts            uni.setStorageSync 会话存储
│   │   ├── device.ts           deviceId 生成/持久化、clientType 判定
│   │   ├── format.ts           本地日历日期/时间格式化
│   │   └── labels.ts           中文文案映射（结果/状态/原因编码/授权用途）
│   ├── stores/session.ts       Pinia 会话状态
│   ├── api/auth.ts             登录、退出、/me、改密
│   ├── api/growth.ts           授权、计划、日历、打卡、记录
│   ├── composables/useLogout.ts 退出登录（撤销 refresh token + 清本地 + 回登录）
│   ├── components/             StatePanel（加载/空态/失败重试）、SessionCard、SafetyNote
│   └── pages/
│       ├── login/index.vue     登录
│       ├── password/index.vue  强制改密 / 修改密码
│       ├── home/index.vue      首页
│       ├── consent/index.vue   训练授权
│       ├── plan/index.vue      当前计划 / 训练日历
│       ├── checkin/index.vue   训练打卡
│       ├── logs/index.vue      打卡记录
│       └── profile/index.vue   我的 / 关于 / 隐私说明占位
└── dist/build/{h5,mp-weixin}   构建产物（不提交）
```

---

## 3. 环境与依赖

- Node.js ≥ 18（本机验证使用 Node **v24.21.0**）；pnpm（本机验证使用 **11.28.5**）。
- 关键依赖（见 `package.json`）：
  - `@dcloudio/uni-app`、`@dcloudio/uni-components`、`@dcloudio/uni-h5`、`@dcloudio/uni-mp-weixin`、`@dcloudio/uni-cli-shared`、`@dcloudio/vite-plugin-uni`：`3.0.0-alpha-5040220261229001`（`vue3` dist-tag）。
  - `vue@3.4.21`、`pinia@2.1.7`、`vue-i18n@9.1.9`。
  - 开发：`vite@5.2.8`（`@dcloudio/vite-plugin-uni` peerDependencies 要求精确 5.2.8）、`typescript@5.4.5`、`vue-tsc@2.0.29`、`@dcloudio/types@3.4.31`。
- 安装：`pnpm install`（在 `mobile/` 下执行；依赖商店固定在 `mobile/.pnpm-store`，不污染仓库根目录）。

### 3.1 关于 `pnpm-workspace.yaml`（重要，排障留档）

本机环境为 Windows + 受限沙箱，pnpm 默认 junction 虚拟商店下 Node 无法把嵌套依赖正确 realpath，`vue-tsc` 会把 `@vue/language-core` 的依赖解析到旧版 hoisted 包，出现 `entities` 的 `ERR_PACKAGE_PATH_NOT_EXPORTED: './lib/decode.js'`（`entities@4.5.0` 与 `7.0.1` 冲突）。处理方式：

1. `nodeLinker: hoisted`：改为 npm 风格扁平 `node_modules`，`@vue/compiler-core@3.4.21` 使用其嵌套 `entities@4.5.0`，`@vue/language-core` 链条里的 `compiler-core@3.5.48` 使用顶层 `entities@7.0.1`（`entities/decode`），两条链同时可用；**不要**加全局 `overrides.entities: 4.5.0` —— 实测加上后 `vue-tsc` 立即因 3.5.48 找不到 `entities/decode` 而失败。
2. `vue-tsc` 固定 `2.0.29`（2.2.12 会引入 `@vue/compiler-dom@3.5.48` 链，与本项目 Vue 3.4.21 的依赖布局更容易冲突）。
3. `allowBuilds` 将 `esbuild`、`vue-demi`、`core-js`、`core-js-pure` 设为 `false`：本机沙箱无法 spawn 安装脚本（EPERM）；`esbuild` 的平台二进制来自可选依赖 `@esbuild/win32-x64`，`vue-demi` 默认即 Vue 3 产物，二者不执行 postinstall 也可用。**在普通开发机/CI 上可按需改为 `true`**（如 `esbuild: true`、`vue-demi: true`），不影响业务代码。
4. `storeDir: .pnpm-store`：依赖商店放在 `mobile/` 内，避免在仓库根目录产生额外目录。

> 如果团队统一改用 pnpm 12 或其他包管理器，请先确认 `vue-tsc` 可正常运行再调整 `pnpm-workspace.yaml`；`package.json` 中的依赖版本保持不变。

---

## 4. 安装、运行与构建

以下命令均在 `mobile/` 目录执行（本机 PATH 无 node/pnpm 时，请先加入 Node 与 pnpm 路径）。

```powershell
# 安装依赖
pnpm install

# 类型检查（vue-tsc --noEmit）
pnpm run typecheck

# H5 开发（默认 http://127.0.0.1:5174，hash 路由）
pnpm run dev:h5

# 微信小程序开发（产物在 dist/dev/mp-weixin）
pnpm run dev:mp-weixin

# 生产构建
pnpm run build:h5          # 产物：dist/build/h5
pnpm run build:mp-weixin   # 产物：dist/build/mp-weixin
```

### 4.1 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://127.0.0.1:8080` | 后端 API 根地址（**不含** `/api/v1/app` 前缀）。`request.ts` 会自动拼接 `/api/v1/app`。 |

- 本地可复制 `.env.example` 为 `.env.local` 或 `.env` 后修改；`.env` / `.env.local` 已在 `.gitignore` 中，不入库。
- H5 本地开发默认直连 `http://127.0.0.1:8080`；后端 `/api/v1/app/**` 的 CORS 已允许 `http://localhost:*`、`http://127.0.0.1:*`（由后端 `APP_AUTH_ALLOWED_ORIGINS` 扩展生产域名）。
- 生产 H5 建议同域反向代理 `/api/v1/app` 到后端，或构建时设置 `VITE_API_BASE_URL=https://<同域或已配置 CORS 的域名>`。
- 微信小程序：`VITE_API_BASE_URL` 必须是微信后台配置的 HTTPS 合法域名（或开发者工具勾选“不校验合法域名”用于本地调试）。`src/manifest.json` 的 `mp-weixin.appid` 留空为占位，请在导入微信开发者工具时填写自己的测试/正式 AppID；**仓库不包含任何 AppSecret/密钥**。
- 环境变量在构建/启动时内联，修改后需重启 dev 或重新 build。

### 4.2 微信开发者工具

1. 执行 `pnpm run dev:mp-weixin` 或 `pnpm run build:mp-weixin`。
2. 用微信开发者工具导入 `dist/dev/mp-weixin`（开发）或 `dist/build/mp-weixin`（生产）。
3. 在 `project.config.json` 中按需补充 `appid`；本地联调可关闭“校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书”。
4. 上线前：配置 HTTPS 合法域名、隐私保护指引；服务端开启 `GROWTH_ENABLED=true` 并提供可访问的后端地址。

### 4.3 H5 路由

`src/manifest.json` 已配置 `h5.router.mode = "hash"`（如 `/#/pages/home/index`），静态部署刷新不会 404；无需额外的 history fallback 配置。

---

## 5. 请求封装与 Token 轮换（`src/utils/request.ts`）

### 5.1 基础约定

- 基础地址：`import.meta.env.VITE_API_BASE_URL`（默认 `http://127.0.0.1:8080`，去除末尾 `/`）+ `/api/v1/app` + 相对路径（如 `/auth/student/login`）。
- 请求头：`Content-Type: application/json`、`Accept: application/json`；受保护请求自动加 `Authorization: Bearer <accessToken>`。
- 成功响应直接是资源 JSON；`204` 统一返回 `undefined`（如 `/me/password`、`/auth/logout`；`/plans/current` 的 204 在 `api/growth.ts` 转为 `null`）。
- 错误统一解析后端 `{ code, message, fieldErrors }` 为 `ApiError`（`status/code/message/fieldErrors`，含 `fieldMessage(field)` 便捷方法）；非 JSON 响应按 HTTP 状态兜底中文文案。

### 5.2 401 并发单飞刷新

- 模块级 `refreshInFlight: Promise | null`：同一时刻只用一个 `refreshToken` 发一次 `POST /auth/refresh`（不携带 Bearer，不走 `request` 主流程，避免刷新循环）。
- 并发 401 共享同一个 Promise：
  - 刷新成功：本地 Token 轮换（`accessToken`、`refreshToken`、用户摘要），各请求各自**重放一次**（`allowRefresh=false`，不会无限重试）。
  - 若某请求返回 401 时发现本地 Token 已被其他请求刷新（`当前 token !== 请求发出时使用的 token`），直接用新 Token 重放，不重复发起 refresh（避免旧 refresh 已被轮换导致 401）。
  - 重放仍 401，或刷新失败（Refresh 失效/轮换冲突/账号停用/网络失败等）：清空本地会话并 `reLaunch` 登录页，抛 `SESSION_EXPIRED`。
- 登录 `/auth/student/login`、刷新 `/auth/refresh`、退出 `/auth/logout`：**不带 Bearer、不触发 401 刷新**（`auth:false, skipRefresh:true`；refresh 为裸请求）。
- 跳转防重入：登录/改密/授权跳转各有模块级 in-flight 标记与 800ms 冷却，避免并发错误导致多次跳转或页面栈堆叠。
- 不打印 Token/密码/请求头到控制台；Token 仅存 `uni.setStorageSync`，不放入 URL。

### 5.3 全局错误动作

| 场景 | 处理 |
| --- | --- |
| 401（受保护接口） | 单飞刷新 → 重放一次；刷新失败清会话 → `reLaunch` 登录页；登录页/刷新接口 401 原样抛出由页面展示 |
| 403 `PASSWORD_CHANGE_REQUIRED` | 标记本地 `mustChangePassword=true` → `reLaunch` `/pages/password/index?forced=1`；改密页自身不重入 |
| 403 `CONSENT_REQUIRED` | `navigateTo` `/pages/consent/index?from=required`（已在授权页则不重复跳转；栈满回退 `reLaunch`） |
| 403 `GROWTH_DISABLED` | **不跳转**，抛给页面展示“综合提升平台未启用” |
| 422 `VALIDATION_ERROR` | 保留 `fieldErrors`；页面按字段展示 |
| 409（`VERSION_CONFLICT`、`PLAN_PAUSED`、`PLAN_FROZEN`、`PLAN_NOT_ACTIVE`、`SESSION_CANCELLED` 等） | 抛带 `code` 的 `ApiError`，由打卡页按类型处理 |
| 网络失败/超时 | `ApiError(0, 'NETWORK_ERROR', '网络连接失败，请稍后重试')`；打卡提交额外提示“结果未知，请刷新确认” |
| 其他 4xx/5xx | 优先使用后端 `message`，否则按状态码给出中文兜底 |

> 计划页与授权页会先读取 `/student/growth/status` 做前置判断，因此未授权/未启用状态通常在页面内直接展示；`CONSENT_REQUIRED` 的全局跳转主要覆盖权限在页面停留期间发生变化或直接深链进入打卡/记录页的场景。

### 5.4 Token 与本地存储（`src/utils/token.ts`）

- 键：`fitinsight.accessToken`、`fitinsight.refreshToken`、`fitinsight.user`（用户摘要，仅展示用）、`fitinsight.deviceId`（随机设备标识，持久保留，退出不清除，用于设备维度撤销）。
- **不保存密码/临时密码**；改密成功、退出登录、刷新失败时清理 Token 与用户摘要。
- `user` 摘要只含 `id/login/displayName/role/principalType/mustChangePassword`，不含敏感凭据。
- 登录 deviceId 形如 `mob-<时间戳36进制>-<随机段>-<随机段>`（≤80 字符），不含硬件标识或个人信息。

### 5.5 单飞刷新与并发请求的适用范围

当前页面中，计划页会并行请求 `/plans/current` 与 `/plans/calendar`，是 401 并发单飞刷新的主要触发点；其余页面多为顺序请求。无论并发与否，`request.ts` 的行为一致：同一时刻只允许一次 refresh。

---

## 6. 页面与交互要点

| 页面 | 路由 | 关键行为 |
| --- | --- | --- |
| 登录 | `pages/login/index` | 仅学生账号+密码；空值/长度校验；`INVALID_CREDENTIALS`→“账号或密码错误”；`STUDENT_ONLY`/`ACCOUNT_DISABLED`/`TOO_MANY_ATTEMPTS`/`VALIDATION_ERROR` 中文映射；loading 防重复；成功：`mustChangePassword=true` → `reLaunch` 强制改密，否则 `reLaunch` 首页；已有会话进入时自动跳转；无注册入口 |
| 改密 | `pages/password/index` | 强制模式（`?forced=1` 或本地 `mustChangePassword`）：隐藏返回、`onBackPress` 拦截；原密码/新密码/确认新密码，8～72 位、两次一致、新旧不同；422 字段/`INVALID_CURRENT_PASSWORD`/`PASSWORD_UNCHANGED` 映射到字段；成功：清本地会话 + Toast“密码已修改，请使用新密码重新登录” + 成功态 + 1.2s 后 `reLaunch` 登录页；非强制模式显示“‹ 返回” |
| 首页 | `pages/home/index` | `/me` + `/status`；显示姓名/账号、平台开关、TRAINING 状态与提示、入口（训练授权、我的计划/日历、打卡记录、修改密码、我的、退出登录）；下拉刷新；`/me` 失败整页重试；`/status` 失败局部重试；`mustChangePassword` 再次兜底跳改密 |
| 训练授权 | `pages/consent/index` | `/status` + 启用时 `/consents`；4 个用途说明/状态/版本/时间；授予（`{version}` 取当前版本或 `v1`）、撤回（`showModal` 二次确认，TRAINING 说明计划将冻结）；未启用时按钮禁用并展示说明；TRAINING 未授权警示；成功后更新本地列表并 Toast；可去计划页/回首页 |
| 计划/日历 | `pages/plan/index` | `/status` 前置 + `/plans/current` + `/plans/calendar`；无计划空态（引导在 PC 端确认计划，小程序不自动生成）；未授权/未启用/暂停/冻结/其他非 ACTIVE 状态；`notices` 全部展示；当前计划课次 + 日历按日期分组；今天高亮与“今天有 N 节待打卡”提示；日历上一周/本周/下一周；仅当前 ACTIVE 计划的 SCHEDULED 课次显示打卡按钮；已打卡显示结果/时长/主观用力/不适/更新时间；取消课次明确提示；下拉刷新 |
| 打卡 | `pages/checkin/index` | 参数 `sessionId`（+可选 `date`）；当前计划查找，找不到时用日期/默认日历兜底；初始/重试/空态/未授权/未启用/不存在；课次摘要；固定安全提示；已有记录预填并携带 `expectedVersion`；结果四选一；DONE/PARTIAL 以及“中止且未报告不适”必填时长+主观用力；“跳过”不采集且不提交；中止+不适时可留空但填写需合法；不适开关；原因可选（不填写/时间冲突/疲劳/身体不适/其他；未知历史原因显示“其他原因”但保留原值）；客户端校验 + 422 字段映射；成功展示后端决策/负荷/暂停提示/替代参考/幂等；409 版本冲突自动重载并保留提示；其他 409 阻断卡片 + 弹窗 + 返回计划页；网络失败“结果未知，请刷新确认”+ 刷新按钮；提交防重复 |
| 打卡记录 | `pages/logs/index` | `/logs?limit=50`；加载/空态/失败重试/下拉刷新/顶部刷新；日期、开始时间、名称、分类、结果、时长、主观用力、不适、原因（如有）、`decisionMessage`、提交时间；空态引导去计划页；未授权/未启用状态 |
| 我的 | `pages/profile/index` | `/me`；账号信息、平台开关、密码状态；快捷入口；修改密码；退出登录（`useLogout`：确认 → `/auth/logout` 撤销 refresh token → 无论撤销是否成功都清本地并回登录页，撤销失败如实提示“服务端撤销未确认”）；关于与隐私说明占位；返回首页 |

**适配**：以 750rpx 设计宽度（375px/390px 视口下 1rpx≈0.5～0.52px），`.page { max-width: 750rpx; margin: 0 auto }`；H5 桌面端（>960px）按 375px 基准居中；底部 `env(safe-area-inset-bottom)` 安全区；`index.html` 在支持时 `viewport-fit=cover`；无横向滚动（使用 flex-wrap / `min-width: 0` / `word-break`）。样式全部为原生 CSS，无第三方 UI 库。

---

## 7. 打卡字段、校验与状态口径

### 7.1 结果与字段

| 中文选项 | 提交 `outcome` | 时长/RPE |
| --- | --- | --- |
| 已完成 | `DONE` | 必填：实际训练时长 1～600 整数（分钟）、主观用力 0～10 整数 |
| 部分完成 | `PARTIAL` | 必填 |
| 已跳过 | `SKIPPED` | 不采集、不显示、不提交 |
| 中途停止 | `ABORTED` | 未报告身体不适时必填；报告身体不适时可留空，填写则需在合法范围 |

> 说明：需求文档 FR-C-07 与现有后端 `GrowthLogService` 的校验为“DONE/PARTIAL 以及**非不适导致的中止**必须填写时长与 RPE；SKIPPED 不采集”。本页按此实现，因此“中途停止 + 身体不适”允许留空时长/RPE（与后端一致，避免前端比后端更严导致用户无法提交）；其余非 SKIPPED 情况均必填。若后端后续收紧为全部非 SKIPPED 必填，只需调整 `pages/checkin/index.vue` 中 `needsMetrics` 与校验分支即可。

- 时长/RPE 以字符串输入后转整数提交；不合法给字段级中文提示。
- `reasonCode` 可选，提交枚举值：`TIME_CONFLICT`（时间冲突）/`FATIGUE`（疲劳）/`DISCOMFORT`（身体不适）/`OTHER`（其他）；不填写则不提交该字段。
- 不适开关始终提交布尔 `discomfort`。
- 新增记录不传 `expectedVersion`；修改已有记录时传 `session.log.version`。
- 重复提交相同内容：后端返回含“幂等”的 `decisionMessage`，页面展示“已返回原打卡记录”+“该课次已有相同打卡记录，未重复累计”。
- 版本冲突：409 `VERSION_CONFLICT` → 提示“打卡记录已被更新，请刷新后重试” + 自动重新拉取最新记录/版本并回填表单；保留“刷新最新数据”按钮兜底。
- 计划拦截：409 `PLAN_PAUSED` →“计划已暂停，暂不能打卡；如需恢复请按页面提示提交恢复申请。”；`PLAN_FROZEN` → 后端冻结原因/“计划已冻结，暂不能打卡”；`PLAN_NOT_ACTIVE` →“当前计划不是进行中状态”；`SESSION_CANCELLED` →“该课次已取消，不能打卡”。均展示中文阻断卡片 + 弹窗，可返回计划页。
- 成功响应展示：`decisionMessage`、`pausedNow`（身体不适自动暂停：请先休息，恢复需本人申请并经教师确认，系统不会自动加量）或 `planPaused`（计划已暂停，暂不能继续打卡）、`loadUnits`（本次参考负荷，分钟×主观用力；未采集则“—”）、`planLoadUnits`（本周累计；`planLoadComplete=false` 时注明“部分课次未填，暂不完整”）、`adjustmentHint`、`lighterCandidates`（仅展示名称/时长/强度上限，说明小程序一期不支持一键调整，需按老师指引在 PC 端处理）。
- **安全边界**：页面固定展示“如训练中出现明显不适，请立即停止并联系老师或就医；本系统不替代医疗诊断”；不做医疗诊断、减重目标或补剂建议；`decisionMessage` 等均来自后端，不在前端另造规则。

### 7.2 页面不暴露内部英文枚举

- 结果、计划状态、课次状态、授权状态、原因编码、授权用途均有中文映射（`src/utils/labels.ts`）；未知历史原因编码显示“其他原因”；不显示 `decisionCode`、`recommendedAction`、`principalType`、`status` 等内部值。
- `templateCode`、`source`、`slot` 等字段不直接展示；课次展示用后端中文 `name/category/venue`、`startTime` 与由 `date` 推导的星期。

### 7.3 打卡记录页字段

- 结果优先用本地映射（已完成/部分完成/已跳过/中途停止），保证与打卡页口径一致；未知结果才回退后端 `outcomeLabel`（仅中文）。
- 时长/RPE 为 `null` 时显示“未采集”（如 SKIPPED、不适中止未填）。
- 不展示 `decisionCode/recommendedAction` 等内部枚举；`decisionMessage` 缺失显示“—”。

---

## 8. 安全与合规边界

- Token 仅存 `uni.setStorageSync`；不保存密码/临时密码；不把 Token 放 URL；不 `console.log` Token/密码/请求头。
- 不写真实 AppID/AppSecret/密钥；`manifest.json` 中 `appid` 为占位 `__UNI__FITINSIGHT`，`mp-weixin.appid` 留空；`.env.example` 仅示例 `VITE_API_BASE_URL`。
- 退出登录调用 `/auth/logout` 撤销 refresh token 并清本地；改密成功后后端撤销全部旧 Token，前端清本地并强制重新登录；401 刷新失败清会话回登录页。
- 授权按用途管理，撤回需确认；TRAINING 未授权不展示/不进入打卡流程；不绕过服务端校验。
- 不提供医疗诊断、减重目标、补剂建议；页面明确“本系统不替代医疗诊断”，训练反馈均来自后端既有规则。
- 不新增后端接口；不改现有 PC 端 Session+CSRF 链路；不接入真实后端/数据库时可用契约 Mock 自检（见 §10 说明）；未提交任何真实账号、密钥或学生数据。

---

## 9. 常见问题

| 现象 | 原因/处理 |
| --- | --- |
| `ERR_PACKAGE_PATH_NOT_EXPORTED: './lib/decode.js'`（entities） | 删除 `node_modules` 后按本仓库 `pnpm-workspace.yaml` 重新 `pnpm install`；不要加全局 `overrides.entities: 4.5.0`；确认 `nodeLinker: hoisted` 与 `vue-tsc@2.0.29` 生效 |
| 登录/业务请求跨域失败 | 检查 `VITE_API_BASE_URL` 是否与后端地址一致；H5 本地可直连 127.0.0.1:8080；生产配置 `APP_AUTH_ALLOWED_ORIGINS` 或同域反代 |
| 登录后立刻回登录页 | Token 失效/被撤销/改密/停用；查看后端日志与 `/me` 返回；`request.ts` 会清本地并跳登录 |
| 强制改密页无法返回 | 一期设计如此：临时密码登录必须先改密；改密成功自动回登录页 |
| 计划页提示未授权 | 到“训练授权”开启“训练计划与打卡”授权；撤回后计划会被冻结，重新授权后需在 PC 端按提示重新生成计划 |
| 打卡提示“结果未知，请刷新确认” | 弱网/超时导致未收到响应；先点“刷新最新数据”确认服务端是否已记录，避免重复提交 |
| 409 版本冲突 | 另一处已更新该课次记录；页面已自动重载最新版本，确认内容后重新提交 |
| 微信小程序请求失败 | 检查 `VITE_API_BASE_URL` 是否为 HTTPS 合法域名；开发工具关闭域名校验；确认后端已开启 `GROWTH_ENABLED` 并可从手机访问 |
| 构建时 esbuild `spawn EPERM` | 本机沙箱限制子进程管道；在具备完整权限的终端（或 CI）执行构建即可（本仓库的构建验证见 §10） |

---

## 10. 验证记录（实跑）

> 以下只记录实际执行结果；未执行的项明确写“未执行/未验证”。构建与类型检查日志保留在 `mobile/` 下被 `.gitignore` 忽略的 `.runtime-*.log` 中。

### 10.1 依赖安装

- 首次/早期尝试：因 pnpm 11 的 `allowBuilds` 未配置，安装退出码 1（`ERR_PNPM_IGNORED_BUILDS`，未执行 esbuild/vue-demi/core-js 安装脚本）；随后按 §3.1 配置 `allowBuilds: false`（显式不允许安装脚本），**最终 `pnpm install` 退出码 0**，依赖 512+ 包安装完成。
- 最终锁文件一致性验证：`pnpm install --frozen-lockfile` → **退出码 0**（`Already up to date`；日志 `mobile/.runtime-install-frozen.log`）。
- 依赖商店位于 `mobile/.pnpm-store/`；仓库根目录不再产生 `.pnpm-store/`。
- 早期还尝试过 `esbuild-wasm` 与临时 mock 脚本，已移除；当前 `package.json` 仅保留 uni-app/H5/mp-weixin + Vue/Pinia/vue-i18n + 构建/类型工具。

### 10.2 类型检查

- 命令：`pnpm run typecheck`（`vue-tsc --noEmit`，vue-tsc 2.0.29 + TypeScript 5.4.5）。
- 结果：**本会话最终代码复跑退出码 0**（日志 `mobile/.runtime-typecheck.log`）；`--listFiles` 确认 8 个页面、3 个组件、utils/stores/api 等 24 个源文件全部纳入检查。
- lead 侧完整权限环境复跑：`pnpm --dir mobile run typecheck`（日志 `.runtime/lead-mobile-typecheck.log`，22:13:27）→ **退出码 0**（`vue-tsc --noEmit` 无诊断输出，无 `[ELIFECYCLE]` 失败）。
- 排障记录：`vue-tsc@2.2.12` 在 pnpm 默认 junction 布局下触发 `entities` 冲突（见 §3.1）；切换 `nodeLinker: hoisted` + `vue-tsc@2.0.29` 后通过；验证过全局 `overrides.entities: 4.5.0` 会使 typecheck 失败，故未采用。

### 10.3 构建

- 本子会话（受限沙箱）直接执行 `pnpm run build:h5`：**退出码 1**，日志 `failed to load config from vite.config.ts / spawn EPERM`；这是沙箱禁止 Node 子进程管道导致 esbuild 无法启动，不是代码/依赖/配置错误。按 lead 建议对同一命令申请 `danger-full-access` 被环境直接拒绝（“user rejected escalating”），无法在本会话重试。
- **lead 在完整权限环境执行最终构建（最新源码，22:13～22:15）**：
  - H5（默认 `VITE_API_BASE_URL`）：`pnpm --dir mobile run build:h5` → **退出码 0**（22:14:00，日志 `.runtime/lead-mobile-build-h5.log`，`DONE Build complete.`）；产物 `mobile/dist/build/h5`。
  - 微信小程序：`pnpm --dir mobile run build:mp-weixin` → **退出码 0**（22:14:10，日志 `.runtime/lead-mobile-build-mp.log`，`DONE Build complete.`）；产物 `mobile/dist/build/mp-weixin`。
  - 真实后端 H5 验证构建：`VITE_API_BASE_URL=http://127.0.0.1:18080 pnpm --dir mobile run build:h5` → **退出码 0**（22:15:53，日志 `.runtime/lead-mobile-build-h5-realbackend.log`），用于 §10.5 真实后端端到端验证；验证完成后已用默认配置重新构建（退出码 0，`.runtime/lead-mobile-build-h5-default.log`）。
  - 产物结构已核对：H5 包含 `index.html` + `assets/*`（8 个页面 chunk 与样式），mp-weixin 包含 `app.js/app.json/app.wxss` 与 `pages/{login,home,password,consent,plan,checkin,logs,profile}/index.{js,json,wxml,wxss}`。
- 未做：微信开发者工具导入运行、真机预览（见 §10.6）。

### 10.4 接口契约 Mock 自检（非真实后端）

- 使用临时 Mock 服务（已按 lead 要求移除脚本）跑过 56 项契约自检：**56/56 通过**，覆盖登录错误码（422/401/403 停用与教师）、强制改密门禁（业务接口 403、`/me` 与改密放行）、改密字段/原密码错误/不一致/成功后旧 Token 失效、TRAINING 未授权 403、授权授予/撤回（撤回后计划冻结、重新授权后旧计划保持冻结）、计划/日历、打卡字段校验、DONE 提交、幂等重复提交、版本冲突 409、身体不适暂停（`pausedNow/planPaused` 与后续 `PLAN_PAUSED`）、`PLAN_FROZEN`、打卡记录排序与字段、Refresh 轮换与旧 Token 失效、退出幂等、`ACCESS_TOKEN_EXPIRED` 并发 401 + 单次 refresh 重放、请求路径不含 Token。
- 结果记录：`mobile/.runtime-mock-api-check.log`（被 `.gitignore` 忽略）；`refreshCalls=2`、`logoutCalls=2`、13 类接口。
- **边界**：这是 mock 契约自检，不能替代真实后端集成测试（由 lead 负责）与真实浏览器 E2E。

### 10.5 浏览器/真实后端端到端冒烟（lead 收尾实测，2026-12-29 22:16）

- 环境：本机 Edge headless（`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`），视口 390×844（deviceScaleFactor 2），另检查 1440×900 登录页；H5 以 `VITE_API_BASE_URL=http://127.0.0.1:18080` 构建指向本机真实后端（`health_check` 开发库、虚构演示账号 `student_a`），静态托管于 `http://127.0.0.1:5180`。脚本与结果见 `docs/evidence/app-01-mobile-20261229/`（`lead-mobile-e2e.cjs`、`results.json`、9 张截图）。
- 流程与结果（全部通过）：
  1. 登录页：标题/仅限校内学生提示/无横向溢出；使用 `student_a` 登录成功进入首页；
  2. 首页：`你好，学生甲`、综合提升平台“已启用”、训练计划与打卡授权“已开启”、四个入口（训练授权/我的计划 / 日历/打卡记录/我的）；
  3. 计划/日历：标题、执行中状态、“今天有 1 节待打卡课次”、`去打卡` 按钮与打卡记录入口；
  4. 打卡页：表单加载；选择“已完成”，填写 20 分钟 / RPE 5 提交 → “本次打卡已记录” + 系统反馈 + 参考负荷 + 安全提示；
  5. 打卡记录：新记录出现（已完成、20 分钟、系统反馈）；
  6. 我的：账号信息、修改密码入口、隐私说明；退出登录 → 确认弹窗（取消/退出登录）→ 回到登录页；
  7. 每步 390px 页面横向溢出为 0；1440×900 登录页横向溢出为 0。
- 真实接口调用（全部成功）：`POST /auth/student/login` 200、`GET /me` 200、`GET /student/growth/status` 200、`GET /plans/current` 200、`GET /plans/calendar` 200、`POST /sessions/1/log` 200、`GET /logs?limit=50` 200、`POST /auth/logout` 204；无失败请求、无 pageerror；控制台仅 1 条 favicon 404。
- 数据清理：本次验证产生的 1 条打卡记录、3 条 APP 审计（登录/提交/退出）与 4 条测试设备刷新令牌已删除；`growth_plans`/`plan_sessions` 未变更，演示库恢复测试前状态。
- 未覆盖：强制改密、未授权/暂停/冻结/409 冲突/弱网等分支（由后端集成测试与 mock 契约自检覆盖）；真机与微信开发者工具见 §10.6。

### 10.6 未验证项与联调清单

**已验证（lead 收尾，2026-12-29 22:16）**：真实后端 H5 端到端已走通登录 → 首页 → 计划/日历 → 打卡（DONE/20 分钟/RPE 5）→ 记录 → 我的 → 退出（见 §10.5）；真实后端接口字段与页面展示一致（`decisionMessage`、参考负荷、安全提示、退出确认弹窗）；`APP_AUTH_ALLOWED_ORIGINS` 允许本机任意端口 H5 联调（`SecurityConfig` 中 `http://127.0.0.1:*`）。后端侧真实接口/权限/强制改密/冲突分支由 `AppIntegrationTest`、`AppGrowthDisabledTest` 等集成测试与 §10.4 mock 契约自检覆盖（见 `docs/test-record.md`）。

**仍未验证**
1. 微信开发者工具导入运行、真机预览与 HTTPS 合法域名联调（本机无微信开发者工具/真机环境）。
2. 真实后端上的强制改密（`PASSWORD_CHANGE_REQUIRED`）、未授权/撤回（`CONSENT_REQUIRED`）、`GROWTH_DISABLED`、401 并发单飞刷新、409 版本冲突、422 字段错误、弱网/结果未知等分支的**浏览器实测**（当前仅由集成测试与 mock 契约自检覆盖；未在真实后端浏览器中逐一触发）。
3. 真实设备 375/390 视口与安全区、`showModal`/`showToast`/`switch` 在真机与微信开发者工具中的表现；本机仅 Edge 无头 390×844 仿真。
4. `APP_AUTH_ALLOWED_ORIGINS` 生产域名、HTTPS 合法域名、生产反向代理与 `VITE_API_BASE_URL` 的生产配置。
5. 性能/兼容性矩阵、无障碍读屏专项、真实模型/高德等扩展能力（不属于一期）、普通用户二期能力。

---

## 11. 交付与变更声明

- 本次仅新增/修改 `mobile/` 目录内文件；未修改 `frontend/`、`backend/`、`docs/`、`tests/`、开题材料/PPT/隐私文件。
- 未运行 `git reset/checkout/stash/clean/commit/push`；工作区其他并行未提交改动全部保留。
- 未新增后端接口；未修改数据库、迁移或旧迁移；mobile 子会话未运行后端 Maven/Java 或后端进程。**lead 收尾验证**（§10.5）使用已在运行的本机真实后端（`health_check` 开发库）与虚构账号 `student_a`，只产生 1 条打卡记录、3 条 APP 审计与 4 条测试设备刷新令牌，已全部清理，演示库恢复测试前状态；未运行完整后端全量（由并行/lead 其他记录负责）。
- 本次新增/修改文件清单：
  - 新增：`mobile/` 全部工程文件（配置、`src/**`、`.env.example`、`.gitignore`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`README.md`）。
  - 修改：无（`mobile/` 为全新目录）；`mobile/` 内无对仓库其他目录的改动（`docs/evidence/app-01-mobile-20261229/` 为 lead 收尾新增的 H5 真实后端冒烟证据）。
- 未执行 `git commit/push`。

---

## 12. 后续建议（非一期必需）

- 将 `mobile/` 接入 CI：执行 `pnpm install --frozen-lockfile`、`pnpm run typecheck`、`pnpm run build:h5`、`pnpm run build:mp-weixin`；在普通 CI 环境可把 `allowBuilds` 的 `esbuild`/`vue-demi` 调整为 `true`。
- 若希望减少 401 单飞刷新只出现在计划页，可让首页并行加载 `/me` 与 `/growth/status`（两者互不依赖）以增加并发覆盖；当前保持顺序以便首页按 `mustChangePassword` 优先跳转。
- 后续二期再评估普通用户开放、微信/手机号登录、公开内容与隐私合规；不建议在现有 `mobile/` 中混入普通用户逻辑。
