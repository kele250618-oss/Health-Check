# 全链路阶段 D2：三角色页面与扩展 / FR-06 模块只读遍历结果

- 运行时间：2026/12/28 03:00:14（Asia/Shanghai；startedAt=2026-12-27T19:00:14.082Z）
- 前端地址：http://127.0.0.1:5173
- 浏览器：C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe（无头，视口 1440×1000）
- 输出目录：C:\Users\ASUS\Desktop\Health Check\docs\evidence\full-chain-20261227\team\current-v20-d2
- 结果：❌ 存在失败或致命错误；通过 48 / 未启用-未验证 0 / 失败 13（共 61 项）
- 只读声明：本脚本未提交表单、未保存/启用/发布/导入、未下载 CSV/PNG、未标记通知已读、未改密、未生成 AI/周报/打卡/确认计划；未修改旧 E2E 脚本、业务源码与旧证据目录。

## 1. 环境与功能开关探测

- GROWTH_ENABLED：已启用（true）；综合提升平台扩展已启用（GROWTH_ENABLED=true），原有体测功能保持可用。
- EXT_V2_ENABLED：已启用（true）
- 高德 Web Key（模型控制台回显）：未配置（仅缓存降级）；扩展模型渠道 2 个
- 管理员探测：批次 2 个；规则版本 3 个；GB_2014 规则 ID=2；选中教学批次 #2
- teacher1 探测：授权班级 1 个；批次 2 个；选中批次 #2（2025-2026 学年春季学期模拟体测（历史对照））；测试 2 条
- teacher2 探测：授权班级 0 个；批次 0 个（预期 0/空）
- student_a 探测：已发布成绩 2 条；hasPublishedTest=true；授权=PROFILE=ACTIVE、TRAINING=ACTIVE、NUTRITION=ACTIVE、LOCATION=ACTIVE；模型路由=未配置可用模型（将回退本地模板 / 本地成分表）

## 2. 逐角色逐入口结果

### 管理员（admin）

