# Codex 接入过程性文件包

包含文件：
1. `PetCanvasRenderer.vue` — 预加载 4 张 `spritesheet_all.png`，支持 `outfitId` 零闪烁热切换，并保持脚底锚点 `{ x: 0.5, y: 1.0 }` 与等比缩放。
2. `PetAnimationFSM.ts` — 动画状态机与换装扩展接口，`setOutfit()` 仅切换纹理 ID，不重置状态、帧进度与坐标。
3. `outfits_manifest.json` — 4 套服装（`sport` / `training` / `review` / `rest`）的精灵图清单配置。

## 接入要点
1. 在 `PetCanvasRenderer.vue` 中传入 `outfitId: 'sport' | 'training' | 'review' | 'rest'`。
2. 组件挂载时并发预加载 4 张 `spritesheet_all.png`，切换装扮仅替换 `drawImage` 纹理源。
3. 统一使用 `anchor: { x: 0.5, y: 1.0 }` 与单一 `scale` 等比缩放，避免跌落或切换动作时发生形变。
