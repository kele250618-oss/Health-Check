# FitInsight · 前端「去 AI 味 + 图标标准化」改造提示词

> 适用项目：《基于大模型的体质健康测试系统设计与实现》（Health Check），`frontend/` 为 Vue 3 + TypeScript + Vite + Element Plus 2.9 + ECharts 5 + Pinia。
> 用法：先贴「总控提示词」定调，再按阶段一次只贴一段，改完看效果、跑测试，再进下一阶段。
> 依据：改造前截图见 `docs/evidence/`，设计令牌现状见 `frontend/src/styles/main.css`。

---

## 一、总控提示词（每次开工先贴这一段）

```text
你现在是前端工程师，负责改造《基于大模型的体质健康测试系统设计与实现》（"FitInsight"）的 Vue 3 + Element Plus 后台界面。

改造目标：从"AI 生成感 / 文创感"改为"真实的政企信息化产品"，答辩时老师的第一判断是"这像不像一个真跑起来的系统"。

先读：AGENTS.md、docs/guides/AI开发提示词.md、docs/guides/02_任务实现文件.md，再读 frontend/src/styles/main.css、frontend/src/layouts/AppLayout.vue、frontend/src/components/ 与 frontend/src/views/ 下的样式，以及 frontend/src/router/index.ts、tests/e2e/browser_flow.mjs。

硬性约束：
1. 禁止 emoji 充当图标或装饰；图标只用项目已安装的 @element-plus/icons-vue（ep 线性图标），不新增 @iconify/vue 或其他图标库，不引入 CDN、外链字体、外链图片，断网可用。
2. 禁止渐变（数据可视化除外）、发光、玻璃拟态毛玻璃、粒子、3D 卡通、超大圆角（>8px）、彩色投影、重阴影。
3. 颜色、圆角、间距、阴影、字号全部走 CSS 变量，页面里不许残留硬编码色值与散落圆角。
4. 空态、加载态、错误态、无权限态四类状态必须齐备，正常态之外都要能手动触发。
5. 文案去掉感叹号、口语尾缀和营销词；按钮 2~4 字动词；术语全站统一：体测批次、评分规则、规则版本、评分区间、权重、贡献分、复核、发布、更正、修订、免测申请、补测、模拟数据。
6. 不改业务逻辑、接口契约、路由结构、Pinia store、数据库种子数据；不改文案，不删改已存在的 class 名（端到端脚本与单测依赖）。
7. 每次只动一个阶段、一个范围；改完列出改动文件清单、自查结果和要跑的命令，不得把未执行的检查写成已通过。

先给出你对当前样式的诊断（问题 → 所在文件 → 对应约束条款），等我确认后再执行第一阶段。
```

---

## 二、阶段 1：视觉令牌（只改 `main.css`，影响面最大）

```text
请重写 frontend/src/styles/main.css 的 :root 设计令牌，并同步覆盖 Element Plus 的 --el-* 变量，使全站只改一处即生效。

【过渡策略】先把旧变量名（--ink、--ink-2、--muted、--paper、--card、--line、--primary、--accent 等）改为指向新变量的别名，保证 20 多个页面样式不断；后续阶段逐文件替换为语义名，最后再删别名。

【新令牌】
颜色：
  --color-bg-page: #F4F6F5;      --color-bg-surface: #FFFFFF;
  --color-bg-muted: #F7F9F8;     --color-bg-hover: #F1F4F3;
  --color-border: #E3E8E6;       --color-border-strong: #CBD3D0;
  --color-text-primary: #1B2422; --color-text-secondary: #5A6663;
  --color-text-tertiary: #8C9794;
  --color-primary: #0E5C4F;      --color-primary-hover: #0B4A40;
  --color-primary-soft: #E8F1EE;
  --color-success: #2E7D5B;      --color-success-soft: #E9F3EE;
  --color-warning: #B26A1B;      --color-warning-soft: #FBF1E3;
  --color-danger: #B23C34;       --color-danger-soft: #FAECEA;
  --color-info: #4A6478;         --color-info-soft: #ECF1F5;
  /* 合规标记专用，只用于「模拟数据」徽章与提示条，不参与普通按钮与装饰 */
  --color-demo-fg: #8A4B0F;      --color-demo-bg: #FBF0DE;
  --color-demo-border: #E6C79B;
圆角：--radius-sm: 4px; --radius-md: 6px; --radius-lg: 8px; --radius-pill: 999px（仅状态标签与徽章可用）
阴影：--shadow-card: 0 1px 2px rgba(20, 32, 30, .06);
      --shadow-popover: 0 4px 16px rgba(20, 32, 30, .10);（仅两档）
间距：--space-1: 4px; --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 24px; --space-6: 32px;
字体：--font-sans: "PingFang SC", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif;
      --font-mono: "JetBrains Mono", "Cascadia Code", Consolas, monospace;（沿用本机已有字体，不引外部字体）
字阶：11 / 12 / 13 / 14 / 16 / 20 / 24 / 28；正文 14px、行高 1.5，标题字重 600，不用 700 以上
布局：--sidebar-w: 224px; --topbar-h: 56px; --content-max: 1280px;
数字：数值列与分数启用 font-variant-numeric: tabular-nums 并右对齐。

【必须同时处理】
1. 删除 body 上的两层 radial-gradient 光斑，页面底色改纯色 --color-bg-page。
2. 删除 --paper / --paper-deep / --accent-soft / --purple 等不再需要的令牌；紫色并入 info。
3. Element Plus 同步重设：--el-color-primary 系列、--el-border-radius-base: 6px、--el-color-* 语义色、--el-text-color-*、--el-border-color-*、--el-fill-color-light。
4. .el-button--primary 去掉 0 8px 18px 的彩色投影；.el-dialog 圆角从 20px 收到 8px；.el-tabs__active-bar 去掉 3px 粉色强调条改为 2px 主色条。
5. 保留 prefers-reduced-motion 规则与 1100px / 768px 两个断点。

只改 main.css，不动其他文件。改完给出：旧值→新值对照表、残留的硬编码色值清单（应该是 0）、以及命令：
cd frontend && npm run typecheck && npm run test
```