| # | 类型 | 入口 / 路由 | 结果 | 状态 / 备注 | 截图 |
| --- | --- | --- | --- | --- | --- |
| 1 | 页面 | 侧栏菜单项与角色工作区<br>`/admin` | ✅ 通过 | 菜单 15 项与 AppLayout 一致 |  |
| 2 | 页面 | 系统治理台<br>`/admin` | ✅ 通过 | 规则版本行 3 个；含 GB_2014 与 DEMO_2024 | 03-admin-home.png |
| 3 | 页面 | 统计分析与可视化（DEMO/GB、抑制/禁用导出）<br>`/admin/analytics` | ❌ 失败 | 错误：locator.click: Timeout 15000ms exceeded. Call log: [2m  - waiting for locator('.el-select-dropdown:visible').last().locator('.el-select-dropdown__item').filter({ hasText: 'GB_2014' }).first()[22m [2m    - locator resolved to <li role="option" data-v-61fdfc72="" id="el-id-8608-59" aria-selecte… | 04-admin-analytics-default.png<br>05-FAIL-ADMIN-admin-analytics.png |
| 4 | 页面 | 账号管理（列表/分页/批量导入入口）<br>`/admin/users` | ✅ 通过 | 账号行 11 个；分页与批量导入弹层可达（未预检/未写库） | 06-admin-users-import-dialog.png<br>07-admin-users.png |
| 5 | 页面 | 班级与授权<br>`/admin/classes` | ✅ 通过 | 班级档案、学生/教师授权名单与加入学生弹层可达（未写库） | 08-admin-classes-add-dialog.png<br>09-admin-classes.png |
| 6 | 页面 | 项目字典<br>`/admin/items` | ✅ 通过 | 项目行 10 个；口径与约束弹层可达 | 10-admin-items-constraint-dialog.png<br>11-admin-items.png |
| 7 | 页面 | 评分规则版本（GB_2014 展示/校验提示）<br>`/admin/rules` | ✅ 通过 | GB_2014（1004 条区间/8 分组）与 DEMO_2024 展示；校验约束弹层可达 | 12-admin-rules-constraint-dialog.png<br>13-admin-rules.png |
| 8 | 页面 | GB_2014 规则详情（只读/校验提示）<br>`/admin/rules/2` | ✅ 通过 | 规则 #2 只读；启用前校验提示与 1004 条区间已展示 | 14-admin-rule-gb.png |
| 9 | 页面 | 新建评分规则草稿页（只读打开）<br>`/admin/rules/new` | ❌ 失败 | 草稿页字段/校验入口可达（未保存、未启用）；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 15-admin-rule-new.png<br>16-FAIL-ADMIN-admin-rule-new.png |
| 10 | 页面 | 审计日志（列表/筛选/详情抽屉）<br>`/admin/audit` | ✅ 通过 | 审计行 10 个；详情抽屉可达 | 17-admin-audit-drawer.png<br>18-admin-audit.png |
| 11 | 页面 | 系统公告（新建/编辑/发布/撤回入口，只读）<br>`/admin/announcements` | ✅ 通过 | 暂无系统公告（空态；未新建/未发布/未撤回）；只核对公告列表/入口，不点击「新建公告」「发布」「撤回」「编辑」，不触发 SYSTEM 通知群发。 | 19-admin-announcements.png |
| 12 | 页面 | 免测与批次总览（国标样例导出入口）<br>`/admin/overview` | ❌ 失败 | 免测/批次列表与国标样例导出弹层可达（未下载 CSV，下载由 D1 验证）；错误：console: Failed to load resource: the server responded with a status of 404 (Not Found) @ http://127.0.0.1:5173/api/v1/analytics/admin/teacher-workload；API: 404 GET /api/v1/analytics/admin/teacher-workload | 20-admin-overview-export-dialog.png<br>21-admin-overview.png<br>22-FAIL-ADMIN-admin-overview.png |
| 13 | 页面 | 训练模板录入<br>`/admin/growth/templates` | ✅ 通过 | 模板行 10 个（只读） | 23-admin-growth-templates.png |
| 14 | 页面 | 食堂菜品与供应<br>`/admin/growth/canteen` | ✅ 通过 | 供应行 6 个（只读）；菜品行 16 个 | 24-admin-growth-canteen.png |
| 15 | 页面 | 食物营养库<br>`/admin/growth/foods` | ✅ 通过 | 首屏食物行 5 个；分页与检索/新增入口可达（未触发大模型检索）；「大模型检索」只校验入口可见，未点击（避免真实外部模型调用）。 | 25-admin-growth-foods.png |
| 16 | 页面 | 扩展模型控制台与灰度开关<br>`/admin/ext/model-console` | ✅ 通过 | 渠道行 17 个；高德 未配置（降级提示）；渠道/路由/灰度/占位图四页签可达（未探测/未切换） | 26-admin-ext-console-flags.png<br>27-admin-ext-console-logs.png |
| 17 | 页面 | 体测教学视角（管理员）<br>`/teacher` | ✅ 通过 | 批次 2 个；标题「系统管理员，今天从哪一批开始登记？」 | 28-admin-teacher-home.png |
| 18 | 页面 | 批次工作台（管理员教学视角）<br>`/teacher/batches/2` | ❌ 失败 | 批次 #2「2025-2026 学年春季学期模拟体测（历史对照）」可达；录入/导入/评分报告/免测入口只读核对；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 29-admin-teacher-batch.png<br>30-FAIL-ADMIN-admin-teacher-batch.png |
| 19 | 页面 | 班级/批次分析（管理员教学视角，FR-06）<br>`/teacher/batches/2/analytics` | ❌ 失败 | 小样本抑制：KPI/图表隐藏、导出禁用、无学生个人明细；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream；教师分析页查看会写入 ANALYTICS_BATCH_VIEW 审计（系统既有留痕）。 | 31-admin-teacher-analytics.png<br>32-FAIL-ADMIN-admin-teacher-analytics.png |
| 20 | 页面 | 班级成长汇总（治理视角）<br>`/teacher/growth/class` | ✅ 通过 | 班级成长汇总指标可见（不含个人明细） | 33-admin-growth-class.png |
| 21 | 页面 | 通知公告弹层 → 通知中心<br>`/notifications` | ❌ 失败 | 公告弹层 0 条（未标记已读）；通知中心可达；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 34-admin-notification-panel.png<br>35-admin-notifications.png<br>36-FAIL-ADMIN-admin-notifications.… |
| 22 | 页面 | 个人中心（账户菜单入口）<br>`/account` | ✅ 通过 | 账号信息与显示名/改密表单只读核对（未保存、未改密）；通过顶栏账户菜单点击「个人中心」进入 /account（未点击切换账号/退出登录）。 | 37-admin-account.png |
| 23 | 检查 | 菜单逐项点击覆盖<br>`侧栏菜单` | ✅ 通过 | 全部 15 项菜单入口已点击进入 |  |

### 教师（teacher1 + teacher2）

| # | 类型 | 入口 / 路由 | 结果 | 状态 / 备注 | 截图 |
| --- | --- | --- | --- | --- | --- |
| 1 | 检查 | 教师访问管理端 → 403 权限页<br>`/teacher` | ❌ 失败 | 教师访问 /admin/users 被拦截至 /forbidden，返回首页恢复 /teacher；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 38-FAIL-TEACHER-auth-guard-teacher.png |
| 2 | 页面 | 侧栏菜单项与角色工作区<br>`/teacher` | ✅ 通过 | 菜单 6 项与 AppLayout 一致 |  |
| 3 | 页面 | 教师首页（所授班级/批次）<br>`/teacher` | ✅ 通过 | 授权班级 1 个；批次 2 个；标题「王老师，今天从哪一批开始登记？」 | 39-teacher-home.png |
| 4 | 页面 | 计划调整审核<br>`/teacher/growth/adjustments` | ✅ 通过 | 待审核队列为空（空态；只读核对） | 40-teacher-growth-adjustments.png |
| 5 | 页面 | 周报解释复核<br>`/teacher/growth/reviews` | ✅ 通过 | 待复核队列为空（空态；只读核对） | 41-teacher-growth-reviews.png |
| 6 | 页面 | 班级成长汇总<br>`/teacher/growth/class` | ✅ 通过 | 小样本抑制：整班汇总隐藏（教师视角） | 42-teacher-growth-class.png |
| 7 | 页面 | 训练模板审核与下架<br>`/teacher/growth/templates` | ✅ 通过 | 全部状态模板 10 个（未审核/未下架） | 43-teacher-growth-templates.png |
| 8 | 页面 | 训练处方复核<br>`/teacher/ext/prescriptions` | ✅ 通过 | 当前筛选条件下没有处方（空态；未复核） | 44-teacher-ext-prescriptions.png |
| 9 | 页面 | 批次工作台（名单/录入/导入/免测入口）<br>`/teacher/batches/2` | ❌ 失败 | 批次 #2「2025-2026 学年春季学期模拟体测（历史对照）」：名单/逐条录入/CSV 导入/免测审核页签与评分详情入口可达（未写入）；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 45-teacher-batch-entry-tab.png<br>46-teacher-batch-import-tab.png<br>47-teacher-batch.png<br>48-FAI… |
| 10 | 页面 | 评分与复核详情（从批次名单进入）<br>`/teacher/tests/1` | ❌ 失败 | 点击名单入口进入 /teacher/tests/1（按钮点击）；评分拆解/报告预览/复核发布流程只读核对；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 49-teacher-test.png<br>50-FAIL-TEACHER-teacher-test.png |
| 11 | 页面 | 班级/批次分析（小样本抑制/禁用导出）<br>`/teacher/batches/2/analytics` | ❌ 失败 | 小样本抑制：KPI/图表隐藏、导出禁用、无学生个人明细；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream；教师分析页查看会写入 ANALYTICS_* 审计（系统既有留痕）；未触发 CSV/PNG 下载。 | 51-teacher-batch-analytics.png<br>52-FAIL-TEACHER-teacher-batch-analytics.png |
| 12 | 页面 | 通知公告弹层 → 通知中心<br>`/notifications` | ❌ 失败 | 公告弹层 0 条（未标记已读）；通知中心可达；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 53-teacher-notification-panel.png<br>54-teacher-notifications.png<br>55-FAIL-TEACHER-teacher-notifi… |
| 13 | 页面 | 个人中心（账户菜单入口）<br>`/account` | ✅ 通过 | 账号信息与显示名/改密表单只读核对（未保存、未改密）；通过顶栏账户菜单点击「个人中心」进入 /account（未点击切换账号/退出登录）。 | 56-teacher-account.png |
| 14 | 检查 | 菜单逐项点击覆盖<br>`侧栏菜单` | ✅ 通过 | 全部 6 项菜单入口已点击进入 |  |
| 15 | 页面 | 侧栏菜单项与角色工作区<br>`/teacher` | ✅ 通过 | 未授权教师菜单 6 项与 AppLayout 一致 |  |
| 16 | 页面 | 未授权教师首页（0 班级/0 批次空态）<br>`/teacher` | ✅ 通过 | 0 班级/0 批次空态；标题「李老师（未授权演示），今天从哪一批开始登记？」 | 57-teacher2-home.png |
| 17 | 页面 | 未授权教师访问批次（403 态，不泄露数据）<br>`/teacher/batches/2` | ✅ 通过 | 批次 #2 返回 403 错误态，未泄露学生/批次明细 | 58-teacher2-batch-forbidden.png |
| 18 | 页面 | 未授权教师访问班级分析（403 态，导出禁用）<br>`/teacher/batches/2/analytics` | ✅ 通过 | 批次 #2 分析页返回 403 错误态；导出禁用、无个人明细 | 59-teacher2-analytics-forbidden.png |

### 学生（student_a）

| # | 类型 | 入口 / 路由 | 结果 | 状态 / 备注 | 截图 |
| --- | --- | --- | --- | --- | --- |
| 1 | 检查 | 学生访问管理端 → 403 权限页<br>`/student` | ❌ 失败 | 学生访问 /admin/users 被拦截至 /forbidden，返回首页恢复 /student；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 60-FAIL-STUDENT-auth-guard-student.png |
| 2 | 页面 | 侧栏菜单项与角色工作区<br>`/student` | ✅ 通过 | 菜单 12 项与 AppLayout 一致 |  |
| 3 | 页面 | 我的体质档案（分数/等级带/报告入口）<br>`/student` | ✅ 通过 | 最新总分 86.0分；2 条已发布记录；报告入口可达（固定模板报告；未触发生成）；阅读解读报告仅切换页签展示既有报告；未调用模型生成接口。 | 61-student-home.png<br>62-student-home-report.png |
| 4 | 页面 | 历史成绩与对比（详情抽屉/可比趋势）<br>`/student/history` | ✅ 通过 | 已发布记录 2 条；状态「可直接比较 两次测试的项目定义、分组与评分规则版本一致，可进行趋势对比。」；详情抽屉（含趋势）与可比趋势页签可达；详情抽屉/趋势均为只读 GET；未切换基准记录、未写库。 | 63-student-history.png<br>64-student-history-detail.png<br>65-student-history-trend.png |
| 5 | 页面 | 综合提升工作台<br>`/student/growth` | ✅ 通过 | 工作台可达；本周暂无计划（空态）；授权/画像/饮食/周报入口可见 | 66-student-growth-overview.png |
| 6 | 页面 | 综合提升授权设置（分用途）<br>`/student/growth/consents` | ✅ 通过 | 4 项分用途卡片；当前 ACTIVE 4 项（PROFILE=ACTIVE、TRAINING=ACTIVE、NUTRITION=ACTIVE、LOCATION=ACTIVE）；未点击授权/撤回 | 67-student-growth-consents.png |
| 7 | 页面 | 体质画像与情景模拟<br>`/student/growth/profile` | ✅ 通过 | 画像维度卡 5 个；已测/未测与情景模拟入口可达（未执行模拟）；情景模拟只校验「计算情景分数」入口，未点击（避免 POST 模拟请求）。 | 68-student-growth-profile.png |
| 8 | 页面 | 训练计划与打卡<br>`/student/growth/plan` | ✅ 通过 | 本周暂无计划：预览表单可达（未预览/未确认） | 69-student-growth-plan.png |
| 9 | 页面 | 饮食营养参考（外出就餐/自由查询/食堂选餐）<br>`/student/growth/meals` | ✅ 通过 | 外出就餐（食物卡 6 个）、自由查询（模型路由只读栏：未配置可用模型（将回退本地模板 / 本地成分表））、食堂选餐（无可行搭配（空/约束态））三场景可达；未输入/未记录/未换菜；未点击「查询营养成分」/「加入这一餐」/「记录这餐」/「锁定两道换一道」，避免模型调用与写库。 | 70-student-growth-meals-outside.png<br>71-student-growth-meals-lookup.png<br>72-student-growth-meal… |
| 10 | 页面 | 每周复盘周报<br>`/student/growth/reviews` | ✅ 通过 | 本周无训练计划（NO_PLAN_FOR_WEEK 业务态；未生成周报）；跨周/无计划为业务空态（HTTP 409），未视作页面失败。 | 73-student-growth-reviews-noplan.png |
| 11 | 页面 | 体测报告分层解读（含 F7 综合素质）<br>`/student/ext/report` | ✅ 通过 | 实测/规则/AI 三层只读展示（尚未生成 AI 参考解读）；F7 尚未生成；未点击生成/导出/打印；仅读取既有分层报告与 F7 评价；未触发 explain/quality/导出/打印（避免真实模型与下载）。 | 74-student-ext-report.png |
| 12 | 页面 | 健康筛查与训练指南<br>`/student/ext/training` | ✅ 通过 | 已有训练指南 8 条（只读核对；未生成/未提交复核）；未点击「生成训练指南草案」/「提交教师复核」（避免模型调用与写库）。 | 75-student-ext-training.png |
| 13 | 页面 | 营养参考搭配<br>`/student/ext/nutrition` | ✅ 通过 | 尚无营养参考记录（空态；未生成）；未点击「计算参考区间并生成搭配」（避免模型调用与写库）。 | 76-student-ext-nutrition.png |
| 14 | 页面 | 附近运动场所（高德/缓存/授权门控）<br>`/student/ext/venues` | ✅ 通过 | LOCATION 已授权；数据来源=缓存数据（降级）；场所卡 5 个；降级/占位提示可见 | 77-student-ext-venues.png |
| 15 | 页面 | 通知公告弹层/公告详情 → 通知中心<br>`/notifications` | ❌ 失败 | 公告弹层 2 条；公告详情可达（未自动标已读、未手动标记已读）；通知列表 4 行（未点击单条/全部已读）；错误：console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream；未点击单条通知、未点击「全部已读」/「标记未读」，不改变已读状态。 | 78-student-notification-panel.png<br>79-student-notification-detail.png<br>80-student-notifications… |
| 16 | 页面 | 个人中心（账户菜单入口）<br>`/account` | ✅ 通过 | 账号信息与显示名/改密表单只读核对（未保存、未改密）；通过顶栏账户菜单点击「个人中心」进入 /account（未点击切换账号/退出登录）。 | 82-student-account.png |
| 17 | 检查 | 菜单逐项点击覆盖<br>`侧栏菜单` | ✅ 通过 | 全部 12 项菜单入口已点击进入 |  |

## 4. 预期 API 4xx（未启用 / 未授权 / 业务空态 / 越权校验）

| 状态/方法/路径 | 原因 | 次数 |
| --- | --- | --- |
| `401 GET /api/v1/me` | 未登录探测 /me 返回 401（预期） | 2 |
| `403 GET /api/v1/analytics/teacher/batches/2` | teacher2 未授权批次/班级访问（403 预期） | 1 |
| `403 GET /api/v1/batches/2/roster` | teacher2 未授权批次/班级访问（403 预期） | 1 |
| `403 GET /api/v1/batches/2` | teacher2 未授权批次/班级访问（403 预期） | 1 |
| `403 GET /api/v1/notifications/stream` | teacher2 未授权批次/班级访问（403 预期） | 2 |
| `409 GET /api/v1/growth/me/reviews` | 本周无训练计划（NO_PLAN_FOR_WEEK，预期业务态） | 1 |

## 5. 未预期错误与失败项

### 失败项
| 角色 | 入口 / 路由 | 断言 / 错误 | 截图 |
| --- | --- | --- | --- |
| ADMIN | 统计分析与可视化（DEMO/GB、抑制/禁用导出）<br>`/admin/analytics` | locator.click: Timeout 15000ms exceeded. Call log: [2m  - waiting for locator('.el-select-dropdown:visible').last().locator('.el-select-dropdown__item').filter({ hasText: 'GB_2014' }).first()[22m [2m    - locator resolved to <li role="option" data-v-61fdfc72="" id="el-id-8608-59" aria-selected="false" class="el-select-dropdown__item">…</li>[22m [2m  - … | 04-admin-analytics-default.png<br>05-FAIL-ADMIN-admin-analytics.png |
| ADMIN | 新建评分规则草稿页（只读打开）<br>`/admin/rules/new` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 15-admin-rule-new.png<br>16-FAIL-ADMIN-admin-rule-new.png |
| ADMIN | 免测与批次总览（国标样例导出入口）<br>`/admin/overview` | console: Failed to load resource: the server responded with a status of 404 (Not Found) @ http://127.0.0.1:5173/api/v1/analytics/admin/teacher-workload；API: 404 GET /api/v1/analytics/admin/teacher-workload | 20-admin-overview-export-dialog.png<br>21-admin-overview.png<br>22-FAIL-ADMIN-admin-overview.png |
| ADMIN | 批次工作台（管理员教学视角）<br>`/teacher/batches/2` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 29-admin-teacher-batch.png<br>30-FAIL-ADMIN-admin-teacher-batch.png |
| ADMIN | 班级/批次分析（管理员教学视角，FR-06）<br>`/teacher/batches/2/analytics` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 31-admin-teacher-analytics.png<br>32-FAIL-ADMIN-admin-teacher-analytics.png |
| ADMIN | 通知公告弹层 → 通知中心<br>`/notifications` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 34-admin-notification-panel.png<br>35-admin-notifications.png<br>36-FAIL-ADMIN-admin-notifications.… |
| TEACHER | 教师访问管理端 → 403 权限页<br>`/teacher` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 38-FAIL-TEACHER-auth-guard-teacher.png |
| TEACHER | 批次工作台（名单/录入/导入/免测入口）<br>`/teacher/batches/2` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 45-teacher-batch-entry-tab.png<br>46-teacher-batch-import-tab.png<br>47-teacher-batch.png<br>48-FAI… |
| TEACHER | 评分与复核详情（从批次名单进入）<br>`/teacher/tests/1` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 49-teacher-test.png<br>50-FAIL-TEACHER-teacher-test.png |
| TEACHER | 班级/批次分析（小样本抑制/禁用导出）<br>`/teacher/batches/2/analytics` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 51-teacher-batch-analytics.png<br>52-FAIL-TEACHER-teacher-batch-analytics.png |
| TEACHER | 通知公告弹层 → 通知中心<br>`/notifications` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 53-teacher-notification-panel.png<br>54-teacher-notifications.png<br>55-FAIL-TEACHER-teacher-notifi… |
| STUDENT | 学生访问管理端 → 403 权限页<br>`/student` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 60-FAIL-STUDENT-auth-guard-student.png |
| STUDENT | 通知公告弹层/公告详情 → 通知中心<br>`/notifications` | console: Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream；API: 403 GET /api/v1/notifications/stream | 78-student-notification-panel.png<br>79-student-notification-detail.png<br>80-student-notifications… |

### 未预期页面 / 控制台 / 网络错误
- [ADMIN/admin-rule-new] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-rule-new] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-overview] console：Failed to load resource: the server responded with a status of 404 (Not Found) @ http://127.0.0.1:5173/api/v1/analytics/admin/teacher-workload
- [ADMIN/admin-overview] console：Failed to load resource: the server responded with a status of 404 (Not Found) @ http://127.0.0.1:5173/api/v1/analytics/admin/teacher-workload
- [ADMIN/admin-teacher-batch] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-teacher-batch] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-teacher-analytics] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-teacher-analytics] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-notifications] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-notifications] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/auth-guard-teacher] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/auth-guard-teacher] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-batch] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-batch] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-test] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-test] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-batch-analytics] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-batch-analytics] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-notifications] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [TEACHER/teacher-notifications] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [STUDENT/auth-guard-student] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [STUDENT/auth-guard-student] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [STUDENT/student-notifications] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [STUDENT/student-notifications] console：Failed to load resource: the server responded with a status of 403 (Forbidden) @ http://127.0.0.1:5173/api/v1/notifications/stream
- [ADMIN/admin-rule-new] API 403 GET /api/v1/notifications/stream
- [ADMIN/admin-rule-new] API 403 GET /api/v1/notifications/stream
- [ADMIN/admin-overview] API 404 GET /api/v1/analytics/admin/teacher-workload
- [ADMIN/admin-overview] API 404 GET /api/v1/analytics/admin/teacher-workload
- [ADMIN/admin-teacher-batch] API 403 GET /api/v1/notifications/stream
- [ADMIN/admin-teacher-batch] API 403 GET /api/v1/notifications/stream
- [ADMIN/admin-teacher-analytics] API 403 GET /api/v1/notifications/stream
- [ADMIN/admin-teacher-analytics] API 403 GET /api/v1/notifications/stream
- [ADMIN/admin-notifications] API 403 GET /api/v1/notifications/stream
- [ADMIN/admin-notifications] API 403 GET /api/v1/notifications/stream
- [TEACHER/auth-guard-teacher] API 403 GET /api/v1/notifications/stream
- [TEACHER/auth-guard-teacher] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-batch] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-batch] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-test] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-test] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-batch-analytics] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-batch-analytics] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-notifications] API 403 GET /api/v1/notifications/stream
- [TEACHER/teacher-notifications] API 403 GET /api/v1/notifications/stream
- [STUDENT/auth-guard-student] API 403 GET /api/v1/notifications/stream
- [STUDENT/auth-guard-student] API 403 GET /api/v1/notifications/stream
- [STUDENT/student-notifications] API 403 GET /api/v1/notifications/stream
- [STUDENT/student-notifications] API 403 GET /api/v1/notifications/stream

