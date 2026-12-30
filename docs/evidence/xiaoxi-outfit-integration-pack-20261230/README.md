# 小析穿搭接入过程性文件包（Codex）归档与审阅记录

- 归档时间：2026-12-30 18:12
- 来源：`C:\Users\ASUS\Downloads\pet_outfit_integration_pack.zip`（4,102 B，4 个文件）
- 原始压缩包副本：`pet_outfit_integration_pack.zip`
- 解压目录：`extracted/`

## 文件清单与内容审阅

| 文件 | 大小 | 内容要点 |
| --- | ---: | --- |
| `README.md` | 829 B | 标注为「Codex 接入过程性文件包」；说明 4 张 `spritesheet_all.png` 预加载、零闪烁热切换、脚底锚点 `anchor: { x: 0.5, y: 1.0 }` 与等比缩放；接入要点为挂载时并发预加载 4 套图、切换装扮仅替换 `drawImage` 纹理源 |
| `PetCanvasRenderer.vue` | 3,542 B | Vue 3 `<script setup>` 示例渲染组件：`outfitId?: 'sport' \| 'training' \| 'review' \| 'rest'`（默认 `sport`）、`scale/width/height`（默认 `1 / 320 / 320`）；内置 `PetAnimationFSM`；`OUTFIT_IDS` 并发创建 `Image` 预加载（`decoding='async'`，失败仅 `console.warn`）；`requestAnimationFrame` 循环按 `snap.frameIndex * frameWidth`、`cfg.row * frameHeight` 取帧，按 `snap.y - drawH * anchor.y` 对齐脚底；`props.outfitId` 通过 `fsm.setOutfit` 零闪烁切换，`onBeforeUnmount` 取消 rAF，`defineExpose({ fsm, preloadAllOutfits })` |
| `PetAnimationFSM.ts` | 3,119 B | 轻量动画状态机：`OutfitId = 'sport' \| 'training' \| 'review' \| 'rest'`；`PetAnimState = 'idle' \| 'walk' \| 'run' \| 'jump' \| 'fall' \| 'rest' \| 'cheer'`；`DEFAULT_ANIM_CONFIGS` 按行映射（idle row0 4帧6fps循环、walk row1 6帧10fps、run row1 8帧14fps、jump row2 4帧12fps单次、fall row2 2帧8fps、rest row3 4帧4fps、cheer row3 6帧10fps单次）；`setOutfit()` 只更新 `outfitId`，不重置 `state / elapsedMs / frameIndex / x / y / scale`；`anchor` 固定 `{ x: 0.5, y: 1.0 }`，`setScale()` 下限 0.1 等比缩放 |
| `outfits_manifest.json` | 969 B | `version 1.0.0`、`anchor {0.5, 1.0}`、`scaleMode aspectFit`、`defaultOutfitId sport`；4 套配置：`sport` 运动装、`training` 训练装、`review` 复盘装、`rest` 休息装；每套 `spritesheet` 指向 `./assets/outfits/{id}/spritesheet_all.png`，帧尺寸 `256×256`、`8 列 × 4 行` |

## 与当前项目运行时的对照（仅记录，未接入）

1. **穿搭 ID 口径差异**：过程包使用 `sport / training / review / rest`（训练装 / 复盘装）；当前项目 `frontend/src/config/xiaoxiWardrobe.ts` 运行时口径为 `sport / casual / study / rest`（运动装 / 休闲装 / 复习装 / 休息装）。两者可通过既有 legacy 映射对齐：`sport→default-sport(sport)`、`casual→training`、`study→review`、`rest→rest`。
2. **资源与帧规范差异**：过程包清单引用 `./assets/outfits/*/spritesheet_all.png`（256×256、8×4），当前仓库未见该目录；当前运行时 Canvas 拟真图集为 `frontend/src/assets/mascot/xiaoxi/living/v4/spritesheet_all.png`（1600×800，200×200 单元格 8×4），静态穿搭层为 `wardrobe/{sport,casual,study,rest}/f00..f15.{webp,png}`（320×320）。
3. **状态机差异**：过程包仅含 7 个基础状态（idle/walk/run/jump/fall/rest/cheer）与行号配置；当前 `frontend/src/pet/animationConfig.ts` 含 14 个状态（含 seek_blanket/grab_blanket/cover_blanket/sleeping_loop/wake_up/grabbed/falling/impact_fall/recover 等）及睡眠链、`src/pet/engine.ts` 物理/拖拽/持久化逻辑。
4. **处理结论**：本包作为 Codex 过程性交付归档并写入 `docs/progress.md`，不替换当前 `src/pet/*`、`XiaoXiPet.vue`、`useXiaoXiPet.ts` 或资源目录；后续如需接入，应先补齐 4 套 256×256×8×4 图集并按当前状态机做适配评审。