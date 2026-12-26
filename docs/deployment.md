# 配置、启动与部署说明

> **冻结时点与 post-freeze 说明（H-03，2026-12-27）**：本文件数字/证据以 2026-12-27 02:18 commit `a0f2cc9` 为冻结时点；其后并行会话有未提交改动（`AdminItems.vue`、`AdminRules.vue`、`AppLayout.vue`、`NotificationPanel.vue`、`format.ts` 等；性能 02:21 重跑 469.009 ms 的 `analytics-perf-5000.{json,md}`；另有品牌名 FitInsight/图 2-1 等并行改动），待 H-04c 复核，不代表最终冻结基线。
> **H-04c 待收口（post-freeze）**：当前工作区前端 **32 文件 138 项**、品牌 FitInsight、H-02 期间 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、性能 02:21 重跑 469.009 ms（含并行负载；`analytics-perf-5000.md` 已同步 469.0）；以上均未提交，待 H-04c 最终冻结，不得写成最终基线（正式冻结 commit 仍 `a0f2cc9`）。

## 1. 环境变量加载

### 1.1 变量清单（`/.env.example`）

| 变量 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `DB_URL` | 是 | — | MySQL 8 JDBC URL；数据库需已创建，建议 `utf8mb4` |
| `DB_USER` / `DB_PASSWORD` | 是 | — | 应用数据库账号；密码只从后端环境读取，禁止写入代码/仓库 |
| `MODEL_EXTERNAL_ENABLED` | 否 | `false` | 外部大模型调用开关；默认关闭，使用固定模板 / 本地食物成分表 |
| `MODEL_PROVIDER` | 否 | — | 主模型供应商标识（如 `deepseek`），仅用于界面选项与日志展示，不参与鉴权；缺省时选项显示为“主模型” |
| `MODEL_BASE_URL` | 开启外部调用时必填 | — | OpenAI 兼容接口基址（代码请求 `${MODEL_BASE_URL}/chat/completions`） |
| `MODEL_NAME` | 开启外部调用时必填 | `template-v1` | 模型名，写入 `reports.model_name` |
| `MODEL_API_KEY` | 开启外部调用时必填 | — | 仅由后端读取，禁止下发到前端或写入日志；未设置时 `application.yml` 回退读取系统环境变量 `DEEPSEEK_API_KEY`（`${MODEL_API_KEY:${DEEPSEEK_API_KEY:}}`），此时无需把密钥写入 `.env` |
| `MODEL_TIMEOUT_SECONDS` | 否 | `8` | 模型连接/读取超时（秒）；超时自动回退模板 |
| `MODEL_FALLBACK_1_ENABLED` | 否 | `true` | 第 1 个备用模型开关；主模型调用失败（余额不足 HTTP 402 / 超时 / 网络异常 / 空响应）时按顺序尝试 |
| `MODEL_FALLBACK_1_PROVIDER` | 否 | `zhipu` | 备用模型供应商标识，仅用于展示与错误信息（如 `模型 glm-5.3-flash（zhipu）`） |
| `MODEL_FALLBACK_1_BASE_URL` | 备用启用且无密钥时不生效 | `https://open.bigmodel.cn/api/paas/v4` | 备用模型 OpenAI 兼容接口基址 |
| `MODEL_FALLBACK_1_NAME` | 同上 | `glm-5.3-flash` | 备用模型名，路由成功时写入 `model_name` 与界面来源标签 |
| `MODEL_FALLBACK_1_API_KEY` | 同上 | — | 仅由后端读取；未设置时 `application.yml` 回退读取系统环境变量 `ZAI_API_KEY`（`${MODEL_FALLBACK_1_API_KEY:${ZAI_API_KEY:}}`）；密钥为空时跳过该备用模型 |
| `MODEL_FALLBACK_1_TIMEOUT_SECONDS` | 否 | `30` | 备用模型连接/读取超时（秒） |
| `SERVER_PORT` | 否 | `8080` | 后端端口 |
| `APP_DEMO_ENABLED` | 否 | `true` | 开发演示账号接口与登录页演示卡片；**生产必须 `false`** |
| `APP_COOKIE_SECURE` | 否 | `false` | HTTPS 生产环境设为 `true` |
| `GROWTH_ENABLED` | 否 | `false` | 综合提升平台（growth 模块）功能开关；`false` 时 `/api/v1/growth/**`（除 `status`）全部 403 `GROWTH_DISABLED`，原体测功能不受影响；演示/答辩设 `true` |
| `TEST_DB_URL` / `TEST_DB_USER` / `TEST_DB_PASSWORD` | 运行自动化测试时 | — | **独立测试库**；测试会对其 Flyway clean + migrate，绝不能指向开发/生产库 |

