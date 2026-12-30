# 全系统 UI 统一（2026-12-30）

## 本轮范围

1. **公开认证页统一外壳**
   - 新增 `frontend/src/components/AuthShell.vue`：左侧统一品牌/说明栏（Logo、演示徽标、眉题、标题、导语、要点插槽），右侧统一表单卡片（圆角 `--radius-xl`、边框、`--shadow-card`、统一最大宽度档位与移动端折叠为单列卡片）。
   - `LoginView.vue`、`AccountOpenView.vue`、`ForgotPasswordView.vue` 全部改用 `AuthShell`；移除注册/忘记密码页原有的渐变光斑背景、超大 clamp 标题、各自不同的卡片圆角和阴影，以及说明栏与卡片底部重复的跳转链接。
   - 注册/忘记密码页的原始输入框、提交按钮、提示条、聚焦环统一使用全局设计令牌与 `--color-focus-ring`；登录页补充与注册/忘记密码一致的要点列表。
2. **角色首页统一页面头**
   - 新增 `frontend/src/components/RoleHomeLayout.vue`：基于既有 `PageHeader.vue` 统一「普通用户端 / 院系教务端」首页的眉题、标题、页面说明、主操作按钮和三卡片信息区。
   - `GeneralHome.vue`、`AcademicAffairsHome.vue` 收敛为同一布局组件调用，去掉两份重复的 `role-home` 样式。
3. **清理散落硬编码色值**
   - `StudentHome.vue`、`TeacherBatch.vue`、`AdminGrowthCanteen.vue` 去掉 `var(--token, #hex/rgba)` 回退值与硬编码阴影；登录/注册/忘记密码页硬编码色值为 0。
   - 巡检其余视图与共享组件仅剩 `useTheme.ts`（主题色元数据）与 `XiaoXiAssistant.vue`/`XiaoXiMascot.vue` 的少量方向性阴影/滤镜值。

## 验证

- `npx vue-tsc --noEmit`：退出码 0。
- 前端全量单测 `npm test -- --maxWorkers=1`：**66 文件 / 535 项全部通过**（其中登录/注册/忘记密码/错误页 3 文件 26 项通过）。
- `npx vite build --outDir .tmp-build/ui-unify --emptyOutDir`：退出码 0（22.34s）。
- 真实浏览器（Edge headless，5173 前端 + 18080 后端）：
  - 公开页：`/login`、`/register`、`/forgot-password` 在 1440×900 浅色、1440×900 深色（登录/注册/忘记密码）、390×844 浅色下截图；均可见 `AuthShell`，`document.scrollWidth === innerWidth`（无横向溢出）。
  - 角色首页：通过真实管理员会话登录后，仅对 `/api/v1/me` 响应做角色夹具，访问 `/general` 与 `/academic-affairs`；1440×900 与 390×844 下均显示统一 `PageHeader`（`h1` 为「欢迎，…」）且无横向溢出。
  - 截图与指标见同目录 `*.png`、`result.json`；复现脚本 `tests/e2e/ui_unify_verify.mjs`。
- 边界：未改后端、接口、Flyway、桌面端；未做真实读屏与跨浏览器人工回归；未提交/推送。