# 小析对话面板「输入即丝滑弹开」验收（2026-12-30）

- 需求：在底部「对话问答」输入框输入文字后，对话面板像小程序客服会话一样平滑弹开；清空草稿后平滑回落。
- 实现：`frontend/src/components/XiaoXiAssistant.vue`
  - 新增 `chatComposing`（草稿去空白后非空）与 `chatDockActive`（已有对话或正在输入），输入文字即进入展开态。
  - 对话容器改为显式 `height` 绑定并配置 `展开 280ms cubic-bezier(0.22, 1, 0.36, 1)、收起 200ms cubic-bezier(0.4, 0, 0.2, 1)` 高度过渡；手动拖拽期间通过 `body.xiaoxi-chat-resizing` 禁用过渡保证跟手，同时支持 `prefers-reduced-motion`。
  - 输入中且尚无消息时，消息区显示头像气泡与真实回复同格式的头像气泡占位「AI生成 · 仅供参考，不构成医疗或心理诊断 / 可以问我今日训练安排、成绩短板、饮食搭配、天气与运动建议，或系统操作入口；我会只结合你本人的脱敏摘要回答。/ 规则模板 · 未使用模型输出」（不计入消息条数）；清空草稿且无对话时回落到默认/输入前高度，隐藏消息区。
  - 紧凑默认高度 232px 底部留白与提示行距微调 2–4px，避免固定高度下默认内容溢出。
- 验证：
  - 单测：`XiaoXiAssistant.test.ts` 44 项通过（含新增“输入文字自动展开、清空回落”用例）。
  - 类型检查：`npx vue-tsc --noEmit` exit 0；构建：`npx vite build --outDir .tmp-build/xiaoxi-input-expand --emptyOutDir` exit 0。
  - 真实浏览器：`tests/e2e/xiaoxi_chat_input_expand_verify.mjs`（1440×900，student_a）全部 checks 通过：默认 232px 无溢出；输入后 460ms 内出现 15 个不同高度中间帧（232→560px 平滑过渡）；输入中占位/消息区显示且消息数为 0；清空后 15 个中间帧平滑回落 232px；pageerror=0。数据见 `result.json`，截图见 `01-typing-expanded-1440.png`。