### 1.2 加载方式

- 后端 `application.yml` 配置：
  `spring.config.import: optional:file:./.env[.properties],optional:file:../.env[.properties]`
  因此从项目根目录或 `backend/` 启动均可读取根目录 `.env`。
- 优先级：操作系统环境变量 > `.env` 文件；`application.yml` 中 `${DB_PASSWORD}` 等不提供密码默认值。
- 前端不需要也不允许持有数据库凭据或模型密钥；仅 `frontend/.env.local` 中的 `VITE_PROXY_TARGET` 控制开发代理地址。
- `.gitignore` 已忽略 `.env`、`backend/.env`、`frontend/.env.local`；仅提交 `.env.example`。

## 2. 本地开发启动

### 2.1 标准方式（MySQL 3306 / 后端 8080 / 前端 5173）

```bash
# 0. 准备数据库（示例；请替换为强密码）
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS health_check CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci; CREATE DATABASE IF NOT EXISTS health_check_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"

# 1. 环境变量
cp .env.example .env    # 修改 DB_URL / DB_USER / DB_PASSWORD / TEST_DB_*（测试库独立）

# 2. 启动后端（Flyway 自动迁移 V1～V14）
cd backend
./mvnw -DskipTests package
java -jar target/health-check-backend-1.0.0.jar
# Windows: powershell -ExecutionPolicy Bypass -File ..\scripts\run-backend.ps1

# 3. 启动前端
cd ../frontend
npm ci
npm run dev             # http://127.0.0.1:5173 ，/api 代理到 http://127.0.0.1:8080
```

### 2.2 本工作区的隔离 MySQL 实例与端口说明（本次实测环境）

本机 3306 端口的 MySQL 服务口令未知且 8080 端口被其他服务占用，为在不触碰已有服务的前提下完成真实 MySQL 联调，采用项目隔离实例：

```powershell
# 初始化并启动独立 MySQL 8 实例（端口 3307；数据目录 .runtime\mysql\data，已被 .gitignore 忽略）
powershell -ExecutionPolicy Bypass -File scripts\dev-mysql.ps1

# 本地 .env 覆盖（不提交）：
#   DB_URL=jdbc:mysql://127.0.0.1:3307/health_check?...
#   DB_USER=health_app
#   DB_PASSWORD=HealthCheck@2026!          # 仅本地隔离演示实例口令
#   SERVER_PORT=18080
#   TEST_DB_URL=jdbc:mysql://127.0.0.1:3307/health_check_test?...
# 前端本地 frontend/.env.local 覆盖（不提交）：
#   VITE_PROXY_TARGET=http://127.0.0.1:18080
```

该隔离实例初始化完成后，空库 `health_check` 由后端启动时 Flyway 自动迁移。按 `.env.example` 默认 8080 部署时无需上述覆盖。

### 2.3 初始化演示业务数据（仅全新开发库）

```bash
pip install requests
python scripts/seed_demo_flow.py --base http://127.0.0.1:18080   # 默认 http://127.0.0.1:8080
```

脚本通过真实 API 依次完成：管理员创建 `student_d` 并加入班级 → 创建历史对照批次并发布学生甲 80.0 分 → 演示批次导入并发布学生甲 86.0 分、学生乙 84.0 分（含报告任务、复核、发布）→ 学生丙提交免测申请（待审核）。脚本检测到历史对照批次已存在时终止，避免重复数据。

