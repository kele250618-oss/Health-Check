# 全站页面说明统一为 PageHelpTip（2026-12-29）

延续 2026-12-29 21:33 的“CSV 导入说明改为统一页面说明帮助入口”，本轮检查并处理其余页面中同类问题：**标题/卡片头下方原本直接暴露的说明段落统一收进 `PageHelpTip` 帮助入口**，动态数据与状态提示保留可见。

- 视口：1440×900、768×1024、390×844
- 角色：`admin`、`teacher1`、`student_a`；另以路由 mock 认证检查 `GENERAL_USER`、`ACADEMIC_AFFAIRS` 首页
- 工具：Playwright Core + 本机 Edge（headless）
- 证据：`audit-results.json`、`extra-pages-results.json`、`screenshots/`（36 张）
- 未改后端、接口、路由、权限、数据库或业务规则；未提交 git

## 统一规则

- 转换对象：`.section-head`、`.panel__head`、`.block-head`、`.block__head`、`.member-block__head`、`.formal-box__head`、`.flag-form__head`、`.outside-tray__head` 等卡片/区域标题下的静态说明段落，以及对比选择器的静态说明。
- 摆放方式：标题右侧统一使用 `.section-head__side` / `.panel__head__side` 等右侧容器，放置 `PageHelpTip` 与原有按钮/状态；窄屏自动换行。
- 保留可见：版本数、申请数、批次数、当前主题等动态数据；“批次已关闭”等状态提示；表单内提示、dialog/tooltip 提示、规则帮助列表；“口径说明”正文与指标定义；公开认证页和独立信息提示卡。
- 文案：原说明文字移入 `PageHelpTip` 的 `content`（含动态值的用 `:content` 绑定），不删除业务含义；新增/调整的按钮与状态仍保留 ARIA 文本。

## 改动范围

- `frontend/src/styles/main.css`：新增 `.section-head__side`、`.panel__head__side`、`.block-head__side`、`.block__head__side` 统一横排/换行规则；`.section-head` 增加 `flex-wrap: wrap`。
- 页面（本轮 21 个视图）：
  - 管理端：`AdminAnalytics`、`AdminHome`、`AdminOpsOverview`、`AdminRuleEdit`、`AdminClasses`、`AdminExtFeatureFlags`、`AdminExtModelConsole`
  - 学生端：`StudentHome`、`StudentHistory`、`StudentGrowthMeals`、`StudentGrowthPlan`、`StudentGrowthProfile`、`StudentGrowthReviews`、`StudentGrowthOverview`、`StudentExtNutrition`
  - 教师端：`TeacherBatch`、`TeacherBatchAnalytics`、`TeacherTest`、`TeacherHome`、`TeacherGrowthClass`
  - 个人中心：`AccountCenter`（12 个卡片说明）
- 已有 `PageHelpTip` 的 `StudentExtReport`、`StudentExtTraining` 保持；其页面说明原本已统一。
- 测试：`TeacherBatchAppeals.test.ts` 增加“评分项目说明/录入说明/导入说明”帮助入口断言；`AccountCenter.test.ts` 修正与帮助按钮同名时的精确按钮选择。
- 上一轮 CSV 导入说明已单独记录在 `docs/evidence/ui-audit/csv-help-tip-20261229/`。

## 自动化检查

### 1. 角色路由与页签巡检

- 3 个角色 × 3 个视口，57 个路由/查询组合 = **171 次页面加载**；
- 通过点击切换的 tab 状态共 **60 次**（模型控制台、食堂供应/菜品、学生餐次、通知全部/未读/已归档等）；
- 合计 **231 次**视图加载，累计检测到 **420 个可见帮助入口**。
- 结果：页面横向溢出 0、帮助按钮无合法 `aria-label` 0、帮助按钮超出视口 0、右侧分组超出视口 0、分组内控件重叠 0、页面 JS 异常 0、控制台错误 0。
- 巡检中仍保留在标题下的可见 `<p>` 仅为动态计数/参数（如“共 1 个版本。”、“当前：跟随系统”、“规则 DEMO_2024 v1 · 学生分组 DEMO”），不再有静态说明段落。

### 2. 公开页与新角色首页

- 公开页：`/login`、`/register`、`/forgot-password`、`/forbidden`、`/no-such-page` × 3 视口 = **15 次**；横向溢出 0、页面异常 0。
- 新角色首页：`/general`、`/academic-affairs` × 3 视口 = **6 次**（无可用演示账号，使用 Playwright 路由 mock `GET /api/v1/me` 与 CSRF，未写数据库）；页面横向溢出 0、页面异常 0。
- 合计覆盖 **252 次**视图加载。

### 3. 构建与单测

- `vue-tsc --noEmit`：退出码 0。
- 前端全量 Vitest（`--maxWorkers=2`，22:09 窗口）：**55 文件 / 381 项通过**；该窗口之后并行会话继续修改了 `StudentExtTraining`/`prescriptionPlanLink` 等与本轮无关的文件，其后续测试状态需以合并前复跑为准。
- Vite build：成功，**2458 modules**。

## 说明与边界

- 公开认证页（登录/注册/忘记密码）、`AdminItems` 权重提示卡、`StudentGrowthMeals` 模式说明、角色首页欢迎区与安全提示卡属于“页面正文指引/独立提示卡”，本轮保持可见，不做隐藏。
- 403/404 与登录页等不属于业务标题说明的文案未改。
- 巡检期间并行会话仍在编辑其他前端/后端文件，页面数据在巡检过程中可能有变化；本次结果对应 `docs/evidence/ui-audit/page-help-unify-20261229/` 下 JSON 记录时点，非最终冻结基线。
- 单测默认并发模式此前存在 `NotificationCenter.test.ts` 结束后的既有 `requestAnimationFrame` 未处理拒绝（断言均通过）；本次统一使用 `--maxWorkers=2` 复跑，55 文件 / 381 项全绿。
