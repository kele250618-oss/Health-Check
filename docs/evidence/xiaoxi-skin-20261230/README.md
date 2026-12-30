# 小析 UI 风格切换（默认 / 卡通）浏览器实测证据

- 需求：`docs/小析UI风格切换_卡通与默认_需求与提示词.md`（UI-ASSIST-SKIN-01）
- 采集日期：2026-12-30（Asia/Shanghai）
- 复跑记录：2026-12-30 12:16 在「小析功能区整合」后的当前 UI 上重新采集，仍为 **70/70 项通过**；本目录 12 张截图与 `skin-verify-results.json` 已更新。
- 结果：**70/70 项通过**；`pageerror=0`、登录后 console error=0、非预期 HTTP 4xx/5xx=0、页面横向溢出=0
- 原始结果：`skin-verify-results.json`
- 脚本：`tests/e2e/xiaoxi_skin_toggle_verify.mjs`
- 环境：前端 `http://127.0.0.1:5173`（当前源码 Vite dev）、后端 `http://127.0.0.1:18080`、Edge headless（Playwright Core）；真实登录 `student_a`；视口 1440×900 与 390×844；通过 `page.emulateMedia({ colorScheme: 'dark' })` 切换浅色/深色（主题偏好为默认的“跟随系统”）。

## 唯一测试夹具

2026-12-30 01:35 首轮实测时，18080 运行 JAR 尚未包含并行会话新增的 `GET /api/v1/ext/assistant/status`（真实请求返回 404，`AppLayout` 会据此隐藏小析入口）。12:16 复跑时 18080 已重启并提供该接口（实测 `enabled=true, aiEnabled=true`），但脚本仍沿用同一可用性夹具以固定“助手可用”前提，避免并行后端版本差异影响皮肤验证：

```json
{ "enabled": true, "aiEnabled": true }
```

登录、助手聊天（`POST /api/v1/ext/assistant/chat`）、天气、概览与其他业务接口仍走真实 5173/18080。该夹具与皮肤功能无关；如需连同管理员启停一起验收，可移除夹具后单独复验真实状态开关。

## 已实测项

- **默认档**：问候气泡、悬浮胶囊、面板标题与助手对话头像均为默认 SVG（`.xiaoxi-mascot__glyph`），无任何 `img.xiaoxi-mascot__img`；首次打开不产生 `/static/assistant/xiaoxi-*.png` 请求；默认档吉祥物无浮动/弹跳动画。
- **切换**：点击 `.xiaoxi-skin-toggle` 后，当前所有吉祥物容器切为卡通 PNG，页面无 SVG 吉祥物；`localStorage['xiaoxi.ui.skin.v1']` 写入 `'cartoon'`；再次点击切回并写入 `'default'`。
- **状态保持**：切换过程中面板不关闭，对话消息数、输入草稿与面板/头像/对话区外框尺寸均不变；未触发天气/概览刷新请求。
- **刷新保持**：刷新后仍为卡通档，胶囊、问候头像、面板标题与消息头像沿用 PNG；浏览器重新登录态与真实接口正常。
- **按钮语义**：皮肤切换位于刷新之前，`aria-label` / `title` 在「切换界面风格为卡通（当前默认）」与「切换界面风格为默认（当前卡通）」间切换；键盘 Enter / Space 均能触发切换。
- **圆角与描边**：默认档头像容器（问候头像、悬浮胶囊头像、标题头像、对话头像）圆角 8px、边框弱化为 `--color-border-light`；欢迎问候、对话气泡、聊天示例问题与浮动问候气泡圆角统一为 8px；切回卡通后标题/对话头像从 8px 恢复为 50% 圆形、对话气泡顶角恢复原值，CSS 作用域切换正常。
- **主题**：浅色与深色下两档均正常显示；深色下默认档仍使用 `var(--color-*)` 令牌；两档均无页面横向溢出与 pageerror。
- **其他**：浮层停靠、拖拽/收起、单滚动容器、输入区与底部示例问题结构、对话发送与草稿保留均保持既有行为。

## 截图

| 文件 | 说明 |
| --- | --- |
| `skin-default-greeting-light-1440.png` | 1440×900 浅色：默认档，关闭状态（问候气泡 + 悬浮胶囊） |
| `skin-default-light-1440.png` | 1440×900 浅色：默认档，面板展开（标题 / 对话 / 示例问题） |
| `skin-cartoon-light-1440.png` | 1440×900 浅色：卡通档，面板展开（对话与草稿保留） |
| `skin-cartoon-persisted-light-1440.png` | 1440×900 浅色：刷新后保持卡通档 |
| `skin-cartoon-dark-1440.png` | 1440×900 深色：卡通档 |
| `skin-default-dark-1440.png` | 1440×900 深色：默认档 |
| `skin-default-greeting-light-390.png` | 390×844 浅色：默认档，关闭状态（问候气泡 + 悬浮胶囊） |
| `skin-default-light-390.png` | 390×844 浅色：默认档，面板展开 |
| `skin-cartoon-light-390.png` | 390×844 浅色：卡通档，面板展开 |
| `skin-cartoon-persisted-light-390.png` | 390×844 浅色：刷新后保持卡通档 |
| `skin-cartoon-dark-390.png` | 390×844 深色：卡通档 |
| `skin-default-dark-390.png` | 390×844 深色：默认档 |

## 关联回归（2026-12-30 12:11–12:12，当前工作区）

- 定向：`vitest run assistant.test.ts XiaoXiMascot.test.ts XiaoXiAssistant.test.ts --maxWorkers=1` → **3 文件 / 85 项通过**（XiaoXiAssistant 56 + XiaoXiMascot 10 + assistant 19）。
- 全量：`vitest run --maxWorkers=2` → **66 文件 / 530 项通过**。
- `vue-tsc --noEmit` 退出码 0；`vite build` 退出码 0。
- 说明：上述数字包含并行会话在「小析功能区整合」后新增的用例；皮肤相关用例全部包含并通过。日志位于 `.runtime/xiaoxi-skin-20261230/{targeted-1209,typecheck-1209,full-1209,build-1209}.log`。

## 复现

1. 启动前端（5173，当前源码）与后端（18080，至少包含登录与 `/ext/assistant/chat`）。
2. 确认 `tests/e2e/node_modules/playwright-core` 与 Edge 可用。
3. 在仓库根目录执行：

```powershell
node tests/e2e/xiaoxi_skin_toggle_verify.mjs
```

脚本会重新生成本目录截图与 `skin-verify-results.json`。如后端已包含 `/ext/assistant/status`，请移除脚本顶部的 `ASSISTANT_STATUS_FIXTURE` 路由夹具并复验。

## 未验证 / 边界

- 仅 Edge/Chromium headless；未验证 Firefox、Safari、真实移动设备与物理触屏。
- 未做真实读屏、200% 缩放、高对比度/灰度人工验收；键盘 Enter/Space 由程序化键盘事件验证，未单独人工检查 `:focus-visible` 焦点环。
- 聊天使用真实后端接口；其模型/规则回退取决于当时后端配置，皮肤验证不依赖模型来源。
- 小析可用性接口（`/ext/assistant/status`）在 01:35 首轮因 18080 旧 JAR 使用路由夹具；12:16 复跑时后端已重启并提供该接口，但脚本仍保留该夹具（未单独复验“管理员停用 → 入口实时隐藏”这段并行功能）。该接口与皮肤切换逻辑无关。