### 2.4 重置本地开发库（仅开发环境，破坏性操作）

> 此操作会删除开发库全部数据，**禁止对生产库或含真实数据的库执行**。测试库由自动化测试自行清理，不需要手工操作。

```bash
# 停止后端后执行（本机隔离实例示例，端口 3307）
"/d/MySQL/MySQL Server 8.0/bin/mysql.exe" -uroot -h127.0.0.1 -P3307 \
  -e "DROP DATABASE IF EXISTS health_check; CREATE DATABASE health_check CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
# 重新启动后端即自动迁移 V1～V14（含增长/扩展表、GB_2014 规则集、食物营养库与通知表种子）；如需演示数据再运行 scripts/seed_demo_flow.py
```

### 2.5 综合提升平台（growth 模块）启用、回退与验证

```bash
# 启用（演示/答辩）：.env 中设置 GROWTH_ENABLED=true 后重启后端；默认 false 时原体测流程不变
# 回退：将 GROWTH_ENABLED 改回 false 并重启后端，新增菜单页面显示“未启用”说明，原接口不受影响

# 综合提升浏览器端到端（需 GROWTH_ENABLED=true、dev 后端 18080 与 dev server 5173 运行中；开发库已应用 V1～V14）
# 2026-12-26 21:55 复跑：13 步 19/19 通过；脚本可重复执行（兼容已完成/已授权，并在验证食堂组合前经管理员界面重新确认当日供应）
cd tests/e2e && node growth_flow.mjs
#   - 日志 docs/evidence/growth-flow-latest.log；截图输出 docs/evidence/growth-*.png
#   - 首次空库演练仍可先按 2.4 重置开发库后重跑 seed_demo_flow.py；不要在真实/生产库运行
```

#### FR-06 `analytics_flow.mjs`（隔离测试库，2026-12-26 21:52 已通过 10/10）

```powershell
# 1) 先运行 AnalyticsIntegrationTest 13/13，让 health_check_test 重建并留下合成夹具
#    （全量测试会覆盖测试库，每次复跑 analytics_flow 前都要重新执行）
# 2) 以测试库启动隔离后端 18090（EXT_BOOTSTRAP_FROM_ENV=false、MODEL_EXTERNAL_ENABLED=false）
# 3) 前端构建产物必须在 5173 以 preview 方式代理到 18090；CORS 白名单只允许 5173，换 5174 登录会 403
# 4) 跑脚本后停止 18090 与 preview，恢复 dev 后端 18080 与 dev server 5173
cd tests/e2e && node analytics_flow.mjs
```

- 证据：`docs/evidence/analytics/`（`analytics-flow-latest.log`、9 份截图/CSV/PNG、`README.md`）；说明见 `docs/test-record.md` §42。
- 完整 `browser_flow.mjs` 25/25 已于 2026-12-27 02:04 通过（冻结前前端代码此后未再变；传统主链路，未新增 V14 通知/导入/导出/GB_2014 新入口断言；H-04b 未重跑）。

- 迁移版本（V1～V14，共 39 张业务表）：`V3__growth_schema.sql`（13 表）、`V4__growth_seed.sql`（维度映射/模板/菜品/供应虚构种子）、`V5__growth_review_source_fallback.sql`（CHECK 约束）；`V6__ext_v2_schema.sql`（8 张 ext 表）、`V7`（占位图种子）、`V8`（灰度开关与筛查 2 表）、`V9`（国标项目元数据）、`V10`（6 类同意 purpose）、`V11`（GB_2014 规则集 1004 条与性别/年级字段）、`V12`（菜品每份营养）、`V13`（通用食物营养库）、`V14__notifications.sql`（站内通知表 `notifications`）。均不修改已应用的历史迁移，已有库升级时由 Flyway 自动应用。
- 配置项（`application.yml` 的 `app.growth`）：`enabled`、`plan-preview-ttl-minutes=30`、`offer-verify-valid-hours=24`、`small-group-min-students=5`、`resume-requires-confirm=true`、`strategy-version`、`review-prompt-version`、`dimension-version`、`timezone=Asia/Shanghai`。
- 自动化测试：`application-test.yml` 默认 `app.growth.enabled=false`（验证关闭回退）；`GrowthIntegrationTest` 以测试专用属性单独开启，始终作用于 `TEST_DB_URL` 测试库。
- 生产建议：未完成 `docs/growth-delivery.md` 第 10 节人工确认前保持 `GROWTH_ENABLED=false`；周报模型默认关闭（`MODEL_EXTERNAL_ENABLED=false`），开启前需完成隐私评估。

