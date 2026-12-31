# 小析「元气应援」一次性演示（2026-12-31）

- **动作源**：`frontend/public/pet/actions/cheer.png`（1344×756，4×2 共 8 帧，单帧 336×378）；默认待机帧取 `frontend/public/pet/actions/idle.png` 第 1 帧。
- **帧时钟**：`frontend/src/pet/actions.ts` 中 cheer 为 **180ms/帧**（由旧 110ms 放慢）。
- **演示 GIF**：`cheer-once.gif`（2× 放大，浅色底）：元气应援 8 帧只播放一轮（约 1.44s），随后停在默认待机帧 1s；不写 GIF 循环扩展，整体只播放一次。`cheer-contact-sheet.png` 为 8 帧联系表。
- **应用内触发**：右键小析 → 穿搭与帧预设 → 元气应援。
- **实测**：`tests/e2e/xiaoxi_preset_walk_verify.mjs`（Edge headless 1280×720）中 cheer 帧序为 `0→1→…→7` 仅一轮，首末帧跨度约 1.27s，无第二轮；播放结束后 `localStorage` 预设清空、回到跟随状态（`preset=null`），并在约 3.6s 后落回当前穿搭待机。详见 `docs/evidence/xiaoxi-preset-walk-20261231/`。
- **恢复默认**：预设自动回到「跟随状态」；也可在菜单中手动选择「跟随状态」。

> 说明：本目录 GIF 由 8 帧源图按运行期节奏合成，用于直观展示；应用内实际由 Canvas 按当前穿搭与窗口尺寸绘制。
