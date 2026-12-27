# 阶段 D 全系统定向核查脚本说明（task-23 预备，task-21 执行）

> 编写时点：2026-12-28 00:10（Asia/Shanghai）  
> 状态：**只写脚本与只读静态核对，尚未运行**；未触碰 DB/后端/服务，未改现有 `browser_flow.mjs` / `growth_flow.mjs` / `aud_flow.mjs` / `aud03_local.mjs` / `analytics_flow.mjs`，未改 `docs/progress.md`。  
> 产物：
> - 脚本：[`tests/e2e/full_chain_audit.mjs`](../../../tests/e2e/full_chain_audit.mjs)（1524 行；`node --check` 通过；`tsc --allowJs --checkJs` 静态标识符检查 0 错误，未执行）
> - 本说明：`docs/evidence/full-chain-20261227/audit-script-plan.md`

---

## 1. 定位与依据

- 依据：[`docs/全系统链路跑通执行文件.md`](../../全系统链路跑通执行文件.md) 阶段 D（第 175～192 行）、task-19 阶段 D 矩阵（feasibility-reviewer 回报要点）、现有 `tests/e2e` 工具风格（`browser_flow.mjs`、`growth_flow.mjs`、`notifications_upgrade.mjs`）与当前前后端代码/接口契约（`docs/api.md`）。
- 目标：覆盖现有核心 E2E（`browser_flow`、`growth_flow`、`aud_flow`、`aud03_local`、`analytics_flow`）**未覆盖的新增/缺口入口**：
  - 公共：`/login?redirect` 回跳矩阵、`/account` 显示名与自助改密、`/notifications` + 铃铛公告弹层、401/403/退出、多标签页会话切换；
  - 管理员：`/admin/users` 账号 CSV 两阶段导入（预检不写库→导入→新账号登录）、`/admin/overview` 免测筛选 + 国标样例 CSV 下载、GB_2014 只读、食物营养库、模型控制台灰度页签、审计日志；
  - 教师：`/teacher/growth/templates` 模板通过/驳回/下架、`/teacher/growth/adjustments` 调整驳回/通过、教师个人中心/通知入口；
  - 学生：学生乙 GB_2014 真实成绩等级带（非 mock）；
  - 390×844 无横向溢出、无未预期 console/页面错误/404/500；不实现决策门控项。
- **不重复**核心链路已有断言（传统录入/评分/发布、growth 打卡/饮食、aud/aud03、FR-06 analytics 等）；这些仍由 task-20 的既有脚本单独负责。

---

## 2. 执行前置（task-21 必须确认）

1. **task-20 已串行完成**，当前服务为 `browser_flow` + `growth_flow` 后的开发环境；无其他测试/E2E 占用 `health_check`、5173、18080。
2. 前端 `http://127.0.0.1:5173` 运行并代理到 `http://127.0.0.1:18080`（可用 `HC_FRONTEND` 覆盖）。
3. 后端运行配置（按 runbook）：
   - `APP_DEMO_ENABLED=true`、`APP_COOKIE_SECURE=false`；
   - `GROWTH_ENABLED=true`、`EXT_V2_ENABLED=true`（模板/调整/食物库/灰度页签需要；若为 false 脚本会显式 SKIP 对应项，不误报）；
   - `MODEL_EXTERNAL_ENABLED=false` 或本地回退（脚本不调用真实外部模型；GB 报告允许 `COMPLETED`/`FALLBACK`，要求 20s 内完成）；
   - 不调用高德真实 Key（本脚本不访问 ext 场所页）。
4. 开发库 `health_check` 状态：task-20 后状态；**脚本不做任何 DB/SQL/Flyway/服务操作**，只通过浏览器与同源 API 操作。
5. 浏览器：本机 Edge（`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`），或 `EDGE_PATH` 指定。
6. 非并发窗口：脚本会创建临时账号/GB 批次/模板/调整并读写通知；task-21 独占运行。

### 运行命令（task-21）