## 3. 测试与构建命令

```bash
# 后端：单元测试 + 集成测试（真实 MySQL 独立测试库）+ 打包
cd backend && ./mvnw verify

# 前端：按锁文件安装 → 类型检查 → 单元/组件测试 → 生产构建
cd frontend
npm ci
npm run typecheck
npm test
npm run build

# 浏览器端到端（需前后端已启动，且演示库处于 seed 后未重复操作状态）
cd tests/e2e
npm install            # 仅 playwright-core；使用本机 Edge/Chrome，不下载浏览器内核
npm test               # 25 步基础体测流程（2026-12-27 02:04 已通过；传统主链路，未新增 V14/GB 新入口断言）；可用 HC_FRONTEND / EDGE_PATH 环境变量覆盖
node growth_flow.mjs   # 13 步 19/19 综合提升流程（需 GROWTH_ENABLED=true；21:55 开发库）
node analytics_flow.mjs # FR-06，10/10（需隔离测试库夹具 + 18090 后端 + 5173 preview；见 2.5）
```

测试数据库隔离：`backend/src/test/resources/application-test.yml` 读取 `TEST_DB_URL/TEST_DB_USER/TEST_DB_PASSWORD`；`ApiIntegrationTest` 在 `@BeforeAll` 执行 `flyway.clean(); flyway.migrate();`，仅作用于测试 profile 的数据源。生产 `application.yml` 中 `spring.flyway.clean-disabled=true`。

## 4. 生产部署（同域分离部署示例）

### 4.1 构建产物

```bash
cd backend && ./mvnw clean verify            # 产物 target/health-check-backend-1.0.0.jar
cd ../frontend && npm ci && npm run build    # 产物 dist/
```

### 4.2 目录与权限示例

```text
/opt/health-check/
├── backend/health-check-backend-1.0.0.jar
├── frontend/dist/                  # Nginx root 指向此目录
└── .env                            # chmod 600，属主 healthcheck；不含于仓库
```

### 4.3 Nginx 同域反向代理

完整示例见 `deploy/nginx.conf.example`，核心点：

```nginx
root /opt/health-check/frontend/dist;
location /api/ {
    proxy_pass http://127.0.0.1:8080;   # 末尾不加斜杠，保留 /api/v1 路径
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_pass_header Set-Cookie;
}
location /assets/ { try_files $uri =404; expires 7d; add_header Cache-Control "public, immutable"; }
location / { try_files $uri $uri/ /index.html; }   # 仅前端静态路由回退
```

- `/api/**` 永远由后端处理，401/403/409/422 等 JSON 错误不会落入 `index.html`；SPA 静态路由（`/student`、`/teacher`、`/admin` 等）刷新时回退到 `index.html`。
- 生产环境启用 HTTPS，并在后端 `.env` 设置 `APP_COOKIE_SECURE=true`、`APP_DEMO_ENABLED=false`。
- 前端与后端同域，无需 CORS。开发直连场景的 CORS 仅放行本机 5173，生产不会触发。

### 4.4 systemd 服务

示例见 `deploy/health-check-backend.service.example`：

```bash
sudo cp deploy/health-check-backend.service.example /etc/systemd/system/health-check-backend.service
sudo systemctl daemon-reload && sudo systemctl enable --now health-check-backend
sudo systemctl status health-check-backend
```

