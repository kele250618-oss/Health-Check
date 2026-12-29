# 小析助手：右侧浮层抽屉 + 单滚动容器 + 快捷问题与主内容不挤压（2026-12-29）

> 时间：2026-12-29 23:40～23:59（Asia/Shanghai）  
> 范围：仅前端布局/样式与对应测试；未改后端接口、AI 响应逻辑、评分规则、权限或数据库。  
> 被测：工作区 2026-12-29 23:52:36 版 `frontend/src/components/XiaoXiAssistant.vue`、`frontend/src/layouts/AppLayout.vue`、`frontend/src/views/student/StudentGrowthReviews.vue`（与并行会话的 2×2 快捷问题、输入区缩放条、30 秒自动收起合并）。  
> 运行方式：真实 Vite 5173（`http://127.0.0.1:5173`）+ 后端 18080，Edge headless（Playwright Core），真实登录 `student_a`；仅 `/api/v1/ext/assistant/chat` 用浏览器 route 夹具返回固定回复（18080 运行的是较早构建，`/chat` 为 404），其余接口走真实后端。  
> 脚本：[xiaoxi_overlay_verify.mjs](../../../tests/e2e/xiaoxi_overlay_verify.mjs)；原始结果：[result.json](result.json)。

## 1. 文件改动

| 文件 | 改动 |
| --- | --- |
| `frontend/src/layouts/AppLayout.vue` | 删除 `body.assistant-docked-open` 的 `--assistant-dock-w: 414px` 与 `@media (min-width:1280px) .main { padding-right: 414px }` 让宽规则；`.main` 过渡恢复仅 `margin-left`，并注明小析为浮层抽屉、不参与主内容布局 |
| `frontend/src/components/XiaoXiAssistant.vue` | ① `.xiaoxi-panel` 改为右侧固定浮层抽屉：`top: var(--header-offset)`（`--header-offset: var(--topbar-h, 0px)`）、`right: 0`、`bottom: 0`、`width: min(400px, 92vw)`、`height: calc(100dvh - var(--header-offset))`、`overflow: hidden`，带左侧阴影与左圆角；② 对话消息流/空态移入 `.xiaoxi-panel__body` 末尾的 `.xiaoxi-chat__stream`，`.xiaoxi-panel__body` 成为唯一滚动容器；③ `.xiaoxi-chat--docked` 固定底部（`flex: 0 0 auto; overflow: visible`），消息列表取消 `max-height` 与独立滚动；④ `scrollChatToBottom()` 改滚 `panelScrollRef`（外层单滚动区）；⑤ 右下快捷推荐问题为 2×2 等宽网格、无横向滚动（与并行会话合并）；⑥ 悬浮球增加 `::after` 悬停/聚焦名字浮签“小析”，仍为 56px 圆形、不占静态 pill 宽度；⑦ 抽屉过渡改为自右滑入 |
| `frontend/src/views/student/StudentGrowthReviews.vue` | 事实卡片网格保持 `repeat(auto-fit, minmax(min(215px, 100%), 1fr))` 响应式轨道；`.fact-card` 增加 `min-width: 0` 与标题/正文 `overflow-wrap: anywhere`，窄视口不撑破对齐 |
| `frontend/src/components/__tests__/XiaoXiAssistant.test.ts` | “对话输入区固定在面板底部…”用例更新：消息/空态位于 `.xiaoxi-panel__body` 单滚动区，输入区在面板直接子节点 `.xiaoxi-chat--docked` 内且不含消息、空态 |
| `tests/e2e/xiaoxi_overlay_verify.mjs` | 新增布局验收脚本：4 视口（1920×1080 / 1440×900 / 1280×720 / 390×844）对比开/关面板的 `.main`、`.content`、事实卡片列与宽度、表格、面板几何、滚动容器数量、快捷问题换行/截断、输入区可见性、FAB tooltip、聊天消息滚动 |

## 2. 实测结果（Edge headless，真实 5173 + 18080）