```powershell
cd "C:\Users\ASUS\Desktop\Health Check\tests\e2e"
$env:HC_FRONTEND = 'http://127.0.0.1:5173'
node full_chain_audit.mjs *> "$env:ROOT\docs\evidence\full-chain-20261227\audit.log"  # ROOT 替换为仓库根
# 退出码：0=无 FAIL（可有 SKIP）；1=存在 FAIL（含未预期 console/404/5xx）
```

可选环境变量：
- `AUDIT_OUT=<dir>`：证据输出目录，默认 `docs/evidence/full-chain-20261227/audit/`；
- `AUDIT_SKIP_GB_PREPARE=1`：学生乙无 GB_2014 成绩时不自动造 GB 批次（该项 SKIP，不 FAIL）；
- `EDGE_PATH=<msedge.exe>`。

### 运行产出（预期）

- `docs/evidence/full-chain-20261227/audit.log`：stdout/stderr 完整步骤日志（脚本打印 `PASS/FAIL/SKIP [P0/P1/P2] 步骤号 标题 — 细节` 与 SUMMARY；由 task-21 重定向）；
- `docs/evidence/full-chain-20261227/audit/audit-results.json`：每步结果、计数、console/HTTP 问题、夹具清单、清理记录、截图清单；
- `docs/evidence/full-chain-20261227/audit/shots/*.png`：关键状态截图（登录/导入/账户中心/公告弹层/通知中心/总览导出/模板/调整/GB 等级带/390 等，约 20 张）；
- `docs/evidence/full-chain-20261227/audit/downloads/*.csv`：国标上报样例下载文件；
- 预计耗时 2～4 分钟（含 9 次回跳登录、GB 批次/测试发布、2 组模板、2 条调整、390 巡检）。

> 注意：仓库 `.gitignore:11` 为 `*.log`，`audit.log` 默认被忽略；H-04/E 归档时需 `git add -f` 或加例外（`audit-results.json`/截图不在此列，但 `docs/evidence/full-chain-20261227/` 目录可能整体未被跟踪，需按 lead 归档策略处理）。

---

## 3. 覆盖矩阵（步骤 ↔ 矩阵 ↔ 断言 ↔ 证据）

