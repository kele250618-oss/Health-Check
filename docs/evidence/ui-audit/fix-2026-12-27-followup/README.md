# UI 排版复查（续）· 弹窗 / 抽屉 / 操作列 / 极端长文本

- 日期：2026-12-27 ~ 2026-12-28
- 视口：390×844、768×1024
- 角色：`admin`、`teacher1`、`student_a`
- 工具：Playwright Core + 本机 Edge
- 证据：同目录 `before/`、`after/` 各 25 张截图；`dialog-before.json`、`dialog-after.json`、`actions-before.json`、`actions-after.json`、`actions-mock.json`、`routes-390-768.json`、`long-text.json`

## 修复约束

- 本轮只改前端布局、样式和表单/操作按钮结构，不改后端接口、路由、权限、产品术语或数据语义。
- 未提交任何表单，未创建、删除或修改业务数据。弹窗/抽屉通过页面现有状态或只读按钮打开；极端长文本用例通过页面状态注入虚构长字符串验证。
- 配色和间距继续使用现有设计变量，未引入新依赖。
- 保留 390/768 原有的业务行为；不改变评分、报告、权限或隐私文案的含义。

## 巡检方法

1. 路由巡检：45 条路由（含新增的 `/admin/announcements`、`/account`、教师批次/分析/成绩详情、管理员规则新建/详情）在三角色、390/768 下共 90 次访问；测量页面横向溢出和控制台/页面异常。
2. 弹窗/抽屉巡检：三角色 36 个弹窗/抽屉，在两种视口各打开一次，共 72 次；测量弹窗宽度、视口越界和 body 横向溢出。
3. 操作列巡检：含表格的 18 个路由/页签，在两种视口下检查每个“操作”单元格的按钮换行、越界和文字裁切；对当前无业务行的教师周报复核、训练模板、调整申请页，用 mock 行补测操作列。
4. 极端长文本：对教师周报详情、导出结果、弹窗标题等注入连续长串；教师周报详情在 390/768 下分别记录修复前后的 `scrollWidth/clientWidth`。

## 问题清单与修复

### 1. 13 个弹窗在 390px 下宽度超出视口

- `AdminExtModelConsole`：编辑占位图
- `AdminOpsOverview`：国标上报样例导出
- `StudentGrowthMeals`：锁定两道、替换一道
- `StudentGrowthPlan`：完成反馈、改期、调整本次课次、暂停计划
- `StudentHome`：提交免测申请
- `TeacherBatch`：批准/驳回免测申请
- `TeacherGrowthAdjustments`：通过/驳回调整申请
- `TeacherGrowthReviews`：周报内容、通过/驳回周报解释
- `TeacherTest`：确认复核通过

修复：统一使用 `min(原宽度, 94vw)`，390 下收敛到约 366.6px；768/1440 下保持原宽。修复前 390 下的弹窗宽度为 440–680px，右边界会超出视口。

### 2. 新建训练模板弹窗在 390px 下内部横向溢出

- `AdminGrowthTemplates` 的新建/编辑模板对话框在 390 下 body 为 335px，但表单内部宽度为 352px。
- 根因：左侧标签 112px 与器材、热身、放松等固定 230/240px 控件叠加。

修复：520px 以下表单标签改为顶部换行；表单行和选择器/文本框改为可利用父级宽度，body 内宽恢复为 335px。

### 3. 表格操作列按钮挤压换行 / 行高被撑高

- `AdminRules`：操作列 190px，两个链接按钮在 390/768 下都换行。
- `AdminExtModelConsole`：模型渠道操作列 156px，探测/设为默认/编辑按钮在 390/768 下挤成两行。
- `TeacherBatch`：学生名单操作列 190px，因故/缺测/申请免测/录入成绩被分成两组并换行。
- 补充复查无数据页：`TeacherGrowthReviews` 使用 mock `PENDING_REVIEW` 行时，210px 操作列的三按钮换行；`AdminGrowthTemplates` 使用 mock `DRAFT` 行时，150px 操作列的两按钮换行。

