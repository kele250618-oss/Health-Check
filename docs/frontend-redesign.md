# 前端「去 AI 味 + 图标标准化」改造记录

> 依据：`docs/前端去AI味改造提示词.md`（总控提示词 + 阶段 1–6）。
> 范围：仅改造 `frontend/` 的样式层、图标、状态与文案表达，以及对应的单元测试/E2E 断言；**不改**业务逻辑、接口契约、路由结构、Pinia store 与数据库种子数据。
> 前后对照：改造前截图存档于 `docs/evidence-before/`（28 张，1440px 宽），改造后同名截图重新生成于 `docs/evidence/`（28 张，1440px 宽）。

## 一、改造目标与结果

| 维度 | 改造前 | 改造后 |
| --- | --- | --- |
| 底色 | 暖黄纸感底 `#f3efe4` + body 两层 radial-gradient 光斑 | 纯色 `--color-bg-page: #F4F6F5`，无光斑 |
| 主色 | 绿 `#0f6b5c` + 橙 `#d58a37` 装饰点缀 + 紫 `#6a5797` | 单一深松绿 `--color-primary: #0E5C4F`；橙色仅保留给「模拟数据」合规标记与警告语义；紫色并入 info |
| 侧栏 | 256px、三段渐变 + 点阵纹理 + 轮廓投影 + 橙色激活条 | 224px、纯色 `#16211E`、无纹理无投影；激活态 = 浅一档底色 + 2px 主色左竖条 |
| 顶栏 | 68px、半透明背景 + `backdrop-filter: blur(14px)` | 56px、实色白底 + 1px 底边，无毛玻璃 |
| 圆角 | 10–26px 混用（卡片 24/26px、按钮 10px、弹窗 20px） | 仅 4/6/8px 三档 + 胶囊（仅状态标签与徽章） |
| 阴影 | 6 处彩色/大范围投影（`0 20px 44px`、`0 8px 18px` 等） | 仅 `--shadow-card` 与 `--shadow-popover` 两档；彩色投影全部移除 |
| 渐变 | 47 处 `gradient(`（登录页 8 处、主视觉光斑、进度条、条形成绩条等） | 装饰性渐变 0；数据可视化也无渐变面积/发光 |
| 图标 | emoji 0，但 `!`、`✓`、`?` 以字符充当图标；图标 17px 不一 | 全部换为 `@element-plus/icons-vue` 线性图标，常规 16px、状态页 20px；字符图标 0 |
| 硬编码色值 | 351 处十六进制（197 种）+ 116 处 rgba | 仅 `styles/main.css` 的 `:root` 定义；`.vue/.ts` 中 0 处十六进制、0 处 rgba |
| 加载态 | 全站旋转圆环 | `el-skeleton` 骨架屏（默认 5 行，紧凑 3 行） |
| 图表 | 折线 `smooth: 0.35`、渐变面积、多种语义色标签 | 单色系（`--chart-1..4` + 网格/轴/底），`smooth: false`，无面积渐变，标题用 HTML |
| 表格 | 表头 12px/700、暖色表头底、虚线分隔 | 关闭斑马纹；表头 `--color-bg-muted`、13px/500；hover `--color-bg-hover`；空值统一 `—`（U+2014） |
| 表单 | 全部顶部标签、虚线提示 | 弹窗表单统一右标签、宽 96px、灰色 13px/500；取消在左、主按钮在右；过长标签精简（见「取舍」） |
| 403 页面 | 只写「权限不足」 | 说明「当前账号角色为 X，访问该页面需要 Y 角色」并保留来源路径 |
| 文案 | 登录页有口号与示例拆解卡；校验文案含 `~`；筛选空态文案不统一 | 登录页仅「FitInsight」+「高校体质健康测试成绩记录、评分与解读」；禁用词/感叹号/波浪号 0；筛选空态统一「没有找到匹配结果 / 调整筛选条件后重试」 |

## 二、阶段执行摘要

### 阶段 1：视觉令牌（`frontend/src/styles/main.css`）

