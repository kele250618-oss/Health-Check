# UI 排版复查 · 2026-12-27

复用本机 5173 / 18080，Playwright Core + Edge。沿用 _qa_scan 的账号、登录与路由清单和 _ui_metrics 的内部滚动测量，扩展为每视口 45 项（含登录、三角色通知、404、无权限、规则新建及详情、批次 2 及分析、成绩 1）。按角色、路径、宽度合并 before/metrics.json 和 before/extra.json，复测见 metrics.json。每个路径加载一次再调整四档窗口，控制台按实际发生次数记录。全路由复测后另行修复并复测两个打开的弹窗，未提交表单。

|视口|页面溢出 前→后|存在可见子元素越界的页面 前→后|保留局部横滚的页面 后|
|---|---|---|---|
|390×844|0→0|22→0|15|
|768×1024|0→0|1→0|13|
|1440×900|0→0|1→0|1|
|1920×1080|0→0|1→0|0|

- AppLayout.vue 调整移动端面包屑分行与间距。AdminOpsOverview.vue 让长原因及审核意见自然换行。可见越界按非省略元素 scrollWidth 大于 clientWidth 且 overflow-x 为 visible 统计。表格滚动区、同步表头、图表读屏文本和分页标签导航单列，不计入可见越界。
- ScoreBreakdown.vue、StudentHistory.vue、StudentExtReport.vue 保留可展开的项目编码。StudentGrowthPlan.vue 和 StudentExtTraining.vue 默认展示项目名并保留提示，训练页采用中文疲劳评分。学生页默认正文 run50 / RPE 命中从 20 次页面测量降到 0。
- AdminClasses.vue、TeacherHome.vue 为新建弹窗设置 94vw 上限，教师表单加宽标签。390 下原宽 520 / 560，现均为 366.6，按钮完整。其余三档保持原宽。见 admin_create_390.png、teacher_create_390.png 和 before/ 同名截图。
- 复测 180 项，pageerror 与 JS 异常均 0。网络控制台有 5 次 /me 401 和 1 次周报 409，基线已有。未穷举其他弹窗、抽屉及人工构造长数据，未改产品术语或接口原文。
- typecheck、Vitest（35 文件 162 项）、build 均退出 0。临时变量指向 frontend/.tmp-build，产物位于其 ui-verified-1227 子目录。