服务通过 `EnvironmentFile=/opt/health-check/.env` 注入数据库/模型配置；`WorkingDirectory` 指向后端目录。数据库建议单独部署 MySQL 8 并配置定时备份（`mysqldump --single-transaction`），本仓库不包含任何真实数据。

### 4.5 数据库迁移与回滚注意

- 应用启动自动执行未应用的 Flyway 版本；迁移脚本一经发布不可修改（校验和固定），新增变更使用新的 `V3__*.sql`。
- 不要在生产库启用 Flyway clean；不要手工删改 `flyway_schema_history`。
- 发布前备份；数据库回滚需结合备份与人工评估，应用层发布/更正操作保留完整修订链和审计日志用于追溯。

## 5. 外部模型适配器配置

默认关闭外部调用即可完整运行。启用方式（后端 `.env`，生产建议由密钥管理系统注入环境变量）：

```dotenv
MODEL_EXTERNAL_ENABLED=true
MODEL_BASE_URL=https://your-openai-compatible-host/v1
MODEL_NAME=your-model-name
MODEL_API_KEY=your-secret-key
MODEL_TIMEOUT_SECONDS=8
```

适配器行为：

- 请求 `POST ${MODEL_BASE_URL}/chat/completions`，`temperature=0`、`stream=false`，系统提示词要求仅输出 `focus/strength/facts/tip/summary` 五个字段的纯 JSON。
- 输入只包含事实编号、项目编码、得分、可比变化、已审核建议编号及适用项目编码；不含任何实名信息、班级、备注。
- 无论模型返回什么，数字与建议原文均由服务端从 `results` 与 `report_tips` 回填；任何超时/格式/事实/排序/白名单/摘要违规都会回退固定模板并记录 `fallback_reason`。
- 模型故障不影响成绩复核与发布；教师预览报告后仍可发布（回退模板同样视为已完成报告）。
- 密钥不会写入日志、不返回前端；`/reports/{id}` 的 `errorDetail` 仅对教师/管理员可见且不包含密钥。
- **模型路由（默认启用第 1 个备用模型智谱 GLM）**：先调用主模型（`MODEL_BASE_URL` / `MODEL_NAME` / `MODEL_API_KEY`）；主模型返回非 2xx（如余额不足 HTTP 402）、超时、网络异常、空响应，或主模型缺少配置时，自动按 `app.model.fallbacks` 顺序调用备用模型；备用成功时结果来源为 `MODEL`，`modelName` 记录实际应答的备用模型（如 `glm-5.3-flash`），营养估算界面来源标签显示 `模型估算：glm-5.3-flash · {耗时} ms` 并在提示中写明“主模型 deepseek-flash 调用失败，已自动切换至备用模型 glm-5.3-flash（zhipu）”。全部模型均失败时才回退模板/本地食物成分表，`fallbackReason` 保留首个失败原因，`fallbackDetail` 汇总各模型失败信息。可通过 `MODEL_FALLBACK_1_ENABLED=false` 关闭备用模型。
- **手动热切换（2026-12-24 增量；2026-12-26 按 AUD-04 修正权限）**：`app.model.*` 与已启用的 `app.model.fallbacks` 共同构成可选模型列表（主模型 key `primary`，备用模型 key 如 `zhipu:glm-5.3-flash`）。`GET /api/v1/growth/ai/model` 已登录可读（受 `GROWTH_ENABLED` 约束）；`POST /api/v1/growth/ai/model` **仅 ADMIN** 可切换当前路由并写审计（`AUTO` 自动路由或 `MANUAL` 仅使用所选模型、不再自动切换备用，失败直接回退本地模板/成分表）；传 `{key:"auto"}` 恢复自动。学生端饮食页仅只读显示“当前模型”，管理端通过成长模型路由或 `/admin/ext/model-console` 操作。切换为全局内存态，立即对后续调用生效（含营养估算、报告生成、周报解释），重启后端后恢复 `AUTO`。详见 5.2。