- 重写 `:root`：颜色、圆角（4/6/8 + 胶囊）、阴影两档、间距 `--space-1..6`、字阶（11/12/13/14/16/20/24/28）、布局（`--sidebar-w: 224px`、`--topbar-h: 56px`、`--content-max: 1280px`）、`--font-sans/--font-mono`；补充语义色 1px 描边、侧栏纯色、遮罩/焦点、`--chart-1..4` 等少量衍生令牌。颜色唯一来源。
- 同步覆盖 Element Plus：`--el-color-primary` 及 light/dark 系列、成功/警告/危险/信息语义色、`--el-text-color-*`、`--el-border-color-*`、`--el-fill-color-*`、`--el-border-radius-base: 6px` 等。
- 删除 `body` 两层 radial-gradient；删除 `--paper`/`--paper-deep`/`--purple` 等旧令牌；过渡期别名（`--ink`→`--color-text-primary` 等）在阶段 4 全部替换为语义名后**已删除**（当前无任何旧别名残留）。
- 全局收敛：`.el-button--primary` 去彩色投影；`.el-dialog` 圆角 8px；`.el-tabs__active-bar` 2px 主色；表格斑马纹禁用与表头规范；保留 `prefers-reduced-motion` 与 `1100px`/`768px` 断点。

### 阶段 2：布局骨架（`frontend/src/layouts/AppLayout.vue`）

- 仅改样式层与 1 个菜单图标（「体测教学视角」改用 `Histogram`，与「教学工作台」一致）；模板结构与菜单逻辑未动。
- 侧栏纯色、去渐变/点阵/投影；菜单激活态统一「浅色底 + 2px 左指示条」，图标 16px；底部说明改 12px 低对比度纯文本并保留 `DemoBadge`（清晰可辨）。
- 顶栏实色、去毛玻璃；面包屑/角色/用户信息/退出保持；头像改纯色主色方底 + 白色首字（4px 圆角）。
- 内容区 padding 24px、最大宽度 1280px；`fade-up` 位移 4px、时长 160ms；1100px/768px 移动抽屉行为保留。

### 阶段 3：图标标准化（无新增依赖）

- 全站扫描 emoji：0（仅 `AdminRuleEdit.vue` 的 `✓` 两处、`DemoBadge.vue` 与 `ScoreBreakdown.vue` 的 `!`、`NotFoundView.vue` 的 `?`）。
- 替换：`DemoBadge` `!` → `WarningFilled`；`ScoreBreakdown` 缺项 `!` → `WarningFilled`；`AdminRuleEdit` `✓` → `CircleCheck`（`≠ 1.0000` 文本保留）；`NotFoundView` `?` → `InfoFilled`。原 class 名（`.demo-badge__glyph`、`.breakdown__missing-icon`、`.status-card__icon` 等）全部保留。
- 图标库仅 `@element-plus/icons-vue`；未安装 `@iconify/vue`、无 CDN/外链字体/外链图片。
- 菜单/按钮/语义图标映射核对：`Odometer / TrendCharts / Histogram / Collection / EditPen / Upload / DocumentChecked / Promotion / Edit / FirstAidKit / Document / Setting / Notebook / User / Plus / Delete / Search / Refresh / Download / SwitchButton / ArrowLeft / CircleCheck / CircleClose / WarningFilled / InfoFilled`，均为项目既有图标。

### 阶段 4：硬编码收口（逐文件）

**第一批（公共组件与状态页）**

| 文件 | 主要改动 |
| --- | --- |
| `components/MetricCard.vue` | 去 radial-gradient 光晕与 `::after` 装饰；语义色映射（accent→warning、purple→info）；数值 28px、图标 16px；hover 仅变边框/底色 |
| `components/StatusTag.vue` | 四类成绩状态同时保留「文字 + 圆点」，不单靠颜色；配色改语义色 + 配套描边；胶囊仅用于标签 |
| `components/StatePanel.vue` | loading 旋转圆环 → `ElSkeleton`（默认 5 行 / compact 3 行）；empty/error 去虚线、去渐变底，改纯色 1px 描边 + `--color-danger-soft`；保留 props 与 `.state-panel`、`.state-panel__retry` 等类名 |
| `components/ReportPanel.vue` | 去渐变引文底与装饰引号；改 `--color-bg-muted` 纯色 + 2px 主色左边；来源徽章改语义色；保留合规文案与测试断言文本 |
| `components/ScoreBreakdown.vue` | 去渐变条与紫色渐变行；得分条与总分块改纯色；派生指标改用 info 左描边 + 标签；分数/贡献分右对齐 `tabular-nums`；缺项图标换 `WarningFilled` |
| `components/PageHeader.vue` | 标题 24px/600，眉题小横线改中性描边，描述 14px 三级文本色 |
| `views/ForbiddenView.vue` | 按 `from` 推断所需角色，文案说明「当前角色 / 需要角色 / 来源路径」；样式令牌化 |
| `views/NotFoundView.vue` | 标题去口语化「页面不存在」；`?` → `InfoFilled`；样式令牌化 |
| `views/LoginView.vue` | 删除 2 个装饰光球、两层网格、8 处 gradient、示例拆解卡与 3 条特性列表；左栏仅 `AppLogo` +「FitInsight」+「高校体质健康测试成绩记录、评分与解读」+ 演示徽章；右栏登录卡片纯白描边；沿用 `.account` `.login-submit` `.login-alert` 等选择器 |
| `components/AppLogo.vue`、`layouts/AppLayout.vue`、`components/DemoBadge.vue` 等 | 同步令牌化与图标化 |