| 步骤 | 优先级 | 入口 | 关键断言 | 证据 |
| --- | --- | --- | --- | --- |
| P0-01 | P0 | `/login?redirect=…` | 9 例：学生 `/admin/users`→`/student`；管理员 `/admin/analytics` 保留；教师 `/teacher/growth/templates` 保留；`/account`、`/notifications` 保留；`//evil.example`、`https://evil.example`、`/forbidden`、`/login` 回退角色首页；无开放重定向 | `audit.log`（results 记录每例映射） |
| P0-02 | P0 | 未登录 `/account`、`/teacher`；学生/教师访问 `/admin/users`；教师导入预览 API；学生账号列表 API；退出 | 未登录→`/login?redirect=…`；未登录 `/me`=401；越权→`/forbidden?from=…` 且展示“权限不足”；API 403；退出→`/login`，再访受保护页带 redirect | `shots/p0-forbidden-student.png`、`audit.log` |
| P0-03 | P0 | `/admin/users` 批量导入 | 预检 3 行：`共 3 行/有效 2/无效 1`、行级原因（角色）；**预检后** API 查 3 个登录名 total=0 且临时学生登录报“账号或密码错误”；确认导入→提示“创建 2 个账号，跳过 1 行”；临时学生（STUDENT/MALE/UG1/enabled）与临时教师（TEACHER）入库，无效行未创建 | `shots/p0-admin-import-preview.png`、`p0-admin-import-done.png`、`audit.log` |
| P0-04 | P0 | `/account`（临时学生，导入后） | 顶栏入口进入；登录名/角色只读；显示名保存→顶栏与 `/me` 同步；错误当前密码→422“当前密码不正确”且不登出；正确改密→“密码已修改，请重新登录”→`/login`；旧密码登录失败/新密码成功、显示名保留 | `shots/p0-account-center.png`、`p0-account-displayname.png`、`p0-account-wrong-password.png`、`p0-account-password-changed.png` |
| P0-05 | P0 | 顶栏 `.topbar__bell` + 公告弹层 + `/notifications` | 铃铛 aria/未读红点与接口一致；面板“公告/N 未读”与列表条数；详情打开→“标记已读”→未读-1（接口同步）→关闭；仍有未读时“全部已读”→0 未读、红点消失、按钮禁用边界；“查看全部通知”→`/notifications`；未读页签（`unreadOnly=true`）与类型筛选（`type=SYSTEM`）服务端请求及结果；翻页（仅 total>10，否则显式 SKIP 并记录）；标记未读→未读+1；页面“全部已读”→0；学生与教师通知 id 无交集 | `shots/p0-notification-panel.png`、`p0-notification-detail-read.png`、`p0-notification-center-filter.png`、`p0-notification-mark-unread.png` |
| P0-06 | P0 | `/admin/overview` | 免测“待审核/已通过/未通过/全部”筛选：行状态一致或空态；重置全部行数=min(总数,10)；批次列表按有已发布成绩的批次导出（最多试前 4 个）→弹窗“国标上报样例导出”、样例格式/非正式上报、规则版本、数据行数；真实下载 `.csv`（含学号/姓名/总分/等级/规则版本/生成时间等契约列，不含密码/哈希）；教师调用导出 API=403；关闭弹窗 | `shots/p0-admin-overview.png`、`p0-admin-national-export-dialog.png`、`downloads/national-export-*.csv` |
| P1-01 | P1 | 同 context 两页（学生→B 页退出→admin 登录） | A 页 `bringToFront`+focus 触发 `useSessionRevalidation`→提示“账号已在其他标签页切换”并回 `/login`；清 Cookie 后访问 `/student`→`/login?redirect=/student` | `shots/p1-multi-tab-session-switch.png` |
| P1-02 | P1 | `/admin/rules`、`/admin/growth/foods`、`/admin/ext/model-console` 灰度页签、`/admin/analytics`；教师/学生 `/account`、`/notifications` | GB_2014 列表可见且已启用；API：状态 ENABLED、非 DEMO、rules=1004、groups=8；食物营养库有预置行；灰度页签渲染“灰度开关与回退”（不切换）；分析页加载；教师个人中心角色=教师；教师/学生通知中心可访问；无 404/500 | `shots/p1-admin-rules.png`、`p1-admin-foods.png`、`p1-admin-gray-flags.png` |
| P1-02b | P1 | `/admin/analytics` 导出/打印 | 按当前分析结果自适应：小样本/空态时断言“导出 CSV”禁用、无 PNG 导出按钮、打印按钮调用 `window.print`（桩）；非抑制态时真实触发 CSV 下载（`.csv`）、首图 PNG 下载（文件名含规则版本/时间）与打印 | `shots/p1-admin-analytics-suppressed.png` 或 `p1-admin-analytics-export.png`、`downloads/*` |
| P1-03 / P1-03b | P1 | `/teacher/growth/templates` | 管理员 API 创建并提交 2 个 PENDING 模板（A/B）；教师 UI 对 A“通过并启用”→ENABLED、对 B“驳回”并填原因→REJECTED 且 reviewComment 回写；随后 API 下架 A→DISABLED（避免临时启用；若中断，cleanup 会补偿下架/驳回） | `shots/p1-teacher-templates.png`、`audit.log` |
| P1-04 / P1-04b | P1 | `/teacher/growth/adjustments` + 学生计划 | 学生甲当前 ACTIVE 计划有 SCHEDULED 课次；提交 MANUAL 调整#1→教师 UI 驳回→REJECTED；再提交 MANUAL 调整#2→教师 UI 通过→APPROVED，学生 `GET /growth/me/plans/current` 对应课次状态=CANCELLED；无待审核历史夹具时前置；已有待处理/无计划/无未来课次→显式 SKIP | `shots/p1-teacher-adjustments.png` |
| P1-05 / P1-06 | P1 | 学生乙 `/student`（或历史抽屉） | 有真实已发布 GB_2014 成绩（复用或经 API 真实创建：学生乙 MALE/UG1→创建 GB 批次→CSV 导入→评分→报告（COMPLETED/FALLBACK）→复核→发布）；页面显示 GB_2014、非“未配置等级”；等级带 4 档阈值（≥60/80/90）、当前等级唯一高亮、当前总分/等级/差距或已达最高等级；真实页面，**不用 mock** | `shots/p1-gb-student-band.png`（或 `p1-gb-student-band-drawer.png`） |
| P2-01 | P2 | 390×844：`/student`、`/account`、`/notifications`、`/admin/overview`、`/admin/users`、`/teacher/growth/templates`、`/teacher/growth/adjustments` | `scrollWidth - innerWidth <= 2`；关键按钮可见/可点；通知页签切换后仍无溢出 | `shots/p2-390-*.png` |
| P2-02 | P2 | `/admin/audit` | 搜索命中：`修改显示名`、`修改登录密码`、`批量导入账号`、`国标上报样例`、`复核运动模板`、`审核调整申请`；页面无明文密码（`Audit@…`/`Demo@1234`） | `shots/p2-admin-audit.png` |
| GLOBAL | P0 | 全程 | 无未预期 `pageerror`/console error（预期 401/403/422、favicon、`net::ERR_ABORTED` 允许）；无 404/5xx 响应 | `audit-results.json` 的 `consoleIssues`/`httpIssues` |

