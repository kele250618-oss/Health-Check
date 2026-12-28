# 三角色浮层专项复查

Playwright Core + Edge，复用 5173。浏览器拦截 /api/ 模拟身份、班级、成绩、规则、菜品、通知及申诉，非 GET 和跨域请求一律阻止。二次确认框只打开并按 Esc 退出。未使用真实登录或提交业务数据。

## 样本及指标

before/ 和 after/ 各 152 张同名截图。每组 metrics.json、analysis.json、supplement.json 记录 96、24、36 次，教师申诉提示在前两份各出现一次，按 id 去重为 38 个场景 × 4 档。teacher_batches/1-reason_* 为申诉提示。检查浮层四边、正文横向宽度、非省略文本容器及页面异常，忽略装饰箭头的内部尺寸。

|视口|样本|整页横向溢出 前→后|复测浮层越界|复测异常|
|---|---:|---:|---:|---:|
|390×844|38|12→0|0|0|
|768×1024|38|11→0|0|0|
|1440×900|38|1→0|0|0|
|1920×1080|38|1→0|0|0|

## 修复与未改项

- AdminAnalytics.vue 规则、学期和班级，AdminGrowthCanteen.vue 供应菜品，StudentHistory.vue 两个历史批次，TeacherHome.vue 授权班级与规则版本，TeacherGrowthClass.vue、TeacherGrowthAdjustments.vue、TeacherGrowthReviews.vue 班级选择。共 11 个选择框跟随输入框宽度，局部选项样式允许长串换行。390 下批次规则浮层从约 1922px 收至 223px。
- TeacherBatch.vue 申诉理由采用局部宽度上限与任意位置换行。390 下 679→358px，768 下 727→420px。
- 复查三角色账号菜单、通知筛选及删除确认，学生调整菜单、周报日期和撤回授权，教师班级日期、状态筛选与下架确认，管理员食堂日期、餐次、账号角色、停用账号、复制规则及页面说明。未复现越界的控件保持原样。
- typecheck、Vitest（46 文件 294 项）、build 均退出 0，构建耗时 15.55 秒。TEMP、TMP、TMPDIR 指向 frontend/.tmp-build，输出到 .tmp-build/ui-popovers-1228，未覆盖 dist。
- 本轮为浮层专项，不包含真实业务提交或所有数据组合。巡检期间工作区有其他更新，截图中侧栏、主题等变化不属于上述修复。初次调试补齐规则分组字段后重采基线。
