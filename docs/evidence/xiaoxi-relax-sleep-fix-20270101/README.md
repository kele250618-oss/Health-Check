# 小析运动休闲穿模与睡眠卡顿修复（2027-01-01）

## 问题定位

1. **运动休闲穿模 / 帧率对不上**
   - 旧运行时使用 `frontend/public/assets/relax/xiaoxi_relax_anim_sheet.webp`（40 帧、8×5、RIFE 补间），其中第 12、17–20、36 帧存在水瓶/手部黑块、残影、缺水瓶等补间伪影，肉眼即“穿模”。
   - 旧 40 帧时长极不均匀（65ms 闪帧 + 1050ms 长冻结，且喝水帧只停留 250ms、放瓶帧停留 1050ms），同时 `XiaoXiRigCanvas` 对睡眠/休闲沿用 50ms 钳制 dt，低帧时动画整体慢于真实时长；帧率体感与动作阶段严重对不上。
2. **睡眠模式卡顿 / 掉帧**
   - `XiaoXiPetLiving.vue` 同时挂着隐藏的旧 `PetCanvasRenderer`（`.xiaoxi-legacy-hidden`，opacity:0）。它每帧仍执行完整 `renderer.render()`，睡眠时还会启动隐藏被子/Zzz 特效绘制，白白消耗渲染预算。
   - 熟睡循环仅 3 帧、每帧 800ms 完全静止，没有帧间连续运动；睡眠动画也被 50ms dt 钳制。

## 修复内容

| 文件 | 修改 |
| --- | --- |
| `frontend/src/config/xiaoxiSportRelax.ts` | 改用干净 8 帧关键帧雪碧图 `xiaoxi_relax_sheet.png`（4×2、1344×756、单格 336×378、基线 370、锚点 0.5/1.0、8 帧 5600ms：`[550,1050,750,700,600,650,700,600]`）；新增 `resolveXiaoXiSportRelaxMotion()` 提供每帧内 60fps 呼吸/落脚缓入/举臂轻弹/左右拉伸余摆（绕脚底锚点，幅度 ≤ ±2.5%）；彻底移除 RIFE 40 帧依赖。 |
| `frontend/src/components/XiaoXiRigCanvas.vue` | 运动休闲改绘 8 帧干净关键帧并叠加连续 transform（仍单层不透明、无 alpha 交叉淡化）；睡眠/休闲一次性动画改用真实墙钟增量 `actionDtMs`（上限 250ms），低帧时跳过应过帧而非拖慢整段；睡眠帧叠加 180ms 缓入 + 2.4s 连续呼吸（等比缩放，脚底锚点固定），不再 800ms 完全静止。 |
| `frontend/src/components/PetCanvasRenderer.vue` | 新增 `renderVisual` 属性（默认 `true` 保持单测/兼容）；为 `false` 时仅推进 FSM/同步状态，跳过整屏 `renderer.render()` / `clear()`，仍正常发出 `visual-ready`。 |
| `frontend/src/components/XiaoXiPetLiving.vue` | 隐藏的旧 `PetCanvasRenderer` 传入 `:render-visual="false"`，消除每帧空转重绘（睡眠被子/Zzz 特效不再空跑）。 |
| `frontend/public/assets/relax/manifest.json` | 更新为 `xiaoxi_sport_relax_keyframes_8f` v3.0.0 干净关键帧清单（`rifeInbetweenUsed: false`、`maxSemiWhitePixels: 0`、逐帧包围盒/时长/白边校验）。 |
| `frontend/src/config/__tests__/xiaoxiSportRelax.test.ts` | 重写为 8 帧干净关键帧 / 清单 / 变换安全范围 / 一次性状态机测试。 |
| `frontend/scripts/preprocess_xiaoxi_relax.py`、`tests/e2e/xiaoxi_sport_relax_verify.mjs` | 同步 8 帧设计、时长与运行时素材路径（不再请求旧 RIFE WebP）。 |

## 验证结果

- `npm run typecheck`、`npm run build`：通过。
- vitest：`xiaoxiSportRelax.test.ts`（9 条）、`xiaoxiSleep.test.ts`、`PetCanvasRenderer.test.ts`、`XiaoXiPetLiving.test.ts`、`useXiaoXiPet.test.ts`、`XiaoXiAssistant.test.ts` 通过。
- 实机验证脚本：`verify.mjs`（Edge headless 1280×720，mock API），`report.json` 19 项检查全部通过：
  - 运动休闲：只请求并绘制干净雪碧图 `1344×756`；帧序严格 `0→1→2→3→4→5→6→7` 各一次，总时长 5535ms（目标 5600ms）；每帧内 17–63 个不同 transform（60fps 连续微动）；alpha 恒为 1、`source-over` 单层；自动退出运动休闲；旧 `2688×1890` RIFE 图 0 次请求/绘制。
  - 睡眠：enter 帧序 `0,1,2,3,4`、loop `5,6,7` 每帧约 785ms；每帧 27–48 个不同缩放 transform，`a` 在 0.987–1.008 连续呼吸；rAF 平均 16.7ms、p95 16.8ms、最大 18.4ms、50ms 以上掉帧 0 次；隐藏 legacy canvas 的 `drawImage` 次数为 0。
  - 运动装 16 帧睡眠（4×4 `1344×1512`）实测：legacy canvas 0 次绘制；loop 帧 685ms，每帧 18–38 个连续缩放 transform；rAF p95 16.8ms。
- `tests/e2e/xiaoxi_sport_relax_verify.mjs`：29 项全部通过（含右键菜单与 `sport_relax` 帧预设两条入口、自动退出、无叠层、无旧图请求）。

## 截图

- `screenshots/relax-clean-8frames-contact-sheet.png`：实机运动休闲 8 帧拼图（喝水→放瓶呼气→擦嘴→举臂→左右拉伸→放松）。
- `screenshots/sleep-loop-3frames-contact-sheet.png`：实机休息装睡眠熟睡循环 3 帧拼图。
- `screenshots/relax-frame-0..7.png`、`screenshots/sleep-loop-frame-5..7.png`：单帧原始截图。
- `e2e-preset/`：`xiaoxi_sport_relax_verify.mjs` 输出的整页实机截图。