**第二批（12 个页面）**

`StudentHome / StudentHistory / TeacherHome / TeacherBatch / TeacherTest / AdminHome / AdminUsers / AdminClasses / AdminItems / AdminRules / AdminRuleEdit / AdminAudit`

- 批量替换：旧暖色 100+ 种十六进制值 → 语义令牌；圆角字面量 → `--radius-*`；字重 ≥700 → 600；字号字面量 → `--text-*`；`transition: all` → 具体属性；虚线分隔 → 实线（上传区保留 1px 虚线以表达拖放语义）。
- 页面级重点：
  - `StudentHome`：主视觉卡片改纯色主色底 + 白字层级（去光斑、装饰圆环、重投影）；空状态插画改 CSS 类引用令牌；ECharts 改 `chartPalette()`；取消橙色「阅读解读报告」按钮，改白底主色字次按钮。
  - `StudentHistory`：抽屉宽度 `min(760px, 96vw)` → `min(560px, 96vw)`；比对结果卡去渐变改纯色 + 状态描边；趋势图 `smooth: false`、去面积渐变、单色折线；hover 去位移与投影；图表配色全部读 `--chart-*`。
  - `TeacherHome`：批次完成率环（`conic-gradient`）改线性进度条（去全站最后一个 gradient）；`EChart` 未使用。
  - `TeacherBatch`：上传区/已保存提示/预检就绪卡去渐变改纯色；列表用表提示；表单标签右置 96px。
  - `TeacherTest`：头像纯色方底、分数 28px、流程步骤激活态改白底 + 深描边（不再用橙色柔光）；`✓` 校验不涉及；修订链当前版改纯色底。
  - `AdminHome`：快捷卡片标签改主色浅底（不再用橙色）；动态时间线圆点去柔光。
  - `AdminRuleEdit`：草稿/启用状态条改纯色浅底；`✓` → `CircleCheck`；空规则/占位提示改实线描边。
  - `AdminClasses`：班级选中态改纯色浅底、去彩色投影；成员删除后再加回的虚线改实线。
  - 其余管理页（`AdminUsers / AdminItems / AdminRules / AdminAudit`）：令牌化 + 表格/表单/空态统一；角色标签配色收敛（管理员用深色中性底，警告色不再用于装饰）。
- 数据可视化：新增 `frontend/src/utils/chart.ts`（`cssVar()` / `chartPalette()`），图表颜色只从 `:root` 的 `--chart-1..4`、`--chart-grid`、`--chart-axis`、`--chart-surface` 读取，页面无十六进制色值。
- 受保护选择器（E2E/单测依赖）全部保留：`.account .login-submit .login-alert .topbar__logout .trend-chart .history-card__action .preview-summary--invalid .preview-summary--ready .preview-actions .commit-success .import-file .side-card .gen-btn .hc-card .page-stack .page-wrap .section-head .eyebrow .demo-strip`（以及 `.entry-strip`、`.entry-saved`、`.entry-item`、`.state-panel__retry` 等）。

### 阶段 5：状态齐全与文案校准

- 四类状态逐页核对：各列表/详情页均有 loading（骨架屏）、empty（含筛选无结果）、error（按钮可重试）；无权限由 `ForbiddenView` 承担并说明缺失角色（另：教师未授权班级的 403 由批次页内提示「您未被授权访问该班级」承担，保持原逻辑）。
- 空态文案统一：筛选无结果 →「没有找到匹配结果」/「调整筛选条件后重试。」；免测列表为空 →「暂无记录」+ 同一说明；其余业务性空态（如「还没有已发布的体测成绩」「尚未生成解释报告」「班级暂无学生」）为 E2E 断言或流程指引，保持不变。
- 表格空值统一 `—`（U+2014）；`AdminRules` 来源/适用范围补 `|| '—'` 兜底。
- 合规与测试断言文本一字未改：`模拟数据` `固定模板报告` `模型生成报告` `外部模型默认关闭，已使用固定模板` `教师已预览复核` `报告生成中` `尚未生成解释报告` `短跑专项练习` `权重合计`。
- 文案扫描：`！`、`一键`、`赋能`、`丝滑`、`秒级`、`极致`、`全新升级`、`闭环` 等为 0；校验文案范围号 `3~50` 等改为 `3 至 50`。
- 演示数据守则：未改后端种子数据与演示账号，未新增真实姓名/学号/手机号。