**通过标准**：刷新后页面无暖黄底、无光斑；所有卡片圆角 ≤8px；按钮无彩色投影；`npm run test` 全绿。

---

## 三、阶段 2：去装饰与布局骨架（`AppLayout.vue` 为主）

```text
请改造 frontend/src/layouts/AppLayout.vue 的样式层（template 结构与菜单逻辑不动）：

1. 侧边栏：宽度用 --sidebar-w（224px）；底色改纯色 #16211E，删除 radial-gradient 背景、::before 点阵纹理、box-shadow 轮廓投影。
2. 菜单激活态：删除 linear-gradient 与左侧 4px 橙色竖条；改为 --color-bg-hover 底色 + 2px 主色左竖条，或 1px 内描边，二者取一，全站一致；图标尺寸统一 16px。
3. 侧栏底部"DEMO_2024 演示环境"说明卡：保留文字与 DemoBadge，去掉内嵌深色面板与描边，改为 12px 低对比度纯文本说明，但「模拟数据」徽章保持清晰可辨（对比度 ≥ 4.5:1）。
4. 顶栏：高度用 --topbar-h（56px），删除 backdrop-filter 毛玻璃与半透明背景，改实色 --color-bg-surface + 1px 底边 --color-border；只保留面包屑、角色标识、用户信息、退出按钮。
5. 用户头像：取消渐变底与彩色投影，改纯色 --color-primary 底 + 白色首字；如改方形，圆角用 --radius-sm。
6. 内容区：padding 24px，最大宽度 --content-max（1280px），淡入过渡保留但位移 ≤4px、时长 160ms。
7. 断点 1100px / 768px 的移动端抽屉行为保持不变。

改完列出改动文件与自查结果：残留 gradient() 数、残留 backdrop-filter 数、残留硬编码色值数，并运行 npm run typecheck && npm run test。
```

**通过标准**：侧栏/顶栏为纯色；全站 `gradient(` 只剩数据可视化里的少数几处（目标 ≤5，最终为 0 可以接受）；无毛玻璃。

---

## 四、阶段 3：图标标准化（不新增依赖）