## 6. 只读边界、数据残留与未覆盖项

- 数据残留（系统既有审计，不是本脚本业务写入）：登录 `LOGIN`；管理员/教师查看分析页的 `ANALYTICS_OVERVIEW_VIEW` / `ANALYTICS_SMALL_SAMPLE_VIEW` / `ANALYTICS_BATCH_VIEW`；班级成长汇总小样本查看审计；打开页面触发的只读 GET 不写业务表。
- 本脚本不修改：旧 E2E 脚本（browser_flow / growth_flow / aud_flow / aud03_local / analytics_flow）、业务源码、迁移、旧证据目录（`docs/evidence/` 根、`aud-e2e`、`aud03-local`、`analytics`、`ui-audit` 等）；本脚本全部输出仅写本目录。
- 未覆盖（由 D1 `fullchain_auth_flow.mjs` 负责）：401 会话失效、退出登录、顶栏「切换账号」及 `/login?switched=1`、V15 `account_credential_version`/`SESSION_REVOKED` 的改密后旧会话失效、个人中心显示名/改密真实提交、通知单条/全部已读写入、账号 CSV 预检/确认导入写库、国标样例 CSV/PNG 真实下载与文件名、打印。
- 00:10～00:19 未提交 UI 适配：顶栏账户菜单（`.topbar__account-trigger` + `#account-menu` → 个人中心/切换账号/退出登录；本脚本仅点击「个人中心」）、`/admin/announcements` 系统公告（00:19 新增菜单/路由；本脚本只读核对列表与新建入口，不点击发布/撤回/编辑，不触发 SYSTEM 通知群发）、`/account` 新文案（改密成功后其他会话失效）。
- 执行前必须确认 18080 为**当前工作区重建后的 jar**（含 V15 `account_credential_version`、账户菜单、`/admin/announcements` 与 `/api/v1/admin/announcements`）；旧 jar 会导致系统公告 404、账户菜单/改密文案不一致，不能据此判定当前工作区失败。
- 未覆盖（外部依赖/环境边界）：不调用真实外部模型（分层报告/训练指南/营养/F7 的生成、周报生成、食物大模型检索均只验证入口或既有只读结果，不触发 POST）；高德场景仅在 LOCATION 已授权时验证真实/降级返回；LOCATION 未授权或未配置 Key 时仅验证清晰门控/占位提示，不声称实景数据可用；不验证真实短信/微信/邮件通知（系统未启用）。
- 未覆盖（数据态边界）：分析页非抑制态（有效样本 ≥5）的数据表、逐图 PNG 导出、CSV 下载与打印在本脚本中分支验证；当前 seed/演示数据通常为小样本抑制，完整 5 人夹具由 C2 `analytics_flow.mjs` 覆盖；本脚本不重建数据、不造数。
- 未覆盖（非 D2 范围）：390px 移动端布局、键盘全程/读屏/200% 缩放/物理打印/跨浏览器（A17 边界）、性能基准、真实模型双评（RES-01/02）、决策门控项（EXAM-06/AI-01/AI-07/EXAM-01/AI-09/AUD-06 边界/FR-06 R08-R09）。
- 菜单可达性：admin/teacher1/student_a 逐项点击侧栏全部菜单并校验 URL 与高亮；teacher2 仅验证菜单存在 + 首页空态 + 未授权批次/分析 403 态（其菜单逐项点击由 teacher1 覆盖）。
- 路由与 UI 选择器基于 2026-12-28 00:0x（Asia/Shanghai）只读核对源码；若执行前 UI 再有改动，先核对并适配脚本（不改页面代码）。

## 7. 截图与日志索引

- 截图 82 张：见本目录 `*.png`（命名 `NN-<key>.png`，失败态为 `FAIL-*.png`）。
- `result.json`：机器可读结果（元数据、开关、逐项结果、预期/未预期错误、截图清单）。
- `console-errors.log`：未预期 console / pageerror / 请求失败明细。
- `api-errors.log`：全部 API ≥400 明细（含预期 4xx 与原因）。

> 结论口径：只有实际执行结果才有效；`∅ 未启用/未验证` 表示模块未启用或授权/数据态未满足，已核对页面可达与明确提示，不声称已验证其真实功能；`小样本抑制`、`本周无计划`、`未授权` 属预期业务态，不计为失败。