| 检查 | 1920×1080 | 1440×900 | 1280×720 | 390×844 |
| --- | --- | --- | --- | --- |
| `.main` 宽（关→开） | 1664→1664 | 1184→1184 | 1024→1024 | 390→390 |
| `.main` `padding-right` | 0px | 0px | 0px | 0px |
| 事实卡片数量 / 列数（关→开） | 5 / 5→5 | 5 / 5→5 | 5 / 4→4 | 5 / 1→1 |
| 卡片宽度关/开一致 | 246.4 | 217.6 | 235.0 | 358.0 |
| 表格/内容区位置（关→开） | 不变 | 不变 | 不变 | 不变 |
| 面板 rect | 400×1024 @(1520,56) | 400×844 @(1040,56) | 400×664 @(880,56) | 358.8×788 @(31.2,56) |
| 面板高度 vs 视口 | =1080−56 | =900−56 | =720−56 | =844−56 |
| 面板内可滚动元素 | 仅 `.xiaoxi-panel__body` | 仅 `.xiaoxi-panel__body` | 仅 `.xiaoxi-panel__body` | 仅 `.xiaoxi-panel__body` |
| 隐藏裁剪（`overflow hidden` 且内容溢出） | 0 | 0 | 0 | 0 |
| 天气卡片 `scrollH/clientH` | 200/200 | 200/200 | 200/200 | 180/180 |
| 快捷问题 | 2 列×2 行、无横向滚动、无截断、均在面板内 | 同左 | 同左 | 同左 |
| 输入表单底边 / 面板底边 | 1014.5 / 1080 | 834.5 / 900 | 654.5 / 720 | 761.4 / 844 |
| 聊天后消息数 / 唯一滚动容器 | 2 / body | 2 / body | 2 / body | 2 / body |
| 聊天后 `body.scrollTop`（已滚到底） | 827/827 | 1007/1007 | 1187/1187 | 1071/1071 |
| FAB | 56px；`::after` “小析” opacity 0→1（悬停）；无静态文字宽 | 同左 | 同左 | 同左 |
| 页面横向溢出 / pageerror | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |

- 历史页 `/student/history` 表格：开关面板前后 `table` rect 完全一致（如 1440×900：`w=1084`、`x=306`、`y=626.5`），`.main` 宽度不变。
- 聊天消息：发送后 `.xiaoxi-chat__messages` 位于 `body` 内、`overflow-y: visible`；最后一条消息底边位于固定输入区上方，输入区坐标不变；仅 `.xiaoxi-panel__body` 一个滚动条。
- 快捷问题：2×2 等宽网格（`display: grid; grid-template-columns: repeat(2, minmax(0,1fr))`），`scrollWidth == clientWidth`，4 项均无截断、`right` 均小于面板右边（`itemRightMax 1908 < 1920`）。

## 3. 验证命令

```powershell
# 组件/工具测试（frontend/）
node .\node_modules\vitest\vitest.mjs run src/components/__tests__/XiaoXiAssistant.test.ts src/components/__tests__/XiaoXiMascot.test.ts src/utils/__tests__/assistant.test.ts
# → 3 files / 49 tests passed，exit 0（XiaoXiAssistant 26、XiaoXiMascot 7、assistant 16）

# 类型检查 / 生产构建（frontend/）
node .\node_modules\vue-tsc\bin\vue-tsc.js --noEmit   # exit 0
node .\node_modules\vite\bin\vite.js build --outDir ..\.runtime\xiaoxi-overlay-build --emptyOutDir   # exit 0，10.83s

# 浏览器布局验收（仓库根目录；需 5173 前端与 18080 后端运行）
node .\tests\e2e\xiaoxi_overlay_verify.mjs   # exit 0，写入本目录 result.json 与 png
```

## 4. 截图

| 文件 | 说明 |
| --- | --- |
| `1920x1080-02-open-reviews.png` | 1920×1080：面板浮层展开，5 列事实卡片与表格未被挤压 |
| `1280x720-01-closed-reviews.png` | 1280×720：抽屉关闭，事实卡片 4 列（+1）基线 |
| `1280x720-02-open-reviews.png` | 1280×720：浮层展开，主内容/卡片/表格与关闭态一致 |
| `1280x720-04-after-chat.png` | 1280×720：发送后消息位于单滚动区，输入区固定在底部 |
| `390x844-02-open-reviews.png` | 390×844：92vw 浮层抽屉，无横向溢出 |
| `390x844-04-after-chat.png` | 390×844：聊天后输入区与快捷问题完整可见 |

## 5. 边界 / 未验证

- 仅无头 Edge（Chromium）1440×900 / 1280×720 / 1920×1080 / 390×844；未做 Firefox/Safari、真机、真实触屏拖动验证。
- 当前环境模型无法读取截图，视觉像素级检查未由 AI 完成；以上以 DOM 几何、计算样式、滚动容器数量与截图文件为准（截图可人工打开复核）。
- 运行中的 18080 是较早构建（`/api/v1/ext/assistant/chat` 404），聊天消息流布局使用浏览器 route 夹具验证；真实聊天接口由后端 `ExtAssistantIntegrationTest` 与另行重启后端后的验证覆盖。
- 输入区高度拖拽缩放条、2×2 快捷问题、30 秒自动收起属并行会话同组件改动，已合并保留；本任务只负责浮层化、单滚动、快捷问题不溢出与主内容不挤压。
