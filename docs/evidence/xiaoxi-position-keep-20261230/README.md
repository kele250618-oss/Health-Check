# 小析助手自定义站位保持验证证据

日期：2026-12-30　账号：`student_a`　环境：前端 5173 + 后端 18080　视口：1440×900

## 问题

自由站位下（关闭自动散步或窄屏），小析无论被拖到哪里，点击打开面板后再关闭都会调用 `returnFromEdge()` 强制贴到右侧；10 秒归边时 `collapseToEdge()` 也会把站位坐标覆盖为右侧，并把该坐标写入 localStorage，导致用户摆放的站位丢失。

## 修复

- 在 `useXiaoXiPet` 中新增独立的 `homePosition` 记录用户摆放的原始站位，`lastEdgeY` 单独记录侧边箭头高度。
- 打开/关闭抽屉、从侧边箭头打开再关闭：通过 `restoreHomeStaging()` 回到 `homePosition`（巡逻模式仍回到巡逻轨道当前点），不再强制贴右。
- `collapseToEdge()` 仅切换为右侧箭头并记住箭头高度，不改写 `homePosition`，也不把贴边坐标写入 localStorage。
- 侧边箭头上下拖动只更新 `lastEdgeY`，不破坏原站位；从箭头向左拖出后松手，才把新位置保存为站位。
- 自由拖动、清除巡逻切回自由态、停靠右下角时同步更新 `homePosition`；缩放/窗口宽度变化只钳制到视口内，不主动丢到右侧。

## 真实浏览器结果（result.json）

脚本：`tests/e2e/xiaoxi_position_keep_verify.mjs`（exit 0，先关闭自动散步）

- 拖动后站位：`left=420, top=280`，localStorage 同步保存 `{x:420,y:280}`。
- 点击打开面板 → Esc 关闭：回到 `420,280`，未变成侧边箭头，localStorage 仍为 `{420,280}`。
- 再打开 → 静置 10 秒：收为右侧箭头（`edge=true`），localStorage 仍为 `{420,280}`。
- 点击侧边箭头打开 → Esc 关闭：回到 `420,280`。
- 刷新页面：仍恢复在 `420,280`。
- `errors=[]`。

截图：`01-dragged-home.png`、`02-after-panel-close-keeps-home.png`、`03-edge-arrow-keeps-home.png`、`04-back-to-home.png`。