修复：操作列分别调整为 `AdminRules 210`、`AdminExtModelConsole 250`、`TeacherBatch 250`、`TeacherGrowthReviews 250`、`AdminGrowthTemplates 180`；教师批次把 `EntryActions` 和成绩操作合并到同一 `.batch-actions` 横向容器。复测操作列按钮无换行、无越界、无裁切；`TeacherGrowthAdjustments` 150px 操作列在两按钮 mock 行下本就不换行。

### 4. 极端长文本导致弹窗横向溢出

- `TeacherGrowthReviews` 的周报内容弹窗中，回退原因、卡片标题等 `el-tag` 内容较长时，标签保持单行，390 下 body 内容宽度 1762px / 可视 335px；768 下为 1762px / 648px。
- 同样的问题也会让弹窗内容高度超过视口。

修复：

- `.page-wrap`、`.el-dialog__body`、`.el-drawer__body` 增加 `overflow-wrap: anywhere`。
- 弹窗/抽屉内 `el-tag` 允许在必要时换行，避免长标签撑宽。
- 768px 及以下视口给 `.el-dialog__body` 设置 `max-height: 70vh; overflow-y: auto`，让长内容在弹窗内部滚动。
- 修复后 390/768 下 body 宽度分别回到 335/648px，横向溢出为 0；长内容纵向滚动，弹窗保持在视口内。
- 补充复查 `AdminAudit` 审计详情抽屉：注入超长动作码、操作人、对象和原因后，390 下头部与 body 均无横向溢出，头部自动换行。

补充：`TeacherGrowthReviews`、`AdminGrowthTemplates` 的操作列修复用前端状态注入 mock 行验证，未写入数据库；`TeacherGrowthAdjustments` 的 150px 操作列无需调整。

## 修复前后验证结果

| 检查项 | 修复前 | 修复后 |
| --- | --- | --- |
| 390px 弹窗宽度越界 | 初始巡检发现 10 个 390px 越界实例（另按源码排查补修 3 个固定宽度弹窗） | 72 次弹窗/抽屉打开，0 个越界 |
| 390/768 路由横向溢出 | 本轮修复前未单独留全量基线 | 90 次访问，0 个页面横向溢出 |
| 390px 新建模板弹窗 body 横向溢出 | 352 / 335 | 335 / 335 |
| 操作列按钮换行/越界/裁切 | 真实数据 14 个实例 + mock 行 2 个实例 | 0 个 |
| 周报详情长文本 body 横向溢出（390） | 1762 / 335 | 335 / 335 |
| 周报详情长文本 body 横向溢出（768） | 1762 / 648 | 648 / 648 |
| 页面 JS 异常 | — | 0 |
| 预期业务 409 | `/student/growth/reviews` 当前周没有训练计划 | 保留，页面显示业务提示 |

补充：

- 修复前，部分弹窗在旧代码下未能在同一次巡检中打开；其中 5 个弹窗的 `before/` 截图通过临时恢复旧宽度样式复现，其余弹窗为旧代码实际截图；`long_review_dialog_*` 也通过临时恢复旧样式复现。修复后截图均为当前代码。
- `/student/growth/reviews` 的 409 是当前演示库没有训练计划时的既有业务分支，不属于本次布局回归。
- 教学端周报复核、调整申请页当前没有真实业务行；弹窗/抽屉壳已覆盖，操作列改用 mock 行验证，不代表生产数据已写入或已存在。

## 最终检查

- `vue-tsc --noEmit`：退出码 0
- Vitest：40 个文件、197 项通过
- Vite build：成功（2428 modules）
- 路由巡检：90 次，0 页面横向溢出，0 页面 JS 异常，2 条预期的周报 409
- 弹窗/抽屉：72 次打开，0 越界 / body 横向溢出
- 操作列：0 换行、越界、裁切
