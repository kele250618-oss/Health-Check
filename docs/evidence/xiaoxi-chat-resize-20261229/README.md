# 小析「对话问答」容器：默认紧凑 + 有对话自动弹开 + 整体缩放 + 收缩隐藏快捷问题 + 输入框按字数自动增高（2026-12-30）

> 时间：2026-12-30 00:08–00:18（Asia/Shanghai）
> 目标：对话容器默认保持截图的紧凑大小，未开聊不占空间；有对话时自动弹开显示消息；容器可整体上下拖拽缩放；收缩到较小时隐藏快捷推荐问题与提示语，只保留标题 + 对话输入框；输入框默认一行，随字数自动增高。
> 范围：仅前端（`XiaoXiAssistant.vue`、组件单测与验证脚本）；未改后端、接口与权限。

## 1. 实现要点

### 1.1 对话问答容器高度规则
- 默认高度 **232px**（紧凑：标题 + 快捷问题 + 单行输入框 + 提示），略低于 210px 时进入紧凑态 `.xiaoxi-chat--compact`：隐藏 `.xiaoxi-chat__quick` 快捷问题与 `.xiaoxi-chat__hint` 提示语，只保留标题（含清空会话）+ 对话输入框。
- 最小高度 **132px**；最大高度按抽屉实际可用高度动态计算（封顶 560px，顶部信息区至少保留 120px 可视高度）。
- 顶部常驻 16px 横向拖拽条（`role=separator`、`aria-orientation=horizontal`、`aria-valuemin=132`、`aria-valuemax` 动态、`cursor: row-resize`、中间 36×4 圆角握柄，悬停/拖动高亮）；上下拖动按 `startHeight + (startY - clientY)` 调整整块容器高度；`ArrowUp/ArrowDown` ±16px、`Home` 最小、`End` 最大、双击恢复默认 232px；用户手动调整后的高度写入 `localStorage['xiaoxi.chat.dockHeight.v1']` 并在下次打开恢复。拖动期间 `body.xiaoxi-chat-resizing`（全局 `row-resize` 光标、禁选中文字）。

### 1.2 有对话时自动弹开 / 清空后收回
- `hasConversation = chatMessages.length > 0 || chatLoading`：无对话时不渲染消息滚动区（保持 232px 紧凑高度）。
- 首次提问（`hasConversation` 由 false 变 true）时容器自动弹开到 **360px**（若用户手动拉得更高则保留更高值，且不超过动态上限），并在容器内 `.xiaoxi-chat__stream` 独立滚动展示问答；滚动逻辑指向该消息区。
- 点击「清空会话」后 `hasConversation` 回到 false，容器自动回到默认紧凑高度 232px 并隐藏消息区；快捷问题随高度恢复显示（紧凑态时自动恢复）。

### 1.3 输入框默认一行、按字数自动增高
- textarea 保留 `rows="1"`，CSS `height:34px; min-height:34px; max-height:132px; resize:none`。
- 监听 `chatDraft` 在 `nextTick` 执行 `autoResizeChatInput()`：`height='auto'` → 读 `scrollHeight` → 钳制 **34～132px** 回写；超过上限切 `overflow-y:auto` 框内滚动；内容减少/清空/发送后自动缩回 34px。整个容器只保留这一个文本输入框与一个发送按钮。

## 2. 验证（实跑）

| 项目 | 命令 / 方式 | 结果 |
| --- | --- | --- |
| 组件单测 | `npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1` | **27 项通过**（默认紧凑 232px 无消息区、提问自动弹到 360px、清空回 232px、拖拽 232→312→560→132 紧凑隐藏快捷问题、键盘/双击/高度记忆、输入框 34→52→132 框内滚动→34） |
| 类型检查 | `npx vue-tsc --noEmit` | 退出码 0 |
| 生产构建 | `npx vite build --outDir .tmp-build/xiaoxi-chat-dock --emptyOutDir` | 退出码 0（18.89s） |
| 真实浏览器（1440×900，student_a，mock 聊天接口） | `node tests/e2e/xiaoxi_chat_resize_verify.mjs` | 默认：容器 **232px**、`compact=false`、快捷问题 `display:grid`、提示 `display:block`、无消息区；输入框 34px 单行 → 长文 **132px**（`overflowY=auto`, `scrollHeight=146`）→ 清空回 34px；容器上拖 80px → **312px** → 上限 **560px** → 下限 **132px**（`compact=true`，快捷问题与提示 `display:none`）→ 双击 **232px** → `ArrowUp` **248px**，`localStorage=248`；点击快捷问题后自动弹开 **360px**、消息区出现且 2 条消息渲染、滚动区 135/135；有对话时下拖到 **132px** 仍紧凑隐藏快捷问题但保留消息区与输入框；清空会话后回 **232px**、消息区消失、快捷问题恢复；`pageerror=0` |

- 截图：`01-chat-dock-default-1440.png`（默认紧凑）、`02-chat-dock-compact-1440.png`（最小紧凑）、`03-chat-dock-expanded-1440.png`（有对话自动弹开）、`04-chat-dock-compact-with-chat-1440.png`（有对话时收缩）。
- 原始结果：`docs/evidence/xiaoxi-chat-resize-20261229/result.json`；验证脚本：`tests/e2e/xiaoxi_chat_resize_verify.mjs`。

## 3. 边界

- 未改后端、权限、接口与迁移；未提交/推送。
- 真实浏览器聊天接口使用页面路由 mock，以验证消息渲染与自动弹开；本地 18080 运行 JAR 早于聊天接口属既有环境状态。