# 全系统 UI 巡检与分阶段整改证据（2026-12-26）

## 巡检（第一阶段前，23:12）

- 方式：无头 Edge（Playwright Core），1440×900 视口，`admin`/`teacher1`/`student_a` 三角色遍历 29 条路由，逐页测量 `scrollHeight` 并整页截图；无 `pageerror`。指标见 `metrics.json`。
- 整改前截图：本目录 `admin-*.png`、`teacher-*.png`、`student-*.png`（`after-phase1/` 为整改后对照）。

### 巡检结论（页面高度，单位：视口/900px）

| 页面 | 整改前 | 整改后 | 问题与处理 |
| --- | --- | --- | --- |
| `/admin/audit` 审计日志 | **27.8** | **2.3** | 整表渲染无分页 → 客户端分页（20/页） |
| `/student/growth/meals` 饮食营养参考 | **10.1** | **2.2** | 外出就餐食物卡片全量渲染 → 卡片分页（8/页） |
| `/admin/growth/foods` 食物营养库 | **6.2** | **1.7** | 整表渲染无分页 → 客户端分页（10/页） |
| `/admin/ext/model-console` 模型控制台 | **3.6** | **1.0** | 面板纵向堆叠 → el-tabs 四页签（渠道/路由/灰度开关/占位图与日志） |
| `/student` 学生首页 | 3.0 | 3.0 | 信息密度可优化，二期评估 |
| `/admin/analytics` 统计分析 | 2.1 | 2.1 | 图表页，可接受 |
| 教师端 6 页 | 1.0～1.1 | — | 隐私空态/精简布局，正常 |
| 其余页面 | ≤2.3 | — | 可接受 |
| 壳层顶栏 390px | OVERLAP | **OK** | 面包屑/用户名省略与收缩修复（`AppLayout.vue`） |

## 第二阶段整改（23:27～23:55，经用户确认 A～F 清单后实施）

- 前置巡检：768px 补充巡检 17 条路由，无页面横向滚动、表格内部滚动为 0，响应式专项取消。
- 结果（`after-phase2/` 含截图与 `metrics.json`，1440×900）：

| 页面 | 二期前 | 二期后 | 处理 |
| --- | --- | --- | --- |
| `/student` 学生首页 | 3.0 | **2.3**（目标 2.2 未达，差 0.1） | 成绩下钻双页签（拆解/报告），等级带入首屏页签；hero/批次卡收紧 |
| `/student/growth/reviews` 每周复盘 | 2.3 | **1.8** 达标 | 事实卡片 5 列自适应；课次/复测对比/历史周报三页签 |
| `/student/ext/venues` 附近运动场所 | 2.2 | **1.4** 达标 | 场馆卡片分页（6/9/12）；筛选面板收紧 |
| `/student/ext/report` 分层报告 | 1.9 | **1.9**（轻量收纳，内容型页面） | AI 溯源 3 列、行距与内距收紧 |
| `/admin/analytics` 全校分析 | 2.1 | **1.6** 达标 | 治理两卡并排；口径说明折叠（打印自动展开）；空态 compact |
| `/admin/ext/model-console` | 1.0 | 1.0 | F 项复测通过，无需改码 |

- 验证：typecheck / Vitest（**26 文件 108 项**，含会话间隙新增的 `auditReason.test.ts` 5 项）/ build 三轮全绿（`docs/progress.md` §57）。

## 整改后截图

`after-phase1/`：`admin-admin_audit.png`、`admin-admin_growth_foods.png`、`admin-admin_ext_model-console.png`（页签布局）、`student-student_growth_meals.png`、`topbar-w390.png`、`metrics.json`。
`after-phase2/`：二期 6 页整改后整页截图与 `metrics.json`。

## 第三阶段微调：审计页二次压缩 + 全量复测（2026-12-26 23:56～）