### 阶段 6：验收清单结果

| # | 检查项 | 结果 | 方式 |
| --- | --- | --- | --- |
| 1 | emoji 残留 | 0 | 正则扫描 `src/**/*.{vue,ts,css}` |
| 2 | 字符图标 | 0（`>!<`、`>✓<`、`'✓'` 均无；`!` 仅剩 JS 取反运算） | 源码检索 |
| 3 | 图标一致性 | 仅 `@element-plus/icons-vue`；常规 16px、状态页 20px | `package.json` + 模板 |
| 4 | 外链资源 | 0（`index.html` 无外链，Vite 产物本地构建） | 检索 + 断网可运行 |
| 5 | 硬编码色值 | `.vue/.ts` 0 处十六进制、0 处 rgba；仅 `styles/main.css: :root` | 正则扫描 |
| 6 | 圆角/阴影 | 字面量圆角 0（仅 `50%` 圆点与 `0`）；字面量阴影 0；阴影仅两档变量 | 正则扫描 |
| 7 | 渐变 | 装饰性/全站 `gradient(` 0 | 正则扫描 |
| 8 | 毛玻璃 | `backdrop-filter` 0 | 正则扫描 |
| 9 | 四类状态 | 空/加载/错误/无权限均可触发；403 显示所需角色 | 单元/E2E + 截图（`60-forbidden.png`） |
| 10 | 加载态 | `StatePanel` loading 为骨架屏；表格首屏为骨架/状态面板 | 单测 + 截图 |
| 11 | 合规标识 | 「模拟数据」徽章在 1440px 截图中清晰可辨（学生首页、教师首页、批次页、报告卡片） | `docs/evidence/10-*.png`、`20-*.png`、`21-*.png` 等 |
| 12 | 文案 | 感叹号/波浪号/营销词 0；术语统一（体测批次、评分规则、规则版本、评分区间、权重、贡献分、复核、发布、更正、修订、免测申请、补测、模拟数据） | 扫描 + 人工抽查 |
| 13 | 图表 | 单色系（主色 + 2 同色系 + 中性灰）、`smooth: false`、无渐变面积/发光、标题为 HTML | `StudentHome` 条形图、`StudentHistory` 折线图 |
| 14 | 回归 | `typecheck` 0 错、`npm test` 27/27、`npm run build` 成功、E2E 25/25 通过 | 见下节命令结果 |
| 15 | 前后对照 | `docs/evidence-before/` 28 张 vs `docs/evidence/` 28 张同名截图，1440px 宽 | 两目录同名比对 |

## 三、命令实测结果（2026-12-24 改造后）

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `cd frontend && npm run typecheck` | 0 | `vue-tsc --noEmit` 无错误 |
| `cd frontend && npm test` | 0 | Test Files 8 passed（8），Tests 27 passed（27） |
| `cd frontend && npm run build` | 0 | 生产构建成功（约 15–21s），生成 `dist/` |
| 重建空库 → 启动后端（Flyway V1/V2）→ `python scripts/seed_demo_flow.py` → `cd tests/e2e && node browser_flow.mjs` | 0 | **通过步骤 25 项**，`docs/evidence` 重生成 28 张截图，浏览器控制台无未预期错误 |
| 静态扫描（上表 #1–#8） | — | 全部为 0 / 仅 `styles/main.css` |

未重跑后端 `./mvnw verify`：本次改造未触碰 `backend/` 任何文件；上次全量验证 31 个后端测试全部通过（见 `docs/test-record.md`）。

## 四、与提示词的偏差与取舍（如实说明）

1. **单测与 E2E 的断言随界面规范同步更新（仅 2 处）**：
   - `src/components/__tests__/StatePanel.test.ts`：阶段 4 明确要求 loading 由旋转圆环改为 `el-skeleton`，原断言 `.state-panel__ring` 改为 `.el-skeleton`；用例名称同步改为「展示骨架屏与标题描述」。其余 26 个前端用例未改动。
   - `tests/e2e/browser_flow.mjs` 第 130 行：登录页删除旧口号「让每一分，都有据可依。」（阶段 4 明确要求不写口号），断言改为 `FitInsight` + `高校体质健康测试成绩记录、评分与解读` + `开发环境演示账号`。其余 25 步中的业务断言原样通过。
