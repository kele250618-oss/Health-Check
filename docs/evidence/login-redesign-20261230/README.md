# FitInsight 登录页 UI/UX 优化浏览器验收证据

> 注：该版登录页已于 2026-12-30 21:07 按用户反馈回退至 18:30 前的旧版；本目录仅作历史对比证据保留，当前版本与前后对比见 [login-revert-20261230](../login-revert-20261230/README.md)。

- 范围：登录页视觉与交互优化（`AuthShell.vue` 的 `login` variant + `LoginView.vue`）；保留原登录、演示账号快捷填充、忘记密码、注册、Caps Lock、密码显隐与退出提示逻辑；未改后端、数据库、迁移、接口、移动端与桌面端。
- 采集时间：2026-12-30 18:34（Asia/Shanghai）
- 结果：**35/35 项检查通过**；6 张截图；`pageErrors=0`；非预期 console error=0；非预期 4xx/5xx=0
- 环境：前端 `http://127.0.0.1:5173`（当前源码 Vite dev）、后端 `http://127.0.0.1:18080`、Edge headless（Playwright Core）；真实 `student_a / Demo@1234` 登录并退出；视口 1366×768、1920×1080、390×844；浅色/深色通过 `colorScheme` 模拟。
- 脚本：`tests/e2e/login_redesign_verify.mjs`
- 原始结果：`login-verify-results.json`

## 关键实测数据

| 项目 | 实测结果 |
| --- | --- |
| 1366×768 分栏 | 品牌区 751px / 登录区 615px（55% / 45%）；文档 `scrollHeight=768=clientHeight`，无页面滚动；卡片 480×657、y=55、bottom=713；登录按钮 422×46、bottom=382；演示区 bottom=692，全部完整可见 |
| 1920×1080 分栏 | 品牌区 1056px / 登录区 864px（55% / 45%）；文档 `scrollHeight=1080`，无页面滚动；卡片 480×657、y=211、bottom=869；按钮与演示区完整可见 |
| 背景与卡片 | 根背景 `linear-gradient(140deg, rgb(244,246,245) 0%, rgb(238,242,240) 100%)`；品牌区右边框 0px、两栏背景透明；卡片圆角 20px，边框 `rgba(15,23,42,0.08)`，阴影 `0 30px 72px -42px rgba(15,23,42,0.26), 0 10px 24px -16px rgba(15,23,42,0.08)` |
| 品牌区 | Logo 位于 `(63,44)`；演示规则徽章在 `.login-card__head` 内，品牌顶栏无徽章；3 条卖点均带 inline SVG 图标；网格 4.5%、心率趋势线 6.5%；主标题 62.8px（1366）/68px（1920）、字距 1.26px/1.36px；面包屑 12px |
| 表单 | 账号/密码输入框（含 wrapper）均 46px；聚焦 wrapper 阴影为 `rgb(14,92,79) 0 0 0 1px inset, rgba(14,92,79,0.22) 0 0 0 4px`，前缀图标同步变深绿；密码显隐按钮可切换 `password/text`，`aria-label` 同步「显示密码/隐藏密码」 |
| 忘记密码对齐 | 链接右边缘 1270px = 登录按钮右边缘 1270px；位于密码字段 label 行，点击可正常跳转 `/forgot-password` |
| 登录按钮反馈 | hover：`translateY(-1px)`、背景变为 `rgb(11,74,64)`、带阴影；按下：`scale(0.992)`；高度 46px |
| 演示账号 | 6 张卡、2 列（207px+207px）、每张高 70px；角色（管理员/教师/学生）→ 姓名 → 账号 + 一句话权限；显示层剥离后端 note 的角色前缀（如 `系统管理员：`），完整 note 保留在 `title`；点击后填入账号/密码并显示「已填入」，手动修改后反馈清除；底部提示单行 18px，含 `Demo@1234` 与虚构数据声明 |
| 辅助文字对比度 | 卡片内最低 5.47:1（权限标签），占位符 6.00:1，引导说明 6.16:1；左侧渐变上最低 5.31:1；均 ≥ WCAG AA 4.5:1 |
| 暗色主题 | 根背景 `rgb(15,18,17) → rgb(28,33,31)`；卡片 `rgb(22,26,25)`；输入框/按钮/角色徽章/辅助文字均由令牌切换；1366×768 无页面滚动、按钮与演示区完整可见 |
| 移动端 390×844 | 单列：品牌区 y=0、登录区 y=392；卡片 x=16、w=358、圆角 16px；页面横向溢出 0；装饰层隐藏；Logo `(20,22)`；演示账号仍为 2 列；移动端允许自然纵向滚动 |
| 已安全退出 Toast | 真实 `student_a` 登录 → 顶栏退出：登录页出现「已安全退出」，顶部 `top=16px`、`centerX=683`（视口中心）、121×40、圆角 999px、背景白色、柔和阴影；Logo 仍在左上角 `(63,44)`；等待后自动消失（本次记录自检测起约 2.86s，视 Element Plus 默认 3s 时长） |
| 公开认证页回归 | `/register`、`/forgot-password` 仍为默认 `auth-shell`（无 `auth-shell--login`），左栏保留 1px 分隔线，DemoBadge 仍在品牌顶栏，未套用登录专用样式 |