### 5.1 DeepSeek 接入与智谱备用模型路由（密钥取自系统环境变量）

`.env` 不写密钥，仅指向主模型 DeepSeek 与备用模型智谱 GLM，密钥分别由 `application.yml` 回退读取系统（Machine 级）环境变量 `DEEPSEEK_API_KEY` 与 `ZAI_API_KEY`：

```dotenv
MODEL_EXTERNAL_ENABLED=true
MODEL_PROVIDER=deepseek
MODEL_BASE_URL=https://api.deepseek.com/v1
MODEL_NAME=deepseek-flash
MODEL_TIMEOUT_SECONDS=30
# 不定义 MODEL_API_KEY（空值会覆盖回退），密钥来自系统环境变量 DEEPSEEK_API_KEY

# 模型路由：主模型失败（余额不足 HTTP 402 / 超时 / 网络异常）时自动切换备用模型：智谱 GLM
MODEL_FALLBACK_1_ENABLED=true
MODEL_FALLBACK_1_PROVIDER=zhipu
MODEL_FALLBACK_1_BASE_URL=https://open.bigmodel.cn/api/paas/v4
MODEL_FALLBACK_1_NAME=glm-5.3-flash
MODEL_FALLBACK_1_TIMEOUT_SECONDS=30
# 不定义 MODEL_FALLBACK_1_API_KEY，密钥来自系统环境变量 ZAI_API_KEY
```

注意：`.env` 以 properties 形式导入，若写了空的 `MODEL_API_KEY=` / `MODEL_FALLBACK_1_API_KEY=` 会得到空字符串而不会走默认占位符回退，因此必须删除该行而不是留空。

本机实测（2026-12-24）：

- `GET https://api.deepseek.com/models` 以环境变量密钥认证返回 200（可选模型 `deepseek-flash`、`deepseek-v4-pro`）；但 `GET /user/balance` 显示 `is_available=false`、`total_balance=-0.04` 元（欠费），`/chat/completions` 返回 **HTTP 402 `insufficient_balance_error`**。
- 配置智谱备用模型后（记录见 `docs/progress.md` 第十一节）：主模型 402 时自动切换 `https://open.bigmodel.cn/api/paas/v4/chat/completions`（`glm-5.3-flash`）成功；食堂营养估算组合「米饭 + 番茄炒蛋」返回 `source=MODEL`、`modelName=glm-5.3-flash`、蛋白质 18.0 g / 脂肪 15.6 g（`fallbackReason=null`，耗时约 4.1 s）；自由输入「米饭一碗、鸡胸肉 150 克、卤蛋一个」返回 45.2 g / 8.6 g；`notices` 含“主模型 deepseek-flash 调用失败，已自动切换至备用模型 glm-5.3-flash（zhipu）。”。浏览器 E2E 17/17 通过，截图 `docs/evidence/growth-08b-nutrition.png` 来源标签为「模型估算：glm-5.3-flash · 3623 ms」。
- 给 DeepSeek 充值后主模型恢复，无需改代码会优先走 `deepseek-flash`；智谱保留为备用。若想暂时关闭外部调用，把 `MODEL_EXTERNAL_ENABLED` 设回 `false` 并重启后端。
- 更多备用模型：在 `application.yml` 的 `app.model.fallbacks` 继续追加条目（或在环境变量中按同样命名新增 `MODEL_FALLBACK_2_*` 并同步 YAML），重启后端后自动进入可选模型列表。

### 5.2 模型热切换（手动切换，无需重启；2026-12-26 按 AUD-04 修正）

管理端入口为「模型接入与切换控制台 → 成长模型路由」（`/admin/ext/model-console`）及管理端成长模型路由控件；学生/教师端只读。状态受 `GROWTH_ENABLED=true` 约束：