---

## 4. 数据写入、残留与清理（重要）

脚本会以真实 API/UI 写入演示库（均记录在 `audit-results.json.artifacts`）；**不修改 Demo 账号密码、不删除 Demo 数据、不做 DB 重置/迁移**：

| 对象 | 写入 | 清理/残留 |
| --- | --- | --- |
| 临时账号 | 导入 `e2e_aud_s_<TS>`（STUDENT）、`e2e_aud_t_<TS>`（TEACHER）；无效行 `e2e_aud_bad_<TS>` 不创建 | 结束时由管理员 API **停用**（不删除）；登录名保留在库中 |
| 临时学生资料 | 显示名改为 `审计临时学生改`；密码 `Audit@12345` → `Audit@54321` | 仅临时账号；停用后无法登录；Demo 账号不变 |
| 模板 | `AUDIT_TPL_A_<TS>`（通过→下架，DISABLED）；`AUDIT_TPL_B_<TS>`（驳回，REJECTED） | 无法删除 API，留作测试记录；不会处于 ENABLED |
| 调整 | 学生甲 MANUAL 调整 #1 REJECTED、#2 APPROVED；对应课次 CANCELLED（若 growth_flow 有 ACTIVE 计划） | 无删除 API；计划仍可用/状态按既有逻辑刷新；不影响 Demo 账号登录 |
| GB 批次 | 仅当学生乙无已发布 GB_2014 时：新建 `阶段D-GB_2014审计批次-<TS>`（班级 1）、CSV 导入 student_b、评分/报告/复核/发布 | 批次/测试无法删除；留在开发库（建议 lead 验收后重建演示库时清理，或提前恢复 batch 4 夹具让脚本复用） |
| 通知 | 学生甲通知：1 条标记已读、必要时全部已读、1 条标记未读后再全部已读 | 已读状态变化；不删除通知；不造新通知 |
| 免测/账号/模板/调整/导出审计 | `NATIONAL_EXPORT`、`USER_IMPORT`、`USER_DISPLAY_NAME_UPDATE`、`USER_PASSWORD_CHANGE`、`GROWTH_TEMPLATE_*`、`GROWTH_ADJUST_REVIEW`、`USER_DISABLE` 等 | 审计日志预期新增；无密码/密钥 |
| 清理失败 | 若停用临时账号/下架模板 API 失败，记录于 `cleanupNotes`，脚本最终 FAIL/日志可见 | task-21 手工补停用/下架 |

**重跑注意**：每次运行生成新 `TS`；若上次遗留 PENDING 调整，脚本会检测到并 SKIP 调整审核（不误审历史夹具）；GB 若已有学生乙发布成绩会复用；模板/临时账号每次新增。建议在干净/已备份演示库上跑一次为佳。

---

## 5. 假定、口径差异与待 lead 确认