## 截图

| 文件 | 说明 |
| --- | --- |
| `login-1366x768-light.png` | 1366×768 浅色：默认登录页 |
| `login-1366x768-light-filled.png` | 1366×768 浅色：点击管理员演示卡后的「已填入」反馈 |
| `login-1920x1080-light.png` | 1920×1080 浅色：宽屏 55/45 布局 |
| `login-1366x768-dark.png` | 1366×768 深色主题 |
| `login-390x844-light.png` | 390×844 浅色：单列全页（fullPage） |
| `login-logout-toast-1366x768.png` | 真实退出后的「已安全退出」顶部提示条 |

## 同工作区回归（2026-12-30 18:35–18:36）

- 类型检查：`node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` → 退出码 0。
- 登录相关测试：`LoginView.test.ts` **17 项**、`PublicAuthPages.test.ts` **9 项**，全部通过（新增 4 项覆盖密码显隐、已填入反馈、权限前缀剥离、登录专用外壳/徽章位置）。
- 全量测试：`node node_modules/vitest/vitest.mjs run --maxWorkers=2` → **84 文件 / 707 项通过**（包含并行会话新增用例）。
- 构建：`node node_modules/vite/bin/vite.js build --outDir ...` → 退出码 0（11.01s）。
- 日志：`.runtime/login-redesign-20261230/{typecheck-final,full-tests-final,build-final,e2e-2}.log`。

## 说明与边界

- 登录页未登录会话探测会请求 `/api/v1/me` 并得到 401；本次全流程共 7 次（每次整页加载 1 次），属于预期未登录行为，不作为失败；除该 401 外，无 pageerror、非预期 console error 与非预期 4xx/5xx。
- 退出成功提示仍由原 `AppLayout` / `AccountCenter` 的 `ElMessage.success('已安全退出')` 触发，未改退出/跳转逻辑与相关测试；登录页挂载时添加 `body.auth-login-page`，仅在该页面激活期间把 `ElMessage` 呈现为顶部居中的轻量圆角提示条。
- 仅验证 Edge/Chromium headless；未验证 Firefox/Safari、真实移动设备/物理触屏、真实读屏、200% 缩放、高对比度/灰度模式。移动端单列布局允许纵向滚动，未验证全部内容在 390×844 首屏内。
- 未做人工像素级目视评审（截图已留存供人工查看）；视觉参数由 DOM 实测、对比度计算与脚本断言验证。
- 浏览器脚本的「已安全退出」检查依赖 18080 的真实登录/退出接口；仅看静态页面时可只运行至 390×844 部分。
- 登录页浅色渐变与卡片阴影使用登录页局部 CSS 变量承载（颜色取本次设计稿值），其余颜色、暗色主题、边框与语义色均沿用全局令牌；`AuthShell` 默认 variant 未改动。
