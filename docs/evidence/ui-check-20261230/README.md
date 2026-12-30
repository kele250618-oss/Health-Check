# 全系统页面操作巡检记录（2026-12-30 01:05～01:40）

> 后续修复：图表数据表改为侧边抽屉、学生历史页「可比趋势」页签修复，详见 `datatable-fix/README.md`（2026-12-30 14:16）。

## 范围与方式

- 公开页：`/login`、`/register`、`/forgot-password`（含 `?role=student`）、`/forbidden`、404，1440×900 / 390×844、浅色 / 深色。
- 已登录角色：`admin`、`teacher1`、`student_a`、临时注册的 `GENERAL_USER` 与 `ACADEMIC_AFFAIRS`（巡检后账号已清理）；共 56 条角色-路由状态，每个状态覆盖 1440 浅色 / 390 浅色 / 1440 深色。
- 操作：全部 `el-tabs` 页签切换、核心新建/编辑/查看/确认类弹窗与抽屉（AdminUsers、AdminClasses、AdminItems、AdminRules、Audit、Announcements、Growth Canteen/Food/Templates、ModelConsole 5 页签、Overview、Teacher Home/Batch/Test/GrowthTemplates、Student Home/History/Consents/Profile/Plan/Meals/Report/Training/Venues、Account 5 页签、Notifications 偏好弹窗）；公开页注册/登录/找回表单校验与成功路径；管理员重置密码 + 强制首次改密闭环；角色越权跳转；小析助手开关/快捷提问/模拟对话/清空/键盘调高；顶栏主题、搜索（Ctrl+K）、公告弹层、账户菜单、侧栏折叠、移动抽屉、PageHelpTip。
- 自动化结果：`public-report.json`、`roles-report.json`、`interact/interact-report.json`、`extra/extra-report.json`；截图见 `public/`、`roles/`、`extra/`、`fixed/`、`mobile-*.png`。

## 发现并修复的问题

1. **新角色侧栏角色标签被截断**：`GENERAL_USER`「普通用户端工作区」、`ACADEMIC_AFFAIRS`「院系教务端工作区」在 256px 侧栏中 `scrollWidth 96 > clientWidth 93`（省略号截断）。调整 `AppLayout.vue` `.sidebar__role` `gap: 8→6`、`padding: 8px 10px→8px`，`.sidebar__role-code max-width 80→84`；实测标签完整显示 96/96，折叠态与既有侧栏测试保持通过。
2. **移动端顶栏 eyebrow 强制换行溢出**：≤768px `.topbar__crumb > span` 原为 `white-space: normal; overflow-wrap: anywhere`，长角色眉题（如「普通用户端」「管理端 · 综合提升」）折成两行，顶栏出现 3 行 / 文字被裁。改为单行省略（`min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap`）；实测 390 下眉题 1 行、标题 1 行，顶栏高度 38px 内正常显示。
3. **普通用户首页账号安全提示语病**："请在个人中心使用真实可用的邮箱或手机号注册的账号妥善保管密码" 语句不通；已修正（该页随后由并行会话进一步重构为角色功能卡片，最终文案已通顺）。
4. 巡检中发现模型控制台新增「小析助手」页签在 2026-12-30 01:35 时点请求 `/api/v1/ext/admin/assistant/config` 返回 404，原因是 18080 运行 JAR 构建于 00:57、早于并行会话新增的后端接口；未改后端/未重启进程，待并行会话构建重启后生效。

## 工具与数据清理

- 巡检临时注册的 `audit_gen_yl6i0`、`audit_aca_yl6i0` 及产生的验证码、审计记录已删除；`/admin/rules/2` 点击「复制为新版本」产生的草稿规则 `GB_2014` id=4 已删除；误点「重新启用」的 `e2e_d1_my62nga9`（id=15）已恢复停用；规则版本恢复为 3 条（id 1/2 ENABLED，id 3 DRAFT）。
- 本轮修复后 `npm run typecheck` 通过；`AppLayoutSidebarGroups` / `AppLayoutAccountMenu` / `AppLayoutNotifications` 3 文件 23 项通过（另修正并行新增 `AppLayoutAssistantStatus.test.ts` 一处测试类型标注，该文件 4 项通过）。