1. **国标样例 CSV 含学号/姓名**：task-19 矩阵写“无姓名/学号”，但 `NationalExportService` 契约明确列含“学号/姓名/性别/年级/学生分组/类别/修订/总分/等级/…”用于上报核对（`docs/api.md` 第 907 行）。脚本**不按字面断言无姓名/学号**，改为断言表头关键列与“不含密码/哈希/内部凭据”，并登记于 `outOfScope`。若 lead 要求严格匿名/脱敏口径，请另行确认（会与上报样例用途冲突）。
2. **GB_2014 夹具**：fresh seed 不含 GB 批次；脚本默认用真实 API 新建批次/测试并发布（**非 mock**），会留下一个 GB 批次/test；`AUDIT_SKIP_GB_PREPARE=1` 可禁止造数（此时 P1-05/06 SKIP）。若 lead 在 task-21 前恢复/准备 batch 4（学生乙 111.0/优秀），脚本会直接复用，不新建。
3. **模板/调整依赖 growth 计划状态**：模板需 `GROWTH_ENABLED=true`；调整需 growth_flow 留下学生甲 ACTIVE 计划且存在未来 SCHEDULED 课次（growth_flow 默认周二/周四；若 task-21 跨周运行导致课次过期，脚本 SKIP 调整审核并明确原因；必要时在 task-21 重跑 growth_flow 或由 lead 确认夹具）。
4. **通知分页**：需 ≥11 条学生通知夹具；当前开发库若 ≤10 条，脚本只验证单页/无分页器并显式 SKIP 翻页（已有前后端单测覆盖分页）。如需真实 E2E 翻页，需 task-21 前准备通知夹具。
5. **多标签页会话**：同一浏览器 context 共享 Cookie，无法“两页同时以不同账号登录”；脚本采用“A 页学生登录 → B 页退出并登录 admin → A 页 focus”模拟另一标签页切换账号，并在 `focus`/`visibilitychange` 均触发校验；若无头 Chromium 仍把后台页标为 hidden，脚本会在该页内临时将 `document.visibilityState` 覆盖为 visible 以覆盖校验路径（真实浏览器切回标签页即 native visible）。这是对矩阵“同 context 两页分别登录学生/管理员”的等价且可执行实现。
6. **审计中文标签**：`USER_IMPORT`、`NATIONAL_EXPORT` 未在 `frontend/src/utils/format.ts` 的 `AUDIT_ACTION_LABELS` 中，审计页动作列会显示原始英文码（说明列含中文）；脚本按中文说明关键词命中。若 lead 要求中文动作标签，属小改动（本轮未改代码）。
7. **不覆盖/跳过项**（脚本 `outOfScope` 同步记录）：
   - 管理员重置他人密码/找回/强制首改/过期/MFA/登录限流：未实现，不测或只登记；
   - 公告后台发布/编辑、通知删除、WebSocket、≥11 条通知夹具：未实现/无夹具；
   - 真实外部模型、高德真实 Key：不调用、不作为通过条件；
   - 物理打印/PDF、读屏、灰度/色觉、Firefox/Safari/真实手机：不在本脚本；
   - 决策门控项 EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 剩余/FR-06 R08/R09：只登记，不实现、不写相反断言；
   - 食物营养库写入链路、灰度开关实际切换、RESUME 调整审核：分别由现有单测/专项/增长脚本覆盖，本脚本只读或省略；
   - 管理端分析页“非抑制态”CSV/PNG 触发：若 task-21 时开发库分析结果仍为小样本抑制/空态，脚本只断言导出禁用/无 PNG/打印可触发，并显式 SKIP 非抑制态触发（非抑制态由 `AdminAnalyticsExport` 单测与 A17 合成夹具证据覆盖；需 ≥5 有效样本时可重跑）；
   - 核心 E2E（browser/growth/aud/aud03/analytics）：仍由 task-20 单独执行，本脚本不替代。

---

## 6. 只读静态核对记录（task-23 本轮）