```text
本项目已使用 @element-plus/icons-vue 且菜单已用 ep 图标，禁止再安装 @iconify/vue（避免两套图标库混用）。本阶段只做三件事：
1. 全站扫描 emoji：预期结果为零（已确认）。若你在任何 .vue / .ts 中发现 emoji，一律替换为 el-icon。
2. 替换残留的"字符当图标"（保留原 class 名与 aria-hidden 写法）：
   - frontend/src/components/DemoBadge.vue：.demo-badge__glyph 里的 "!" → <el-icon><WarningFilled /></el-icon>，糖橙色圆底改 --color-demo-border / --color-demo-fg。
   - frontend/src/components/ScoreBreakdown.vue：.breakdown__missing-icon 里的 "!" → <el-icon><WarningFilled /></el-icon> 或 CircleClose。
   - frontend/src/views/admin/AdminRuleEdit.vue 第 563、709 行："✓" → <el-icon><CircleCheck /></el-icon>；"≠ 1.0000" 文本保持不动。
3. 统一图标语义（严格按此映射，不自创）：
   我的体质档案 / 系统治理台 ep:Odometer；历史成绩与对比 ep:TrendCharts；教学工作台 ep:Histogram；
   批次工作台 / 班级与授权 ep:Collection；成绩录入 ep:EditPen；CSV 导入 ep:Upload；复核 ep:DocumentChecked；
   发布 ep:Promotion；更正 ep:Edit；免测申请 / 补测 ep:FirstAidKit；解读报告 ep:Document；
   评分规则版本 ep:Setting；项目字典 ep:Notebook；审计日志 ep:Document；账号管理 ep:User；
   新增 ep:Plus；删除 ep:Delete；搜索 ep:Search；刷新 ep:Refresh；导出 ep:Download；退出 ep:SwitchButton；
   返回 ep:ArrowLeft；成功 ep:CircleCheck；失败 ep:CircleClose；警告 ep:WarningFilled；提示 ep:InfoFilled。

图标统一 16px（常规）/ 20px（页面标题旁），颜色继承 currentColor。改完运行 npm run typecheck && npm run test，并说明 ReportPanel.test.ts、StatePanel.test.ts 是否仍全绿。
```

**通过标准**：代码中搜不到 emoji 与"字符当图标"；全站只有一套线性图标。

---

## 五、阶段 4：硬编码收口（组件 + 页面，逐文件替换）

```text
请逐文件把散落的硬编码样式替换为阶段 1 的令牌，按以下顺序，改完一个文件跑一次测试：

第一批（公共组件：MetricCard、StatusTag、StatePanel、ReportPanel、ScoreBreakdown、PageHeader、ForbiddenView、NotFoundView、LoginView）：
1. 所有十六进制色值 → 语义变量；所有 border-radius 数字 → --radius-*（999px 只留给标签/徽章）。
2. StatusTag 四种成绩状态（草稿 / 已评分 / 已复核 / 已发布）不得只靠颜色区分：文字 + 小圆点/图标同时存在，深浅色盲友好。
3. StatePanel：loading 的旋转圆环改为 el-skeleton 骨架屏（默认 5 行）；empty 的虚线边框 + 渐变底改纯色 1px 描边；error 的粉色渐变底改 --color-danger-soft 纯色。保留 props 签名（type/title/description/retryText/compact）与 .state-panel 类名。
4. LoginView：去掉 8 处 gradient 与装饰性大色块；左侧/右侧只留系统名「FitInsight」+ 一句功能定位「高校体质健康测试成绩记录、评分与解读」，不写口号、不加插画。
5. ScoreBreakdown：得分条、区间徽标保留数据可视化语义，去掉渐变填充与大圆角；分数与贡献分右对齐、tabular-nums。

第二批（页面：StudentHome、StudentHistory、TeacherHome、TeacherBatch、TeacherTest、AdminHome、AdminUsers、AdminClasses、AdminItems、AdminRules、AdminRuleEdit、AdminAudit）：
6. 删掉页面内重复定义的渐变卡片、彩色光晕、超 8px 圆角；优先复用 .hc-card。
7. 表格：关闭斑马纹；表头底色 --color-bg-muted、字号 13px、字重 500；行 hover 用 --color-bg-hover；空值统一显示 "—"（U+2014）。
8. 表单：label 右对齐、宽 96px、灰色；主按钮在右，取消在左；破坏性操作（删除草稿、发布、更正、驳回）才保留二次确认，普通保存不弹确认框。
9. 抽屉：宽度 560px，字段左标签右值。
10. 图表（StudentHistory 趋势图、TeacherHome / AdminHome 统计）：ECharts 配色只取主色 + 2 个同色系 + 1 个中性灰，禁止彩虹色；smooth: false；去掉渐变面积与发光；标题用 HTML 写，不用 ECharts title。

不得改动的选择器（e2e 与单测依赖，可追加样式、不可重命名或删除）：
.account .login-submit .login-alert .topbar__logout .trend-chart .history-card__action
.preview-summary--invalid .preview-summary--ready .preview-actions .commit-success
.import-file .side-card .gen-btn .hc-card .page-stack .page-wrap .section-head .eyebrow .demo-strip
```

**通过标准**：`npm run typecheck && npm run test` 全绿；`Select-String -Path frontend/src -Pattern '#[0-9a-fA-F]{3,8}'` 只剩 main.css 的令牌定义。