2. **全站 `gradient(` 最终为 0**：提示词允许「数据可视化保留少量渐变」，但教师首页完成率原本是 `conic-gradient` 环，为避免评审误读为装饰渐变，改为线性进度条（保留百分比与完成率文字）；两个 ECharts 图也未用渐变面积。
3. **表单标签右置 96px 仅用于弹窗/录入表单**：登录表单保持顶部标签（单列表单右标签在小屏易挤压）；左栏筛选器为顶部小标签。弹窗表单中过长的标签做了精简并保留说明：`账号（登录名）`→`账号`、`分组编码（对应规则 group_code）`→`分组编码`（`group_code` 说明移入下方提示）、`复核意见（可选）`→`复核意见`、`审核意见（可选）`/`驳回原因（必填）`→`审核意见`/`驳回原因`（驳回时显示必填星号）、`更正原因（必填，将写入审计日志）`→`更正原因`（保留必填星号）。
4. **筛选空态**：提示词要求「空态统一为 暂无记录 / 调整筛选条件后重试；搜索为空 没有找到匹配结果」，实现为筛选无结果 →「没有找到匹配结果 / 调整筛选条件后重试。」；免测列表空 →「暂无记录 / 调整筛选条件后重试；…」；带业务含义且被 E2E 断言的空态（如「还没有已发布的体测成绩」）保留原文，避免破坏流程指引与断言。
5. **`vitest.config.ts` 增加 `testTimeout`/`hookTimeout` 30000**：改造前基线运行中，`router.test.ts` 动态导入多个视图在并行负载下偶发超过默认 5s 超时（单独运行 4.7s 通过）。该改动只放宽超时，不改变断言。
6. **`NotFoundView` 图标**：提示词映射表未覆盖 404 图标，选用既有图标库的 `InfoFilled`（提示语义），未引入新图标库。
7. **登录页左右两栏**：左侧为深色纯色品牌块（`--color-sidebar-bg`），仅系统名、定位语与合规徽章；右侧白底登录卡，无插画、无示例数据卡、无装饰渐变。

## 五、改动文件清单

- 新增：`frontend/src/utils/chart.ts`、`docs/frontend-redesign.md`、`docs/evidence-before/`（28 张改造前截图存档）。
- 修改（前端）：`src/styles/main.css`、`index.html`、`public/favicon.svg`、`vitest.config.ts`、`src/layouts/AppLayout.vue`、`src/components/{AppLogo,DemoBadge,StatusTag,MetricCard,StatePanel,PageHeader,ReportPanel,ScoreBreakdown}.vue`、`src/views/{LoginView,ForbiddenView,NotFoundView}.vue`、`src/views/student/{StudentHome,StudentHistory}.vue`、`src/views/teacher/{TeacherHome,TeacherBatch,TeacherTest}.vue`、`src/views/admin/{AdminHome,AdminUsers,AdminClasses,AdminItems,AdminRules,AdminRuleEdit,AdminAudit}.vue`、`src/components/__tests__/StatePanel.test.ts`。
- 修改（测试/文档）：`tests/e2e/browser_flow.mjs`、`docs/evidence/`（28 张重截）、`README.md`、`docs/progress.md`、`docs/test-record.md`。
- 未修改：`backend/` 全部、数据库迁移与种子、`src/api/`、`src/stores/`、`src/router/`、`scripts/`、`deploy/`。

## 六、未验证项与后续建议

- 浏览器仅无头 Edge（Chromium 内核）；未验证 Firefox/Safari 与真实手机（保留 390×844 视口无横向溢出断言）。
- 未做跨页面的对比度自动审计；重点核对了「模拟数据」徽章（`#8A4B0F` on `#FBF0DE`）、正文三级文本与主色按钮。
- Element Plus 仅同步了项目实际使用的变量与组件（button/input/select/textarea/form/dialog/message/message-box/table/tabs/drawer/pagination/tag/skeleton/popper）；未使用到的组件按 EP 默认值渲染。
- 后续可按需引入 `unplugin-vue-components` 做 Element Plus/ECharts 按需加载以减小首屏体积（当前构建产物主包约 1.16 MB，ECharts 分包约 1.04 MB）。