- 已核对当前源码入口/选择器与接口：
  - 路由/守卫：[`router/index.ts`](../../../frontend/src/router/index.ts)、[`router/postLoginTarget.ts`](../../../frontend/src/router/postLoginTarget.ts)、[`router/roleAccess.ts`](../../../frontend/src/router/roleAccess.ts)；
  - 账户/会话：[`views/AccountCenter.vue`](../../../frontend/src/views/AccountCenter.vue)、[`composables/useSessionRevalidation.ts`](../../../frontend/src/composables/useSessionRevalidation.ts)、[`api/http.ts`](../../../frontend/src/api/http.ts)、[`api/auth.ts`](../../../frontend/src/api/auth.ts)；
  - 通知：[`views/NotificationCenter.vue`](../../../frontend/src/views/NotificationCenter.vue)、[`components/NotificationPanel.vue`](../../../frontend/src/components/NotificationPanel.vue)、[`api/notification.ts`](../../../frontend/src/api/notification.ts)；
  - 管理员：[`views/admin/AdminUsers.vue`](../../../frontend/src/views/admin/AdminUsers.vue)、[`views/admin/AdminOpsOverview.vue`](../../../frontend/src/views/admin/AdminOpsOverview.vue)、[`views/admin/AdminRules.vue`](../../../frontend/src/views/admin/AdminRules.vue)、[`views/admin/AdminGrowthFoodLibrary.vue`](../../../frontend/src/views/admin/AdminGrowthFoodLibrary.vue)、[`views/admin/AdminExtModelConsole.vue`](../../../frontend/src/views/admin/AdminExtModelConsole.vue)、[`views/admin/AdminAudit.vue`](../../../frontend/src/views/admin/AdminAudit.vue)；
  - 教师/学生：[`views/teacher/TeacherGrowthTemplates.vue`](../../../frontend/src/views/teacher/TeacherGrowthTemplates.vue)、[`views/teacher/TeacherGrowthAdjustments.vue`](../../../frontend/src/views/teacher/TeacherGrowthAdjustments.vue)、`StudentHome.vue`/`StudentHistory.vue`/`GradeScaleBand.vue`、`GrowthAdjustmentService`/`GrowthTemplateService`/`NationalExportService`；
  - 既有脚本：[`browser_flow.mjs`](../../../tests/e2e/browser_flow.mjs)、[`growth_flow.mjs`](../../../tests/e2e/growth_flow.mjs)、[`notifications_upgrade.mjs`](../../../tests/e2e/notifications_upgrade.mjs)。
- 静态检查：`node --check tests/e2e/full_chain_audit.mjs` 通过；`frontend/node_modules/.bin/tsc --noEmit --allowJs --checkJs --target es2022 --module nodenext --moduleResolution nodenext --skipLibCheck --typeRoots frontend/node_modules/@types tests/e2e/full_chain_audit.mjs` 退出码 0（仅静态标识符/类型检查，不执行脚本）；**未执行脚本**（无浏览器启动、无 DB/服务调用；`audit/` 运行产物目录尚未生成）。
- 未修改：现有 E2E 脚本、frontend/backend 源码、迁移、数据库、`docs/progress.md`/`README.md`/`test-record.md`；仅新增本脚本与本文档。

---

## 7. task-21 建议执行顺序

1. 确认 task-20 完成、服务/端口/DB 状态与前置；备份（如需清理）。
2. 运行 `full_chain_audit.mjs`（日志重定向 `audit.log`）；如退出码 1，先看 `audit-results.json` 的 FAIL 与 `consoleIssues`/`httpIssues`；区分环境前置（growth 关闭、无计划、通知不足）与真实缺陷。
3. 核对 `audit-results.json.artifacts`：临时账号已停用、模板 A 已 DISABLED/B REJECTED、调整通过后课次 CANCELLED、GB 批次 id、通知已读状态、下载 CSV 文件名；把清理/残留写入最终报告。
4. 若 lead 要求严格匿名国标 CSV、恢复 batch 4 夹具或补 ≥11 条通知夹具，先与 lead 确认后按 §5 调整前置（不修改现有核心脚本）。
5. 将 `audit.log`、`audit-results.json`、`shots/`、`downloads/` 纳入证据归档（`*.log` 需 force-add 或例外）；由 task-22/lead 汇总文档，不把 SKIP 写成通过。