---

## 六、阶段 5：状态齐全与文案校准

```text
1. 核对四类状态：空态、加载态、错误态、无权限态（ForbiddenView 已存在，403 文案需说明缺少哪个角色，不要只写"无权限"）——每个列表页、详情页、抽屉都要能手动触发并正常显示。
2. 空态文案统一为「暂无记录」/「调整筛选条件后重试」；搜索为空「没有找到匹配结果」；加载失败「数据加载失败」+ 重新加载按钮；文案不得出现 emoji、感叹号、波浪号。
3. 表格空值统一 "—"（U+2014），不写"无"、不写"-"。
4. 文案校准：不新增感叹号与营销词（一键 / 赋能 / 丝滑 / 秒级 / 极致 / 全新升级 / 闭环），按钮 2~4 字动词（新增 / 编辑 / 删除 / 保存 / 取消 / 导出 / 导入 / 重置 / 查询 / 复核 / 发布 / 查看详情）。
5. 以下为合规与测试断言文本，一字不改：「模拟数据」「固定模板报告」「模型生成报告」「外部模型默认关闭，已使用固定模板」「教师已预览复核」「报告生成中」「尚未生成解释报告」「短跑专项练习」「权重合计」。
6. 演示数据守则：后端种子数据与演示账号（student_a / student_b / teacher_1 / admin）不动，不新增真实姓名、学号、手机号；不要为了"数据像真的"去伪造接口返回。
```

**通过标准**：四类状态逐一截图核过；文案扫描无感叹号、无禁用词；单测全绿。

---

## 七、阶段 6：验收清单（答辩前逐条过）

| # | 检查项 | 通过标准 | 怎么查 |
|---|---|---|---|
| 1 | emoji 残留 | `.vue/.ts/.css` 中 0 个 emoji | 正则搜字符区 |
| 2 | 字符图标 | DemoBadge、ScoreBreakdown、AdminRuleEdit 的 `!`、`✓` 已换成 el-icon | 搜 `>!<`、`>✓<` |
| 3 | 图标一致性 | 只有 @element-plus/icons-vue 一套，16/20px 两档 | 看 package.json 与模板 |
| 4 | 外链资源 | 无 CDN、无外链字体、无外链图片，断网可用 | 断网刷新 |
| 5 | 硬编码色值 | 只剩 main.css 的 `:root` | 正则搜 `#[0-9a-fA-F]{3,8}` |
| 6 | 圆角 / 阴影 | 最大 8px（标签胶囊除外）；阴影只有两档变量 | 搜 `border-radius` 与 `box-shadow` |
| 7 | 渐变 | 装饰性 gradient() 为 0；仅允许数据可视化内保留 | 搜 `gradient(` |
| 8 | 毛玻璃 | 0 处 `backdrop-filter` | 搜关键词 |
| 9 | 四类状态 | 空 / 加载 / 错误 / 无权限均可手动触发 | 关后端、造空筛选、访问 `/forbidden` |
| 10 | 加载态 | 表格首屏为骨架屏，无全屏转圈 | 慢网速刷新 |
| 11 | 合规标识 | 「模拟数据」徽章在 1440px 下清晰可辨 | 学生首页、批次页截图 |
| 12 | 文案 | 无感叹号、无营销词、术语统一 | 搜 `！`、`一键`、`赋能` |
| 13 | 图表 | 无彩虹色、无 3D、无渐变面积、smooth: false | 看 StudentHistory 趋势图 |
| 14 | 回归 | `npm run typecheck`、`npm run test`、`npm run build` 全绿；e2e 脚本 `tests/e2e/browser_flow.mjs` 不回归 | 依次执行 |
| 15 | 前后对照 | `docs/evidence/` 同名截图重截，1440px 宽，改动前后各一套 | 比对 |

**命令**

```powershell
cd frontend
npm run typecheck
npm run test
npm run build
# 后端与本地 MySQL 启动后，可回归端到端脚本
```

---

## 八、可选：给文生图模型的补充提示词（生成参考效果图用，不替代改造）

```text
企业级高校体测管理系统后台界面，桌面端 1440px，浅灰白底 #F4F6F5，白色卡片 1px 极细描边，单一深松绿主色 #0E5C4F，左侧 224px 深色纯色侧边栏，顶部 56px 实色顶栏含面包屑，中间为成绩明细表格与分数卡片，等宽数字右对齐，无渐变无发光无插画无毛玻璃，扁平克制，类似政务数据平台与飞书管理后台，高保真 UI 截图
```