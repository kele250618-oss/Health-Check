# 全量 UI 页面复核（2026-12-26 23:36～23:55）

独立只读复核：**未改动任何源码、后端、迁移、数据库、路由**。浏览器访问过程中产生的登录/查看类审计日志由系统正常追加，演示业务数据未改。

## 方式与覆盖

- 环境：既有开发服务（前端 `http://127.0.0.1:5173` 代理后端 `18080`，开发库 `health_check`，MySQL `3307`），无头 Edge（Playwright Core），`admin / teacher1 / student_a` 三角色；1440×900 全页截图 + 390×844 窄屏溢出检测。
- 覆盖 **40 条登录后路由**（含前两轮 29 路由巡检未覆盖的隐藏动态路由：`/teacher/batches/1|4` 及 analytics、`/teacher/tests/2|5`、`/admin/rules/new`、`/admin/rules/1|2`，以及管理员可访问的 `/teacher`、`/teacher/growth/class`）+ `login` / `forbidden` / 404 / 未登录重定向 / 越权重定向 6 项公开检查 + 模型控制台 4 页签点击 + 审计/食物库/学生饮食/账号分页交互。
- 时间说明：23:36～23:39 首轮巡检期间，另一会话正在落地二期（A～F）改动（23:38～23:49 依次修改 `StudentHome / StudentGrowthReviews / StudentExtVenues / StudentExtReport / AdminAnalytics / AdminAudit` 等）；以下指标为本目录 **23:50～23:53 在最终代码状态上的重跑结果**（`metrics-full.json`、50 张截图）。
- 脚本：`.runtime/audit/ui-full-recheck.mjs`（临时目录，未入库）。

## 结论（无异常项）

40 条路由 + 6 项公开检查：**0 pageerror、0 console error、0 失败请求（≥400）、0 可见错误告警、0 加载骨架卡死、1440px 页面级横向溢出 0、内容过少页面 0**；模型控制台 4 个页签各仅 1 个激活面板；审计/食物库/学生饮食分页可到第 2 页；未登录访问 `/admin/audit` → `/login?redirect=/admin/audit`；`student_a` 访问 `/admin/users` → `/forbidden?from=/admin/users`；390px 下 40 条路由当前数据下无页面横向溢出、无顶栏重叠；390px 公开页（login/forbidden/404）均 390px 无溢出。

各路由页高（1440×900，单位：屏）：学生端 12 页 1.1～2.3（`/student` 2.3、`/student/growth/meals` 2.2、`/student/history` 1.9、`/student/growth/profile` 1.9、`/student/ext/report` 1.9、`/student/growth/reviews` 1.8、其余 1.1～1.5）；教师端 12 页 1.0～3.8（`/teacher/tests/5` 3.8 为评分长表单，`/teacher/tests/2` 1.9，其余 ≤1.1；4 个隐私空态页 1.0 属预期）；管理端 16 页除下表问题外均 1.0～2.2。

## 待处理问题（按影响排序，本轮只记录、未修改）

