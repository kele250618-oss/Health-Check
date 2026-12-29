# 小析助手：右侧停靠 + 30 秒空闲自动收起（2026-12-29）

> 时间：2026-12-29 23:25–23:50（Asia/Shanghai）
> 目标：小析面板不再停在页面中部遮挡/压缩主内容；改为贴右侧的浮层抽屉；无交互约 30 秒自动收起为贴右侧边缘的半透明吉祥物小气泡。
> 范围：仅前端（`XiaoXiAssistant.vue`、`utils/assistant.ts`、对应测试）；后端口径、接口、权限均未改。

## 1. 实现要点

- **展开态（右侧浮层抽屉）**：`.xiaoxi-panel` 固定贴视口右侧（`right: 0`，顶到顶栏下沿，`bottom: 0`，宽 `min(400px, 92vw)`，高锁定为顶栏以下剩余视口高度），不参与主内容文档流；打开/关闭不改变 `.main` 宽度或 `padding`，避免挤压事实卡片与表格，也不出现在页面中部。面板内部为「头部 + 单滚动区 + 固定输入区 + 页脚」的纵向 flex 结构。
- **收起态（侧边半透明小气泡）**：56px 圆形气泡默认停靠视口右侧垂直中部（可拖动并记忆位置，贴右时自动切成左圆角半贴边形态），默认 `opacity: 0.55`，悬停/聚焦恢复 1，并显示「小析」名字浮签；展开时气泡隐藏。
- **30 秒空闲自动收起**：`utils/assistant.ts` 新增 `ASSISTANT_AUTO_COLLAPSE_MS = 30_000`；面板展开后开始计时，面板内 `pointerdown / pointermove / keydown / wheel / touchstart / input / focusin` 均重置计时；输入框有未发送草稿（`chatDraft.trim()` 非空）或对话请求进行中（`chatLoading`）时暂停计时，结束后重新计时。自动收起只关闭面板，不清空对话记录、草稿、选中的心情等状态；关闭按钮、Esc、路由跳转立即收起并清理计时器，组件卸载时移除 `body.assistant-docked-open` 类并清理所有计时器。
- **主题/动效**：全部使用既有设计令牌；`prefers-reduced-motion` 下关闭面板与气泡过渡。

## 2. 测试与验证（实跑）

| 项目 | 命令 / 方式 | 结果 |
| --- | --- | --- |
| 定向单测 | `npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts src/utils/__tests__/assistantPosition.test.ts --maxWorkers=1` | 2 文件 / 31 项通过（组件 25 项含 30 秒自动收起、交互重置、草稿暂停、请求中暂停、重新打开保留对话；位置工具 6 项） |
| 类型检查 | `npx vue-tsc --noEmit` | 退出码 0 |
| 前端全量 | `npx vitest run --maxWorkers=2` | **60 文件 / 444 项通过**（23:47–23:51，242s） |
| 生产构建 | `npx vite build --outDir .tmp-build/xiaoxi-dock --emptyOutDir` | 退出码 0（15.28s） |
| 真实浏览器（1440×900，student_a） | Playwright Core + 本机 Edge headless 执行 `tests/e2e/xiaoxi_dock_verify.mjs` | 收起态气泡 56×56、贴右 `x=1384..1440`、`opacity=0.55`；展开后面板 400×844 贴右（`x=1040..1440, y=56..900`），`.main` 仍为 1184px、`padding-right=0px`，`scrollWidth=clientWidth=1440` 无横向滚动；29 秒时仍展开，31.5 秒后已收起且气泡恢复显示、`body` 标记类移除；输入草稿后 31.5 秒面板仍在（暂停计时生效）；`pageerror=0` |
| 1280×800 | 同上 | 面板 400×744 贴右（`x=880..1280`），主内容 `padding-right=0`，无横向滚动 |
| 390×844 | 同上 | 气泡 56×56 贴右 `x=334..390`；面板宽 358.8（92vw）贴右 `x=31.2..390`，无横向滚动 |
| 截图 | 见下方文件清单 | `01-bubble-1440.png`、`02-docked-1440.png`、`03-collapsed-1440.png`、`04-docked-390.png` |

## 3. 文件与影响

- `frontend/src/components/XiaoXiAssistant.vue`：面板改为右侧浮层抽屉；收起态为侧边半透明气泡（保留拖动与位置记忆）；新增 30 秒空闲自动收起、暂停条件与交互重置。
- `frontend/src/utils/assistant.ts`：新增 `ASSISTANT_AUTO_COLLAPSE_MS`、`ASSISTANT_DOCK_BREAKPOINT`。
- `frontend/src/layouts/AppLayout.vue`：仅补注释，明确小析抽屉为浮层、不改变主内容宽度。
- `frontend/src/components/__tests__/XiaoXiAssistant.test.ts`：更新为新停靠/气泡行为，新增 30 秒自动收起、交互重置、草稿暂停、请求中暂停、隐藏/恢复气泡等用例。
- `tests/e2e/xiaoxi_dock_verify.mjs`：本次新增的真实浏览器验证脚本。
- 原始结果：`result.json`。

## 4. 边界

- 并发说明：工作区同时存在其他并行会话对 `XiaoXiAssistant.vue`（对话常驻底部、吉祥物 PNG 等）的改动，本记录只覆盖右侧停靠与空闲收起相关行为，最终以当前文件为准。
- 未改后端、迁移、权限与接口；未提交/推送。