# 小析对话常驻底部 · 浏览器实测证据（2026-12-29）

- 需求与验收文档：`docs/小析对话常驻底部_需求与验收文档.md`（UI-ASSIST-DOCK-01，v1.1 单滚动容器 + 底部固定输入区）
- 被测版本：工作区 2026-12-29 23:52:36 的 `frontend/src/components/XiaoXiAssistant.vue`（与并行会话的右侧停靠 / 拖拽小气泡 / 单滚动区收口合并）
- 运行方式：真实 Vite 5173 + 后端 18080，Edge headless（Playwright Core），真实登录 `student_a`；仅 `/api/v1/ext/assistant/chat` 使用 route 夹具返回 6 倍长文本模拟长回复
- 结果：**32/32 通过**（1440×900 与 390×844 各 16 项），0 失败；详见 `result.json`
- 脚本：`check.mjs`（原始路径 `.runtime/xiaoxi-chat-dock/check.mjs`）

## 截图

| 文件 | 说明 |
| --- | --- |
| `1440-panel-empty.png` | 1440×900 未开聊：滚动区依次展示信息卡片与空态隐私说明，底部输入区（2×2 快捷问题 + 输入框 + 发送）固定在面板底部 |
| `1440-body-scrolled.png` | 1440×900 滚动区滚到底部：底部输入区与输入框位置不变 |
| `1440-after-chat.png` | 1440×900 发送长回复后：消息流在滚动区末尾并自动滚到最新，最后一条气泡停在输入区上方，输入区位置不变 |
| `1440-chat-scrolled-up.png` | 1440×900 向上回看历史消息：输入区仍固定底部 |
| `390-panel-empty.png` | 390×844 未开聊：面板在视口内、无横向溢出，底部输入区常驻 |
| `390-body-scrolled.png` | 390×844 滚动区滚到底部：底部输入区位置不变 |
| `390-after-chat.png` | 390×844 长回复后：最后一条消息位于输入区上方，输入框、发送、提示语完整可见 |
| `390-chat-scrolled-up.png` | 390×844 向上回看历史消息：输入区仍固定底部 |

## 关键断言（两视口一致，各 16 项）

1. `.xiaoxi-panel > .xiaoxi-chat--docked` 是面板直接子元素，位于 `.xiaoxi-panel__body` 之后、页脚之前；底部输入区 `overflow: visible`、不含消息与空态。
2. 输入框、发送按钮、4 个快捷问题（2 行 2 列）完整落在底部输入区矩形内。
3. 唯一滚动容器 `.xiaoxi-panel__body` 为 `overflow-y: auto` 且 `scrollHeight > clientHeight`；滚到中段/底部后输入区与输入框坐标位移 **0px**。
4. 发送后消息出现在 `.xiaoxi-chat__stream`（滚动区内），`body.scrollTop` 增大，最后一条气泡底边 ≤ 输入区顶边且可见；输入区坐标不变。
5. 再向上回看 160px 后输入区仍固定。
6. 面板与页面无横向溢出；无 pageerror / 未预期 console error。