# 弹窗、抽屉、操作列和长文本复查

2026-12-27 至 28 日。使用项目 Playwright Core、Edge 和演示账号，覆盖 390×844、768×1024、1440×900、1920×1080。前后两阶段间工作区版本发生变化，截图中的其他界面差异不能全部归因于本次修复。未执行 Git 提交或回退。服务中断后用原数据目录、现有 JAR（禁用 Flyway）及 Vite 恢复本地访问。

|问题|前后对照|
|---|---|
|账号、班级成员、项目、规则、模板、食堂、食物、模型渠道、教师名单、模板审核及更正弹窗|固定宽 460～840px 改为原宽与 94vw 中较小值。390 下约 367px，768 下检索框约 722px。|
|训练模板表单|首次收窄后行内控件仍溢出，调整窄屏表单，最终 390 下 scrollWidth/clientWidth 为 367/367，768 下 720/720。|
|历史成绩抽屉|连续长批次名挤出关闭按钮，修复后可换行。见 student_stress_history_1。|
|固定操作列|8 个有数据的页面各 2 档，水平滚动 55px 后首个固定操作单元格透明背景 16→0，按钮右侧越界 0。既有表格行背景变量改用 surface；模型操作列最小宽度当前源码仍为 250px（原记录中的 156px 未在当前源码保留）。|
|超长食物名、别名与模型文本|食物名和别名增加原文提示。模型文本允许任意断行（2026-12-28 13:42 修正：原先只设父级规则会被 `.cell-main > *` 的 nowrap/省略号覆盖，现已改为子元素自身允许断行；13:50 真实子元素 120+ 字符压力实测 134/134）。|

涉及 frontend/src/styles/main.css、views/admin 下 AdminUsers、AdminClasses、AdminItems、AdminRules、AdminGrowthTemplates、AdminGrowthCanteen、AdminGrowthFoodLibrary、AdminExtModelConsole，views/teacher 下 TeacherHome、TeacherGrowthTemplates、TeacherTest，以及 views/student/StudentHistory。部分修改已纳入并行更新，最终工作区差异以 git diff 为准。

## 验证与证据

- routes/final.json 的 180 次加 routes/added.json 的 16 次，共每档 49 次，页面越界、非预期跳转、页面异常和 JS 错误均 0。既有登录前 401 共 7 次，周报 409 一次。内部表格滚动仍保留。
- before/ 与本目录按同名 PNG 对照。菜品弹窗在前测以 extra 标识，复测同一张图保留两个文件名。dialogs.json 为首次复测，训练模板以最终截图及上表最新测量为准。actions.json 为滚动抽检，supplement.json 为学生丁免测和模型长文本复测。免测弹窗只打开，未提交。
- 类型检查、Vitest（44 文件 253 项）、临时构建均退出 0，输出 frontend/.tmp-build/ui-overlay-1227，未覆盖 dist。
- 2026-12-28 13:42 后续修正：`AdminExtModelConsole.vue` 将模型文本换行从父级 `.cell-main` 移到真实子元素 `.cell-main > strong/span.mono/.cell-sub`（原父级 `white-space: normal` 被子元素 `nowrap/ellipsis` 覆盖）。13:50–13:51 独立定向复核：1440/768/390 与 720×450（200% 等价视口）下真实子元素计算为 `white-space: normal; overflow-wrap: anywhere`，子元素溢出/省略均为 0；DOM 长文本压力、`vue-tsc --noEmit`、临时 `vite build` 均通过；证据 `.runtime/ui-closure-20261228/closure-findings.md`。同一快照的 final-freeze task-26 另有 45 文件/265 项 Vitest 通过（13:44–13:45），其后 13:49–13:50 的主题令牌改动未纳入该轮全量复跑。
- 学生当前无可操作的训练计划，教师部分审批页无待处理行。未创建业务数据、提交表单或替换授权状态。其他会话已有的模拟数据检查见 ../../fix-2026-12-27-followup/README.md，不计入上述数字。