- 审计页二次压缩（`frontend/src/views/admin/AdminAudit.vue`）：默认每页 20→10（可 10/20/50/100）；操作人列改单行（姓名 + 登录名内联）；动作列保留 chip 并以原生 `title` 悬浮显示原始动作码（去掉 mono 副行）；「说明 / 原因」列改「文本 + 详情链接」同行网格。效果 **2.3→1.0 屏**（整页 900px 恰好一屏，无内滚），见 `after-phase3/admin-admin_audit.png`。
- 全量复测：新增可复用测量脚本 `tests/e2e/_ui_metrics.mjs`（三角色 29 路由，1440×900，读 `scrollHeight`/内部竖向滚动计数，可选整页截图）。`after-phase3/` 存全部 29 张整页截图与 `metrics.json`。
- 复测后剩余 >1.5 屏页面：`/student` 2.4（内容下限）、`/student/growth/meals` 2.2、`/student/history` 1.9、`/student/growth/profile` 1.9、`/student/ext/report` 1.9（合规展示下限）、`/admin/growth/foods` 1.7、`/admin/analytics` 1.6、`/admin` 1.6、`/student/growth/plan` 1.5；表格内部竖向滚动均为 0。三期候选清单见 `docs/progress.md` §59。

### 三期 B/C/D 实施（2026-12-27 00:06～00:16，经用户确认范围后）

| 页面 | 前 | 后 | 处理 |
| --- | --- | --- | --- |
| `/student/history` 历史成绩与对比 | 1.9 | **1.0** 达标 | 「成绩对比 / 可比趋势 / 全部记录」三页签；对比选择器常驻页签上方；页签急渲染不影响既有 3 项测试断言 |
| `/student/growth/meals` 饮食营养参考 | 2.2 | **1.8** 达标 | 外出就餐默认 6/页（可 6/12/24）+ 卡片内距/行距收紧 |
| `/student/growth/profile` 体质画像 | 1.9 | **1.6**（目标 1.5 未达，差 0.1：合规说明文字与维度卡内容为下限） | 批次选择器并入摘要卡右侧；「身体形态」并入 优势/薄弱/身体形态 三列；变化对比表 `size="small"`；维度卡与排名列表内距收紧；1240px 断点降两列 |

- 复测后剩余 >1.5 屏：`/student` 2.4（内容下限，不动）、`/student/ext/report` 1.9（合规展示下限）、`/student/growth/reviews` 1.8（二期已达标）、`/admin/growth/foods` 1.7（并发会话处理中）、`/admin/analytics` 1.6（二期已达标）、`/student/growth/profile` 1.6（本轮）。
- 验证（工作目录 `frontend`，TEMP/TMP/TMPDIR 指向 `frontend/.tmp-build`）：`npm run typecheck` 退出码 0（0 错误）；`npm test -- --run` 退出码 0（**27 文件 115 项全部通过**——基线由 26/108 变为 27/115，系并发会话 00:07～00:10 扩充 `format.test.ts`/`growth.test.ts`/`auditReason.test.ts`，本轮未新增测试）；`npm run build` 退出码 0（Vite 6 构建成功 10.99s，输出 `--outDir .tmp-build-p3c`）。`dist/`（105 文件）清空与临时目录清理仍被沙箱安全删除限制拦截，未绕过。

## 功能补齐批次交付后巡检（2026-12-27，见 `after-features/`）

- EXAM-04/05/07、AUD-10、R10、AUD-08 交付后：`_qa_scan.mjs` 三角色 33 路由 × 2 视口（1440/390）共 66 次测量，横向溢出 **0**、真实 JS 异常 **0**（66 条 401 为登录 bootstrap 预期网络日志）。新页 `/admin/overview` 1.07/1.23 屏、`/notifications` 全部 1.0 屏。指标与截图见 `after-features/metrics.json`、`after-features/README.md`。

## 边界

- 分页均为客户端分页：审计页数据源仍为最近 300 条、食物库与场馆列表仍为全量列表（后端分页参数未改）；如需服务端分页另立任务。
- 页签内容 Element Plus 默认急渲染，DOM 断言与无障碍数据表不受影响；`口径说明` 打印时自动展开后再打印。
- 未改后端、迁移、数据库、路由与其他页面；未运行 E2E/性能/真实模型。
- 验证：一期 `docs/progress.md` §56（25 文件 103 项）；二期 §57（26 文件 108 项）。
