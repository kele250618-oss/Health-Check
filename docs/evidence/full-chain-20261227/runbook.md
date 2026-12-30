# 全链路阶段 B/C 前置审计与串行 E2E Runbook

> 审计时点：2026-12-27 23:55（Asia/Shanghai），只读快照；**本文件不执行任何 DB 重置、服务启停或 E2E**。  
> 目标：为 task-20（后端核心 E2E 串行执行）提供前置条件、备份/重置/启动/运行/停止恢复顺序、破坏性操作与 lead 确认项。  
> 依据：[全系统链路跑通执行文件](../../全系统链路跑通执行文件.md)、[test-record §40～§56](../../test-record.md#L268-L539)、[progress §80](../../progress.md#L1532-L1554)、[AI交接](../../AI交接_未完成子任务清单_2026-12-27.md#L137-L171)、当前 E2E 脚本与工作区。

---

## 1. 当前环境快照（动态，执行前必须复核）

### 1.1 工作区

- HEAD：`af4d99a`（`docs: 归档 RES-01/02 人工证据与盲评材料`）；当前 **89 条未提交/未跟踪**（52 修改、3 删除、34 未跟踪），见 §5。
- 必须保留的当前变更：后端通知分页/账号接口（`Notification*`、`Account*`、`UserMapper`）、前端登录/会话/账户中心/通知弹层/多个页面与测试、`README`/`progress`/`test-record`/`需求实现文档`、`docs/全系统链路跑通执行文件.md`、RES 相关脚本与材料。**禁止** `git reset/checkout/stash/clean`，不要提交或清理（执行文件总原则第 2 条）。
- 注意：`Previous materials/`、`__pycache__/`、`header_hints*.txt`、`scan_*.py`、若干 `.runtime` 日志为并行/临时产物，**不要删除或提交**，交 lead 统一判断。

### 1.2 端口/进程

| 端口 | 当前 | 说明 |
| --- | --- | --- |
| 3307 | **LISTENING**，PID 51768 | 项目隔离 MySQL；不要动 |
| 3306 | LISTENING，PID 7844 | 本机其他 MySQL；**不要停/不要写** |
| 18080 | **当前未监听**；无 Java 进程 | 既有开发后端已停/已退出；另有 `notification-p0-backend.*.log`（23:55，0 字节）显示并行会话可能正在处理通知 P0，执行前必须确认已停止 |
| 5173 | **LISTENING**，PID 35104（HTTP 200） | 当前前端 dev server；做 aud/aud03/analytics preview 前必须停，结束后恢复 |
| 18089/18090 | 当前未监听 | aud/aud03 与 analytics 专用后端；启动前检查冲突 |
| 18765 | 当前未监听 | aud03 本地合成模型；启动前检查冲突 |

> 结论：当前不是“可直接开跑”的状态：**18080 未运行**，且并行会话/任务仍在活动；B/C 必须在独占窗口、依赖完成后启动。不要按旧 PID 47988/JDK 25 直接操作；执行前用 `netstat`/端口 + `Get-Process` 重新确认。

### 1.3 数据库（只读查询快照）

| 库 | 迁移/表 | 数据快照 | 判断 |
| --- | --- | --- | --- |
| `health_check` | V14；40 表（39 业务 + flyway） | users 8、classes 1、batches 2、tests 4、reports 4、exemptions 1、notifications 5、rule_sets 3、ext 模型渠道 2、growth consents 4 | **H-02 之后的 seed + E2E 状态**；有 `student_e`、`DEMO_2024 v2`、H-02 的补测发布与通知；不是干净演示库 |
| `health_check_test` | V14；40 表 | users 7（6 种子 + `imp_stu1`）、batches 1、tests 2、reports 0、notifications 16、模型渠道 0、growth consents 0 | 阶段 A/后续测试后的**非 aud fixture 状态**；**aud03 要求恰好 6 个账号，当前会失败**；需要专用 fixture（§4.2） |

> 数据为虚构演示/测试数据；查询时点与 task-16/17 并行，**当前 test 库可能仍在变化**；B/C 开始前必须等 task-16/17 完成并重新查库。  
> 证据：`test-record §46`（H-02 后 DB 状态，[L400](../../test-record.md#L400)）；[progress §80](../../progress.md#L1532-L1554)。

### 1.4 测试/E2E 现状

- 当前仓库已执行：`stageA-backend-test.log` **166/166**、`stageA-vitest-rerun.log` **36 文件 178 项**；progress §80 记录 166/179；task-16/17 仍在 `in_progress`。**本轮基线以 task-16/17 最终结果为准**，不要沿用 155/162 或 166/178 的中间态。  
- 上一轮 H-02：`browser_flow` **25/25**（02:04，无未预期 console），但截图/日志是**更名前旧品牌**；当前 `browser_flow` 第 130 行已断言 `FitInsight`，当前前端也是 `FitInsight`。H-02 之后又有账户中心/会话校验/通知弹层/公告弹层等未提交改动，**H-02 不能代表当前工作区**，B/C 必须重跑。  
- 现有脚本：`browser_flow`、`growth_flow`、`aud_flow`、`aud03_local`、`analytics_flow`；`ext_flow/ext_advanced` 不在本阶段 C 范围。  
- 证据缺口：当前 `docs/evidence/full-chain-20261227/` 只有 `stageA-*.log`；B/C 日志、截图尚未产出。  
- **已确认的脚本漂移（重点）**：`aud_flow.mjs` 第 184 行在 `/admin/ext/model-console` 直接找 `.growth-route`，但当前 12-26 四页签改造后，该组件位于**第三个「模型路由」页签**，默认页签是「模型渠道」（[AdminExtModelConsole.vue](../../../frontend/src/views/admin/AdminExtModelConsole.vue#L34)、[L415-L416](../../../frontend/src/views/admin/AdminExtModelConsole.vue#L415-L416)；组件 [GrowthModelRoute.vue](../../../frontend/src/views/admin/GrowthModelRoute.vue#L33-L47)）。`aud_flow` 上次为 20:23，早于该改造，**按现状会超时/不可见**；需 task-20 做最小 UI 适配（先点击「模型路由」页签，或等价确保 `.growth-route` 可见），不得改端口/库名断言。  
- 其余脚本：`growth_flow` 上次 21:55、`aud03` 上次 20:31、`analytics` 上次 21:52、`browser` 上次 02:04，均早于当前 23:55 的账户中心/通知弹层/会话校验等未提交改动；§4 必须重新验证，不能沿用历史通过记录。

---

## 2. 阶段 C 脚本约束（逐项）

| 脚本 | 后端/前端 | 数据库 | 关键前置 | 预期 |
| --- | --- | --- | --- | --- |
| `browser_flow.mjs` | 18080 + 5173 dev | `health_check` **全新 + seed** | `APP_DEMO_ENABLED=true`、`APP_COOKIE_SECURE=false`；第 5 步要求**模板回退**（不能走真实 MODEL）；H-02 的 25 步；当前首步断言 `FitInsight`；写 30 张 `docs/evidence/*.png` | 退出 0，25 项，无未预期 console/page error |
| `growth_flow.mjs` | 18080 + 5173 dev | `health_check`（接 browser 之后，不重置） | `GROWTH_ENABLED=true`；当日/次日供应；脚本会由管理员重新确认今日午餐；路由栏要求“当前模型 · 只读”；13 步 19/19；写 `growth-*.png` | 退出 0，19/19 |
| `aud_flow.mjs` | **18089** + **5173 preview** | `health_check_test` | 日志 `backend/target/aud-server.log` 必须含 `Database: jdbc:mysql://127.0.0.1:3307/health_check_test ` 与 `Tomcat started on port 18089 `；`/growth/ai/model` 必须有 `primary/local-e2e`；6 个种子账号；`student_a` 有已发布测试；**NUTRITION 授权**（访问 `/student/growth/meals`）；脚本改 4/5/6 性别年级、建批次/测试；**已知漂移**：`.growth-route` 在「模型路由」页签，见 §1.4；5 项 | 退出 0，5 项（需最小 UI 适配） |
| `aud03_local.mjs` | **18089** + **5173 preview** | 同上 | 日志 `backend/target/aud03-server.log`；**恰好 6 个账号**、无 `aud03mock`/默认渠道；`student_a` 已发布测试；本地 mock `127.0.0.1:18765`；`EXT_ALLOW_PRIVATE_ENDPOINTS=true`；4 场景 | 退出 0，4 场景 |
| `analytics_flow.mjs` | **18090** + **5173 preview** | `health_check_test`（由 `AnalyticsIntegrationTest` 重建夹具） | 先跑 `AnalyticsIntegrationTest`；`VITE_PROXY_TARGET=http://127.0.0.1:18090`；CORS 只允许 5173；无真实模型；10/10 | 退出 0，10 项 |

> 脚本均使用已登录浏览器/API，写测试库或开发库；**除 `browser_flow` 外都不是只读**。所有脚本串行，不得与后端测试、性能基准、其他 E2E 并行。  
> 脚本依据：[browser_flow](../../../tests/e2e/browser_flow.mjs#L123-L133)、[growth_flow](../../../tests/e2e/growth_flow.mjs#L1-L13)、[aud_flow](../../../tests/e2e/aud_flow.mjs#L8-L15)、[aud03_local](../../../tests/e2e/aud03_local.mjs#L52-L64)、[analytics_flow](../../../tests/e2e/analytics_flow.mjs)；DB 约束见 [test-record §40/§41](../../test-record.md#L274-L315)、[§42](../../test-record.md#L334-L339)。

---

## 3. 备份与回滚资产

**建议新增备份目录**（不要覆盖 H-02 旧备份 `.runtime/h02-backup-20261227-015929/`）：

```text
.runtime/backup/full-chain-20261227-<HHmmss>/
  health_check-before.sql
  health_check_test-before.sql
  worktree-status.txt
  worktree-diff.patch          # 只含已跟踪修改；未跟踪文件清单另存
  evidence-before.zip          # docs/evidence 全量或至少 B/C 会覆盖部分
  logs-before/                 # stageA 日志、H-02 日志、当前 README/test-record 等
```

```powershell
$ROOT = 'C:\Users\ASUS\Desktop\Health Check'
$TS = Get-Date -Format 'yyyyMMdd-HHmmss'
$BK = Join-Path $ROOT ".runtime\backup\full-chain-20261227-$TS"
New-Item -ItemType Directory -Path $BK -Force | Out-Null
$env:MYSQL_PWD = '<从本地 .env 读取，不打印>'
$MYSQL = 'D:\MySQL\MySQL Server 8.0\bin\mysql.exe'
$DUMP  = 'D:\MySQL\MySQL Server 8.0\bin\mysqldump.exe'
& $DUMP --host=127.0.0.1 --port=3307 --user=root --single-transaction --routines --triggers --result-file="$BK\health_check-before.sql" health_check
& $DUMP --host=127.0.0.1 --port=3307 --user=root --single-transaction --routines --triggers --result-file="$BK\health_check_test-before.sql" health_check_test
Remove-Item Env:MYSQL_PWD
git status --porcelain=v1 > "$BK\worktree-status.txt"
git diff > "$BK\worktree-diff.patch"
Compress-Archive -Path "$ROOT\docs\evidence" -DestinationPath "$BK\evidence-before.zip" -Force
```

- 备份必须**在 DROP/CREATE 之前**成功；失败即停止，不得继续。
- H-02 备份、`docs/regression/**`、`stageA-*.log`、RES 手工材料均为历史资产，**不得覆盖/清理**。
- 当前工作区 89 项变更不以 `git stash`/`clean` 处理；如需回滚，按文件恢复，且不得触碰未跟踪材料。

---

## 4. 严格串行执行顺序（B → C → 恢复）

> **前置门禁**：task-16 与 task-17 均完成；无 Maven/Vitest/E2E/性能基准占用；18080 当前空/已确认可停；5173 可停；无并行会话启动 18089/18090；lead 已批准 §6 的破坏性操作。  
> 建议在 **00:05 之后**执行重置：`growth_flow` 依赖 seed 当日供应；23:55 重置后跨午夜会导致供应日期落后，管理员无法找到“今日午餐”。若必须在午夜前启动，先跑 `browser_flow + growth_flow`，跨午夜后再执行 test 库链路。

### 4.0 一次性准备：停止当前服务/备份/构建

1. 只停止**本项目**的 18080/5173；当前 18080 未运行，5173 为 PID 35104；停前确认命令/端口，勿误杀 3306（PID 7844）、3307（PID 51768）或其他 Java/Node。
2. 执行 §3 备份（两个库 + evidence + 工作区）。
3. 以当前工作区构建一次（JDK 17）：

```powershell
$env:JAVA_HOME = 'D:\文件\Java\jdk-17.0.17'
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
cd "$ROOT\backend"
.\mvnw.cmd -B -DskipTests package
```

4. 记录构建产物的时间/大小；若 18080 仍有进程占用 jar，先停后构建，不要使用旧 jar。  
5. 前端构建：`cd frontend; node node_modules/vite/bin/vite.js build`；若 `TEMP/TMP` 权限异常，按既有方式指向 `frontend/.tmp-build`；构建后检查 `dist` 时间。

### 4.1 开发链：全新 `health_check` → seed → browser_flow → growth_flow

**环境原则**：dev 后端使用 18080、JDK 17、当前工作区 jar；模型使用**本地假地址、禁用备用**，避免真实模型：`MODEL_EXTERNAL_ENABLED=true`、`MODEL_PROVIDER=fixture`、`MODEL_NAME=local-e2e`、`MODEL_BASE_URL=http://127.0.0.1:1/v1`、`MODEL_API_KEY=local-e2e-only`、`MODEL_FALLBACK_1_ENABLED=false`。`browser_flow` 因此走模板回退，`growth_flow` 仍显示“外部模型已启用”的只读路由栏；两者均不产生真实外部请求。  
> 若选择 `MODEL_EXTERNAL_ENABLED=false`，`growth_flow` 的“当前模型 · 只读”路由栏断言可能不成立；若选择真实 `.env` 模型，`browser_flow` 第 5 步模板断言会失败。**这是当前脚本的隐含约束，lead 需确认采用本地 fake 方案。**

```powershell
# 1) 停止 5173 dev，后续统一用 5173 做预览；停止/确认 18080
# 2) 重建开发库（破坏性；备份已完成）
$env:MYSQL_PWD = '<root 密码>'
& $MYSQL --host=127.0.0.1 --port=3307 --user=root -e "DROP DATABASE IF EXISTS health_check; CREATE DATABASE health_check CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
Remove-Item Env:MYSQL_PWD

# 3) 启动 dev 后端（JDK17；当前工作区 jar；日志另存）
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3307/health_check?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&useSSL=false'
$env:SERVER_ADDRESS = '127.0.0.1'
$env:SERVER_PORT = '18080'
$env:APP_DEMO_ENABLED = 'true'
$env:APP_COOKIE_SECURE = 'false'
$env:GROWTH_ENABLED = 'true'
$env:EXT_V2_ENABLED = 'true'
$env:EXT_BOOTSTRAP_FROM_ENV = 'false'
$env:MODEL_EXTERNAL_ENABLED = 'true'
$env:MODEL_PROVIDER = 'fixture'
$env:MODEL_NAME = 'local-e2e'
$env:MODEL_BASE_URL = 'http://127.0.0.1:1/v1'
$env:MODEL_API_KEY = 'local-e2e-only'
$env:MODEL_FALLBACK_1_ENABLED = 'false'
$env:MODEL_FALLBACK_1_API_KEY = ''
Remove-Item backend\target\browser-server.log,backend\target\browser-server.err.log -ErrorAction SilentlyContinue
$p = Start-Process -FilePath "$env:JAVA_HOME\bin\java.exe" -ArgumentList '-jar','target\health-check-backend-1.0.0.jar' -WorkingDirectory "$ROOT\backend" -RedirectStandardOutput "$ROOT\backend\target\browser-server.log" -RedirectStandardError "$ROOT\backend\target\browser-server.err.log" -PassThru
# 等 GET /api/v1/auth/csrf 200；确认日志 Flyway V1~V14 / Tomcat 18080

# 4) seed（必须全新库；脚本见 scripts/seed_demo_flow.py）
python "$ROOT\scripts\seed_demo_flow.py" --base http://127.0.0.1:18080
# 期望：历史对照批次、批次1、学生甲 80/86、学生乙 84、学生丙免测 PENDING

# 5) 启动 5173 dev（若尚未启动）；确认 frontend/.env.local 代理 18080
cd "$ROOT\frontend"
Start-Process -FilePath 'node' -ArgumentList 'node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5173','--strictPort' -WorkingDirectory "$ROOT\frontend" -RedirectStandardOutput "$ROOT\.runtime\logs\vite-dev.log" -RedirectStandardError "$ROOT\.runtime\logs\vite-dev.err.log"
# 等 http://127.0.0.1:5173 200

# 6) browser_flow（当前工作区、FitInsight、25 步）
cd "$ROOT\tests\e2e"
$env:HC_FRONTEND = 'http://127.0.0.1:5173'
node browser_flow.mjs *> "$ROOT\docs\evidence\full-chain-20261227\browser-flow.log"
# 检查退出码、25 项、无 console error；30 张截图

# 7) growth_flow（同一开发库，不重置；管理员会重新确认今日供应）
node growth_flow.mjs *> "$ROOT\docs\evidence\full-chain-20261227\growth-flow.log"
# 检查退出码、13 步 19/19；growth-*.png
```

- 若 `browser_flow` 因 12-27 新 UI（账户中心/通知弹层/会话校验）失败：记录 step、页面/console；**不要跳过或改断言语义**；按 task-20 的“阻塞最小修复”原则处理，先回报 lead。  
- 若 `growth_flow` 找不到今日供应：检查是否跨午夜/seed 日期；按 `docs/test-record §42` 的方式重新 seed/重启，不要直接杀数据库。  
- 运行后 `health_check` 为 browser + growth 后状态；不要直接用于 aud/analytics。

### 4.2 测试链 A：隔离 `health_check_test` → aud_flow → aud03_local（18089 + 5173 preview）

> **当前 test 库不可直接用于 aud**：7 个账号（含 `imp_stu1`）、1 批次、2 测试、0 报告、0 授权、0 渠道。`aud03` 硬断言 6 个账号会失败；`aud_flow` 需要 `student_a` 已发布测试与 NUTRITION 授权。建议按下面方式**重建专用 aud fixture**（不是直接复用 H-02 旧库）。

1. 停 dev 5173（同一 5173 要改作 preview），保留/记录 18080（可停；18089 独立）。  
2. 重建测试库（备份已完成；破坏性）：

```powershell
$env:MYSQL_PWD = '<root 密码>'
& $MYSQL --host=127.0.0.1 --port=3307 --user=root -e "DROP DATABASE IF EXISTS health_check_test; CREATE DATABASE health_check_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
Remove-Item Env:MYSQL_PWD
```

3. 启动 18089 种子后端（**不启用外部模型/不导入模型渠道**），seed 后停：

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3307/health_check_test?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&useSSL=false'
$env:SERVER_ADDRESS = '127.0.0.1'; $env:SERVER_PORT = '18089'
$env:APP_DEMO_ENABLED = 'true'; $env:APP_COOKIE_SECURE = 'false'
$env:GROWTH_ENABLED = 'true'; $env:EXT_V2_ENABLED = 'true'
$env:EXT_BOOTSTRAP_FROM_ENV = 'false'; $env:MODEL_EXTERNAL_ENABLED = 'false'
$env:MODEL_FALLBACK_1_ENABLED = 'false'
# 启动 jar；日志 seed-test-server.log；等 /auth/csrf 200、Flyway V1~V14
python "$ROOT\scripts\seed_demo_flow.py" --base http://127.0.0.1:18089
# 停 18089（记录 PID）
```

4. **aud fixture 清理与授权**（仅测试库；破坏性；需 lead 确认）：
   - 删除 seed 创建的 `student_d`（否则 7 个账号，aud03 必失败；seed 不创建其测试，无级联业务）；
   - 为 `student_a` 插入 `NUTRITION` ACTIVE 授权（否则 `aud_flow` 访问 `/student/growth/meals` 看不到模型路由栏）；
   - 可选：保留 `student_a` 已发布 86.0；不手工改测试/报告。
   - 若学校/lead 要求保留 H-02 的“6 账号 + 7 测试 + 3 批次”，需另行提供受控 fixture；当前 seed+清理为 6 账号 + 3 测试 + 2 批次，`aud_flow` 不检查测试/批次总数，`aud03` 只检查账号数。

```sql
USE health_check_test;
DELETE m FROM members m JOIN users u ON u.id=m.user_id WHERE u.login='student_d';
DELETE FROM users WHERE login='student_d';
INSERT INTO growth_consents (student_id, purpose, version, status, granted_at)
VALUES (4,'NUTRITION','v1','ACTIVE',NOW(3))
ON DUPLICATE KEY UPDATE status='ACTIVE', version='v1', granted_at=NOW(3), withdrawn_at=NULL;
-- 复核：6 个账号；student_a 有当前发布测试；NUTRITION 授权有效
```

5. 启动 **aud_flow 专用后端**（18089；fake local-e2e；不调用真实模型）：

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3307/health_check_test?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&useSSL=false'
$env:SERVER_ADDRESS = '127.0.0.1'; $env:SERVER_PORT = '18089'
$env:APP_DEMO_ENABLED = 'true'; $env:APP_COOKIE_SECURE = 'false'
$env:GROWTH_ENABLED = 'true'; $env:EXT_V2_ENABLED = 'true'
$env:EXT_BOOTSTRAP_FROM_ENV = 'false'
$env:MODEL_EXTERNAL_ENABLED = 'true'
$env:MODEL_PROVIDER = 'fixture'; $env:MODEL_NAME = 'local-e2e'
$env:MODEL_BASE_URL = 'http://127.0.0.1:1/v1'; $env:MODEL_API_KEY = 'local-e2e-only'
$env:MODEL_FALLBACK_1_ENABLED = 'false'; $env:MODEL_FALLBACK_1_API_KEY = ''
Remove-Item backend\target\aud-server.log,backend\target\aud-server.err.log -ErrorAction SilentlyContinue
# Start-Process jar，stdout=backend\target\aud-server.log，stderr=...err.log
```

6. 构建前端并启动 5173 preview（代理 18089；**必须停 dev 5173**）：

```powershell
cd "$ROOT\frontend"
node node_modules/vite/bin/vite.js build
$env:VITE_PROXY_TARGET = 'http://127.0.0.1:18089'
# 同端口必须空闲；启动 preview --host 127.0.0.1 --port 5173 --strictPort
```

7. 运行 `aud_flow`（日志/截图会覆盖 `docs/evidence/aud-e2e/`；已备份）。**先做最小 UI 适配**：当前模型控制台默认页签是「模型渠道」，`.growth-route` 在「模型路由」页签；`aud_flow` 原逻辑直接等待 `.growth-route` 会失败。task-20 可在 `go('/admin/ext/model-console')` 后点击 `getByRole('tab', { name: '模型路由' })` 再定位 `.growth-route`，或采用等价的最小可见性处理；**不得修改端口/库名/账号断言**，并在日志中记录适配原因：

```powershell
cd "$ROOT\tests\e2e"
$env:HC_FRONTEND = 'http://127.0.0.1:5173'
node aud_flow.mjs *> "$ROOT\docs\evidence\full-chain-20261227\aud-flow.log"
# 退出 0、5 项；backend/target/aud-server.log 与新日志核对
```

8. 停 18089；启动 **aud03 专用后端**（仍 18089/测试库；关闭真实模型、允许本地 mock 私网；**必须新建日志**）：

```powershell
$env:SERVER_PORT = '18089'
$env:MODEL_EXTERNAL_ENABLED = 'false'
$env:EXT_BOOTSTRAP_FROM_ENV = 'false'
$env:EXT_ALLOW_PRIVATE_ENDPOINTS = 'true'
# 其余 DB/APP/GROWTH/EXT 同上；不调用真实模型
Remove-Item backend\target\aud03-server.log,backend\target\aud03-server.err.log -ErrorAction SilentlyContinue
# Start-Process jar，stdout=backend\target\aud03-server.log
```

9. 运行 `aud03_local`（要求恰好 6 账号、无 aud03mock 默认、student_a 已发布、mock 18765 可用；`MYSQL_EXE` 可显式指到 `D:\MySQL\MySQL Server 8.0\bin\mysql.exe`；脚本用 root 无密码连接 3307，当前环境需确认 root 鉴权）：

```powershell
cd "$ROOT\tests\e2e"
node aud03_local.mjs *> "$ROOT\docs\evidence\full-chain-20261227\aud03-local.log"
```

10. 停 18089；**不要删测试库**（下一步 `AnalyticsIntegrationTest` 会重建）。

### 4.3 测试链 B：`AnalyticsIntegrationTest` → analytics_flow（18090 + 5173 preview）

```powershell
# 1) 确保 18089/5173 preview 已停；跑 AnalyticsIntegrationTest 重建 health_check_test 夹具（JDK17）
cd "$ROOT\backend"
.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" "-Dtest=AnalyticsIntegrationTest" test
# 期望 13/13；测试会 clean/migrate 测试库（aud fixture 被清除）

# 2) 启动 18090 后端（测试库；关闭真实模型）
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3307/health_check_test?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&useSSL=false'
$env:SERVER_ADDRESS = '127.0.0.1'; $env:SERVER_PORT = '18090'
$env:APP_DEMO_ENABLED = 'true'; $env:APP_COOKIE_SECURE = 'false'
$env:GROWTH_ENABLED = 'true'; $env:EXT_V2_ENABLED = 'true'
$env:EXT_BOOTSTRAP_FROM_ENV = 'false'; $env:MODEL_EXTERNAL_ENABLED = 'false'
# Start-Process jar；日志 backend\target\analytics-server.log；等 /auth/csrf 200

# 3) 5173 preview 代理 18090
cd "$ROOT\frontend"
$env:VITE_PROXY_TARGET = 'http://127.0.0.1:18090'
# vite preview --host 127.0.0.1 --port 5173 --strictPort

# 4) 运行 analytics_flow
cd "$ROOT\tests\e2e"
$env:HC_FRONTEND = 'http://127.0.0.1:5173'
node analytics_flow.mjs *> "$ROOT\docs\evidence\full-chain-20261227\analytics-flow.log"
# 退出 0、10/10；截图/CSV/PNG 写入 docs/evidence/analytics/
```

### 4.4 停止专用进程、恢复开发服务

1. 只停本轮启动的 18089/18090/5173 preview（记录 PID；确认命令行/端口；不要停 3307、3306、其他 Java/Node）。  
2. 恢复 5173 dev：`node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort`；确认代理 18080。  
3. 恢复 18080：若 lead 要保留开发服务，用 **当前工作区 jar + JDK17** 启动；否则保持停止；当前审计时 18080 未运行。  
4. 开发库处理（lead 确认）：  
   - 保留 browser+growth 后状态：`health_check` 为演示 + E2E 写入，不能直接当“干净基线”；  
   - 需要干净演示：使用新备份前的状态或重新 `DROP/CREATE + seed`；H-02 备份是 H-02 前状态，不是本轮的干净基线。  
5. 测试库处理：aud/analytics 后为合成数据；无需恢复；若后续需要 aud，重新准备 §4.2。  
6. 证据：保留 `docs/evidence/full-chain-20261227/*.log`；截图覆盖前已备份；不要覆盖 `stageA-*.log`。  
7. 若失败：先保存日志/截图；不要直接重跑（DB 已部分写入）；回到 §4.0 的备份/重置再重试。不要为通过修改端口/库名/脚本断言。

---

## 5. 破坏性操作清单

| 操作 | 影响 | 回滚/前置 |
| --- | --- | --- |
| DROP/CREATE `health_check` | 清空当前 H-02 后演示库；Flyway V1–V14 重跑 | 必须 §3 备份；不可逆 |
| DROP/CREATE `health_check_test` | 清空当前 7 账号/2 测试测试库 | 必须 §3 备份；不可逆 |
| seed 开发库/测试库 | 写演示数据、student_d、批次/测试/报告/免测 | 重置；备份 |
| 删除测试库 `student_d`、插入 `NUTRITION` 授权 | 为 aud fixture 修改测试库账号/授权 | 仅测试库；重建/备份；lead 确认 |
| `browser_flow` | 创建 `student_e`、`DEMO_2024 v2`、补测 test 5、发布/通知/审计；删除学生丙草稿；覆盖 30 张 `docs/evidence/*.png` 与 `browser-flow-latest.log` | 重置开发库；恢复 evidence 备份 |
| `growth_flow` | 学生授权/计划/打卡/周报、管理员重新确认供应；覆盖 `growth-*.png` | 重置开发库；恢复 evidence |
| `aud_flow`/`aud03` | 测试库写批次/测试/通知/审计、临时停用/创建模型渠道、`aud03mock`、mock 18765；覆盖 `aud-e2e`/`aud03-local` | 重建测试库/备份；停 18765 |
| `analytics_flow` | 重建测试库合成夹具并写分析审计；覆盖 `docs/evidence/analytics` | 重建测试库；备份 |
| 前后端构建/预览 | `dist`、target jar、日志、5173 占用 | 重新构建/恢复 dev；不碰迁移 |
| 证据/备份 | `docs/evidence` 被覆盖；`.runtime` 新备份；H-02 旧备份保留 | 不覆盖 H-02/regression/stageA |

**不破坏**：`V1–V14` 迁移、现有业务代码、历史审计证据、论文/开题材料、RES-01/02 人工材料、`.runtime/h02-backup-20261227-015929`、`docs/regression/**`；不做 `git reset/stash/clean/commit`。

---

## 6. 风险与需 lead 确认项

### 6.1 高风险

1. **18080 当前未运行/并行会话活动**：`notification-p0-backend` 日志在 23:55 出现；task-16/17 仍在进行。必须等依赖完成、独占窗口；不要基于旧 18080/PID。  
2. **测试库 state 不满足 aud**：当前 7 账号（含 `imp_stu1`）、1 批次、0 报告、0 授权、0 渠道；`aud03` 会因 6 账号断言失败；`aud_flow` 需要 `student_a` 已发布 + NUTRITION 授权。§4.2 的 seed+清理是**建议 fixture**，需 lead 确认；若复用其他 fixture，需明确其来源与 6 账号条件。  
3. **5173 单端口冲突**：dev 5173 必须停才能跑 preview；`aud_flow`/`aud03`/`analytics` 均写死 5173；CORS 不允许 5174。停止/恢复 5173 前确认是项目 Vite 进程（当前 PID 35104）。  
4. **模型开关/真实调用**：当前 `.env` 是 `MODEL_EXTERNAL_ENABLED=true` 且含真实 fallback；直接使用会导致 browser 模板断言失败或真实调用。dev/aud 需 fake `local-e2e` + `MODEL_FALLBACK_1_ENABLED=false`；aud03/analytics 需关闭；`aud03` 只允许本地 mock。  
5. **运行中改测试库**：`AnalyticsIntegrationTest`/性能基准/后端测试会 clean/migrate `health_check_test`；aud 与 analytics 串行；aud 完成后才跑 analytics；不得并发。  
6. **日期/供应**：`growth_flow` 依赖 seed 当日午餐供应；当前 23:55，跨午夜后运行会失败/需重新 seed；重置/运行应避开午夜，或先跑 dev 链。  
7. **H-02 证据过旧**：H-02 25/25 是旧品牌/更名前；当前 `browser_flow` 断言 FitInsight、UI 有账户中心/通知弹层/会话校验；本轮必须重跑并替换截图，不能引用 H-02 作为当前结果。  
8. **aud_flow 已知脚本漂移**：当前 `/admin/ext/model-console` 的 `.growth-route` 在「模型路由」页签（默认「模型渠道」），`aud_flow` 第 183-188 行未切换页签；**预计失败**。需 task-20 最小 UI 适配（点击 tab），不改端口/库断言；lead 确认该适配属于“阻塞最小修复”范围。  
9. **aud fixture 与 H-02 差异**：当前 test 库 7 账号/1 批次/2 测试/0 报告/0 授权/0 渠道；H-02 §40 为 6 账号/7 测试/3 批次/2 渠道。§4.2 的 seed+删除 `student_d`+插入 NUTRITION 是**建议 fixture**；`aud_flow` 对测试/批次总数不敏感，但 `aud03` 必须恰好 6 账号。若 `aud_flow` 的模型控制台在 0 个 ext 渠道下不满足 `.growth-route` 可见性，需补 1 个非默认测试渠道或确认 emptystate 行为；不得绕过账号断言。若必须逐项复刻 H-02 的 7 测试/3 批次/2 渠道，需 lead 提供指定 fixture/备份。  
10. **工作区 89 项未提交**：包含本轮核心账户/通知改动；任何 reset/clean 都会破坏；构建/运行必须基于当前工作区，执行完不得擅自清理。  
11. **aud03 root 鉴权**：脚本硬编码 MySQL root 无密码；若本机 root 鉴权变化，需先确认/`MYSQL_EXE`；不得绕过脚本账号断言。  
12. **旧日志误判**：`aud_flow`/`aud03` 读取 `backend/target/aud-server.log`/`aud03-server.log`；启动前必须清旧日志，否则会误通过；启动后核对日志中的 DB/端口/Flyway。  
13. **证据覆盖**：`browser_flow` 30 张、`growth`、`aud-*`、`analytics` 均覆盖旧证据；H-02 旧品牌证据与 stageA 日志需保留；备份先完成。

### 6.2 需 lead 确认（破坏性/口径）

- [ ] 批准独占窗口：task-16/17 完成、并行会话/通知 P0 停止、无其他测试/E2E 使用 3307/5173/18080/18089/18090/18765。  
- [ ] 批准重建 `health_check`（H-02 后状态）与 `health_check_test`（7 账号）并先备份；确认仅本机 3307，不碰 3306。  
- [ ] 确认 dev/aud 采用**本地 fake local-e2e**（`MODEL_BASE_URL=http://127.0.0.1:1/v1`、fallback 关闭、无真实调用），而非真实 `.env` 模型；确认 `browser_flow` 的模板回退断言可接受。  
- [ ] 确认 aud fixture 采用“seed + 删 student_d + 插入 NUTRITION 授权”的方案，或指定其他 6 账号 fixture；确认允许该 SQL 清理（测试库）；确认 0 个 ext 渠道时 aud_flow 模型控制台仍可完成，或补 1 个非默认测试渠道。  
- [ ] 确认 aud_flow 的最小 UI 适配（先点击「模型路由」页签）属于“阻塞最小修复”；若不改脚本，则 aud_flow 在当前四页签控制台下无法通过，需记录为阻塞/未执行，不得写成通过。  
- [ ] 确认 5173 dev 可以停止、改由 preview 18089/18090 占用、之后恢复；确认当前 5173 PID 35104 是项目进程。  
- [ ] 确认 H-02 旧品牌证据/旧备份保留；本轮刷新覆盖 `docs/evidence` 后以新证据为准；不覆盖 `stageA-*.log`、`regression/**`、RES 材料。  
- [ ] 确认当前 89 项未提交改动全部保留；task-20 只做阻塞最小修复，不提交、不清理、不改决策项。  
- [ ] 确认 aud03 的 MySQL root 无密码连接可用；若不可用，先解决本地鉴权，不改脚本断言。  
- [ ] 确认运行时段避开午夜，或接受“先 dev 链、午夜后 test 链”的顺序；确保 `growth_flow` 当日供应有效。  
- [ ] 确认 18080 在 B/C 前后的状态：当前未运行，是由本轮启动还是保持停止；结束后是否恢复 dev 服务。  

---

## 7. 完成后需产出的证据

- `docs/evidence/full-chain-20261227/browser-flow.log` + 30 张 `docs/evidence/*.png`（新 FitInsight 品牌）。
- `docs/evidence/full-chain-20261227/growth-flow.log` + `growth-*.png`。
- `aud-flow.log`、`aud03-local.log` + `docs/evidence/aud-e2e/`、`aud03-local/`。
- `analytics-flow.log` + `docs/evidence/analytics/`。
- 每个阶段的后端启动日志（`browser-server.log`、`aud-server.log`、`aud03-server.log`、`analytics-server.log`）与退出码/步骤数/端口/DB/耗时。
- `docs/evidence/full-chain-20261227/stageB-*.log`、`stageC-*.log`；不要覆盖 `stageA-*.log`。
- 最终回报：实际结果/未执行项、阻塞修复、数据库后状态、证据路径；不得把 `browser_flow` 通过写成覆盖 V14/账号/通知/GB 新入口。

---

*本 Runbook 仅作为 task-20 输入，不执行任何操作；所有命令中的凭据均从本地安全来源读取，禁止写入日志或仓库。*
