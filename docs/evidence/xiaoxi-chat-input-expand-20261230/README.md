# 小析「对话问答」三级形变验收（2026-12-30）

- 需求口径（最新）：默认「对话问答」只保留紧凑输入对话框；示例问题放到对话框上一级（面板信息区下方一条横向可滑的「示例问题」）；输入中只出现一行小占位、不能大块挤压排版；真正大面积展开（560px）只在发送/开始对话之后发生，清空会话后回到默认紧凑态。
- 实现：`frontend/src/components/XiaoXiAssistant.vue`
  - 三级高度：默认 `148px`（`compact` 只显示标题+单行输入+发送，隐藏 hint）→ 仅输入草稿 `220px`（`xiaoxi-chat--composing`）→ 已有真实对话/思考中 `560px`（`xiaoxi-chat--active`，移动端/短屏按面板可用高度上限钳制，如 390×844 为 547px）。
  - 示例问题从 dock 内移出为独立 `<section class="xiaoxi-chat-samples">`，位于面板 body 与 dock 之间，单行横向滑动，点击直接发送；开始对话后隐藏，清空会话后重新出现。
  - 输入中占位收敛为一行小字 `.xiaoxi-chat__composing`（主色小圆点 +「正在输入… 发送后小析会结合你的脱敏摘要回答」），不再渲染头像大占位气泡与消息区。
  - 过渡：展开/抬升 `280ms cubic-bezier(0.22, 1, 0.36, 1)`、收起 `200ms cubic-bezier(0.4, 0, 0.2, 1)`；拖拽时 `body.xiaoxi-chat-resizing` 禁用过渡；支持 `prefers-reduced-motion`；拖拽记忆 `xiaoxi.chat.dockHeight.v1`，输入抬升前记录手动高度并在清空草稿后精确恢复（如 132px），输入期间手动拖拽后保留手动高度；聚焦暂停 30 秒自动收起、移动端 visualViewport 适配保留。
- 验证：
  - 单测：`npx vitest run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1` → **49/49 通过**（含默认 148/示例条、输入抬升 220 小占位、发送展开 560、清空恢复、132 紧凑恢复、拖拽保留、旧 560 记忆归一化等用例）。
  - 类型检查：`npx vue-tsc --noEmit` exit 0；构建：`npx vite build --outDir .tmp-build/xiaoxi-input-expand --emptyOutDir` exit 0。
  - 真实浏览器：`node tests/e2e/xiaoxi_chat_input_expand_verify.mjs`（Playwright Core + Edge headless，student_a；因 18080 旧进程尚未加载并行新增的 `/ext/assistant/status`，脚本对该接口使用 `enabled:true` 夹具，`/ext/assistant/chat` 使用回复夹具）→ **44 项 checks 全部 true**，21 张截图，覆盖：
    - 桌面 1440×900 默认 148px 紧凑、无 stream、4 个示例问题在 dock 上方；聚焦空输入不抬升；输入草稿平滑抬升到 220px（≥4 个中间高度帧，transition 0.28s），仅一行小占位、无 stream/无大占位、示例条仍在、不污染高度记忆；发送才展开 560px 并隐藏示例条；清空会话动画回落 148px 且示例条回来；拖拽到 132px、双击恢复 148px；错误态、长对话滚动、输入底部/面板底部锚定稳定。
    - 卡通/深色主题、移动端 390×844（默认 148 → 输入 220 → 发送钳制到 547px 展开）、模拟软键盘约束、`reducedMotion` 无过渡立即抬升 220px；无 pageerror。
  - 数据见 `result.json`；关键截图：`01-default-compact-1440.png`（默认只留对话框+上方示例条）、`03-typing-raised-1440.png`（输入小幅抬升+一行小占位）、`06-conversation-1440.png`（发送后 560px 大面板）、`09-cleared-idle-1440.png`（清空回落）、`15-mobile-compact-390.png`、`18-mobile-conversation-390.png`。
- 说明：`vue-tsc` 期间曾出现 `AdminAssistantSettings.vue(222,35) TS7006`，属于并行会话当时新增页面的中间态，与本组件无关；本组件单独类型/构建与最终结果以最新运行记录为准。

## 追加：小析功能区整合去重（2026-12-30 12:05）

- 去除顶部「快捷提问」4 个胶囊与本地摘要气泡（`.xiaoxi-quick` / `.xiaoxi-reply`），提问统一收敛到对话框上方一行 `.xiaoxi-chat-samples` 示例问题；示例问题改为不与信息卡片重复的 4 个分析型问题：`怎么提高 50 米跑？`、`如果 50 米跑 7.99 秒会怎样？`、`最近成绩的短板是什么？`、`帮我搭配今天的饮食`。
- 移除独立「快捷入口」卡片（`.xiaoxi-links`），入口就近并入相关卡片：天气卡片头部「附近运动场所」；今日概览头部「授权设置」与可点击的「通知 · 未读 N」；今日待执行课次头部「今日计划」；周报摘要既有「查看周报」；饮食参考指标卡改为可点击按钮（`.xiaoxi-metric--action`）直达 `/student/growth/meals`。
- 精简欢迎区为一条左侧色条问候（不再套卡片），状态参考去掉未生成时的静态免责声明占位，仅保留简短说明与按钮、结果生成后再展示免责声明/安全提示。
- 验证更新：`XiaoXiAssistant.test.ts` 49/49 通过（含去重整合断言）；`vue-tsc --noEmit` exit 0；`vite build --outDir .tmp-build/xiaoxi-panel-consolidate --emptyOutDir` exit 0；E2E 增加 `desktop.duplicateEntriesRemoved` / `desktop.contextualEntriesPresent` / `desktop.singleQuestionEntry` 三项后共 **44 项 checks 全部 true**，无 pageerror；证据截图 `01-default-compact-1440.png` 已刷新为新面板布局。
- 环境说明：为执行浏览器验收，使用正确引号参数启动了 `backend/target/health-check-backend-1.0.0.jar` 恢复 18080（此前旧进程已停止）；E2E 仍对 `/ext/assistant/status` 与 `/ext/assistant/chat` 使用浏览器夹具，其余登录/天气/概览走真实接口。