| # | 位置 | 现象 / 量化 | 证据 |
| --- | --- | --- | --- |
| 1 | `/admin/rules/2`（GB_2014 v1 详情，由 `/admin/rules` 卡片点击可达） | 1004 条区间行、6029 个禁用输入框全部渲染，页高 **50,865px（56.5 屏）**；DOMContentLoaded **19.3s**，首轮整页采样 24.7s、重跑 53.1s（20s networkidle 超时）。前两轮巡检未含该隐藏路由。建议按分组/项目折叠或分页，只读版本改摘要表 | `admin_admin_rules_2.png` |
| 2 | `/admin/items` | 1440px 下表格宽 1524px > 容器 1118px，内部横向滚动 **406px**：标准来源列被裁切、说明列完全在视口外、操作列浮压文字 | `admin_admin_items.png` |
| 3 | `/admin/growth/foods` | 1440px 下表格内部横向溢出 **110px**，最近更新列/操作列裁切重叠（一期分页后仍存在；§57「全程表格内部滚动 0」仅对 768px 或部分页面成立） | `admin_admin_growth_foods.png` |
| 4 | `/admin/ext/model-console`「占位图与日志」页签 | 该页签页高 2.6 屏；左表（模型切换与熔断日志）内部溢出 **128px**（操作人列不可见），右表（AI 审计日志）溢出 **18px**（复核人/动作列裁切）；其余三页签 1.0 屏且无内部滚动 | `interact-model-console-tab-4.png` |
| 5 | `/admin` 390px | 当最近审计动态含长动作码 `GROWTH_CLASS_SUMMARY_SMALL_GROUP_VIEW` 时 `scrollWidth=402`（溢出 12px）。根因：`.home-grid` 在 ≤1000px 为 `1fr`（应为 `minmax(0, 1fr)`）且 `.audit-list strong` 无断行；同时该动作码与 `ANALYTICS_OVERVIEW_VIEW / ANALYTICS_BATCH_VIEW / ANALYTICS_SMALL_SAMPLE_VIEW` 未进 `AUDIT_ACTION_LABELS`，在 `/admin` 与 `/admin/audit` 原样显示英文 | `narrow390_admin_admin.png`（首轮）、`metrics-full.json` |
| 6 | 英文枚举残留 | `/student/growth/plan`「过往计划」状态列显示 `ACTIVE`（`HistoryItem.status` 直接输出）；二期的 `/student/growth/reviews` 周次课次表状态显示 `DONE`（未打卡已有中文）；与主计划卡使用中文 `statusLabel` 不一致 | `student_student_growth_plan.png`、`student_student_growth_reviews.png` |
| 7 | 次要观察 | `/teacher/tests/5` 3.8 屏（9 项目评分长表单，建议评估是否拆页签）；`frontend/index.html` 内联防 FOUC 背景色 `#F4F6F5` 为重复字面量（令牌变更时需同步）；`StudentExtReport.vue` 打印样式与两个页面 `var(--token, #hex)` 兜底属可接受例外 | — |

补充：第 5 项在 23:50 重跑普通路径时未触发（当时最近 8 条审计无该动作），23:53 访问 `/teacher/growth/class` 写入该动作后 390px 立即复现 402px，属数据条件触发的真实缺陷。

## 本地文件检查（只读）

- 已跟踪改动 **18 个**：文档 5（`README.md`、`docs/api.md`、`docs/architecture.md`、`docs/功能检查与不足点清单.md`、`docs/需求实现文档.md`）+ 前端 13（`index.html`、`layouts/AppLayout.vue`、`styles/main.css`，以及 `AdminAnalytics / AdminAudit / AdminExtFeatureFlags / AdminExtModelConsole / AdminGrowthFoodLibrary / StudentExtReport / StudentExtVenues / StudentGrowthMeals / StudentGrowthReviews / StudentHome` 10 个视图）。
- `docs/progress.md`（已记录 §53～§57）设置了 git `skip-worktree` 标记，因此其改动不出现在 `git status` 中、也不会被普通提交带入；同标记的还有 `docs/guides/*.docx` 与 3 份开题/调研文档（共 6 个文件，疑为本地保留材料有意设置，未改动）。
- 新增未跟踪：`frontend/src/utils/auditReason.ts`、`frontend/src/utils/__tests__/auditReason.test.ts`、`docs/evidence/aud05/`、`docs/evidence/ui-audit/`（含 `after-phase1`、`after-phase2`、`recheck/`）。
- 遗留调试物（未跟踪）：`tests/e2e/_debug_pagination.mjs`、`tests/e2e/docs/evidence/food-pagination-debug.png`（并行会话产出，位置异常，建议清理或归档）。
- 忽略但占位的本地产物：根目录 `task*.log`、`frontend/build.log|test.log|typecheck.log`、`backend/*.log`、`frontend/.tmp-build/`、`frontend/.tmp-vite/`、`frontend/dist/`、`.runtime/`（均在 `.gitignore` 内，未清理）。
- 静态扫描：`.vue/.ts` 无 emoji 图标；无业务硬编码色值（仅打印样式黑白与 `var()` 兜底）；`main.css` 令牌完整。
- 最终状态验证（23:54，工作目录 `frontend`）：`npm run typecheck` 退出码 0；`npm test -- --run` **26 文件 / 108 项全部通过**；`npm run build` 成功（2408 模块，12.74s）。未运行后端测试、E2E、性能基准、真实模型（本轮未改后端/数据库）。
- 过程备注：23:46 一次 `npm run build` 报 `AdminAudit.vue:230 Element is missing end tag`，原因是并行会话正在写入该文件（mtime 23:46:25），文件写完后重跑 `vite build` 通过，非代码缺陷。