- **自动路由**（默认）：按 `deepseek-flash → glm-5.3-flash` 顺序调用，主模型失败自动切备用（`currentLabel` 形如 `自动路由：deepseek-flash → glm-5.3-flash`）。
- **手动指定模型**：选择某个已配置模型后，仅调用该模型、不再自动切换备用（`currentLabel` 形如 `手动指定：glm-5.3-flash（zhipu） · 仅使用该模型，不自动切换`）；该模型失败时直接回退本地模板/本地成分表并记录失败原因（如手动选 `deepseek-flash` 时返回 HTTP 402 → `LOCAL / HTTP_ERROR`）。营养估算 `notices` 写入“已手动切换至模型 glm-5.3-flash（zhipu），本次仅使用该模型，不自动切换备用模型。”。
- **切回自动路由**：管理端下拉选回“自动路由（主模型失败自动切备用）”或由 ADMIN 调用 `POST /api/v1/growth/ai/model {"key":"auto"}`。

接口与行为：

- `GET /api/v1/growth/ai/model`（已登录可读）→ `{externalEnabled, mode(AUTO/MANUAL), selectedKey, currentLabel, effectiveOrder[], options[{key,label,provider,model,role,roleLabel}]}`；`options` 首项为 `auto`，其后为 `primary`（主模型）与各可用备用模型（如 `zhipu:glm-5.3-flash`）；不包含密钥或接口基址。学生端显示只读“当前模型”。
- `POST /api/v1/growth/ai/model`（**仅 ADMIN**，写审计）body `{key}` → 返回切换后的同一状态；未知或不可用 key 返回 422 `MODEL_ROUTE_UNAVAILABLE`，缺少 key 返回 422 `VALIDATION_ERROR`，未登录 401，非 ADMIN 403，`GROWTH_ENABLED=false` 403 `GROWTH_DISABLED`。
- 状态仅保存在内存（`ModelRouteRegistry`），重启后端恢复 `AUTO`；切换对后续调用立即生效（正在进行中的调用沿用切换前路由）；管理员切换写审计日志，但路由状态本身不持久化。多实例部署时各实例状态不共享，仅适用于单实例演示。
- 历史实测（2026-12-24，记录见 `docs/progress.md` 第十二节，入口现已改为管理端）：手动切智谱 `glm-5.3-flash` → 组合营养估算 `source=MODEL / glm-5.3-flash`（18.7 g / 18.6 g，`durationMs=4446`）；手动切主模型 `deepseek-flash` → `source=LOCAL / HTTP_ERROR`（402，未回退智谱，16.7 g / 10.6 g，`durationMs=498`）；切回自动 → `source=MODEL / glm-5.3-flash` 且 notices 含自动切换提示。当时的浏览器 E2E 17/17 为历史记录（2026-12-26 21:55 现行 `growth_flow.mjs` 已更新为 13 步 19/19，见 §2.5/§3）；截图 `docs/evidence/growth-08b-nutrition-manual.png` 与 `growth-08b-nutrition.png` 为历史证据。

## 6. 常见问题

| 现象 | 处理 |
| --- | --- |
| 后端启动报 `Could not resolve placeholder 'DB_URL'` 或密码缺失 | 确认根目录 `.env` 已从 `.env.example` 复制并填写，或已导出环境变量 |
| 前端页面报“无法连接服务器” | 确认后端端口与 `VITE_PROXY_TARGET` 一致；8080 被占用时设置 `SERVER_PORT` 与 `frontend/.env.local` |
| 写请求 403 `CSRF_INVALID` | 前端会自动重新获取 `/auth/csrf` 并重试一次；直连 API 工具需先 GET `/auth/csrf` 并携带 `X-XSRF-TOKEN` 与 Cookie |
| 登录 403 而不是 401 | 登录同样受 CSRF 保护，先获取令牌并在 `POST /sessions` 请求头携带 |
| 测试连接到了错误数据库 | 检查 `TEST_DB_*` 是否独立；测试 profile 会清空并重建该库 |
| Flyway 校验失败 | 不要修改已应用的历史迁移；确需变更请新建版本迁移 |
