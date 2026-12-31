# 小析四套穿搭待机卡顿与眨眼节奏修复证据（2027-01-01）

## 根因

- **主循环并未掉帧**：Edge headless（1280×720，DPR 2，四套穿搭）实测 rAF 平均 16.7–16.89ms、p95 16.8ms，调试面板 FPS 59.9。
- **卡顿感来自旧待机播放**：旧逻辑以 3.5fps 在 `idle_1..idle_4` 间循环，每帧约 284ms、周期约 1.14s。
  - sport 的 4 帧是 4 张不同正面帧，整身在帧间跳变；`idle_3` 为闭眼帧。
  - training / review / rest 在睁眼 `(0,1)` 与闭眼 `(1,1)` 间来回切换。
  - 四套均表现为约每 1.14s 眨眼、每次闭眼 284ms（闭眼占空比约 25%）。
- **次要开销**：行动流每帧重复全屏 `clearRect`；调试面板 `backdrop-filter: blur(6px)` 覆盖在 60fps 重绘的全屏透明 canvas 上。

## 修复摘要

- `frontend/src/config/xiaoxiOutfits.ts`：新增 `resolveXiaoXiOutfitIdleBlink(nowMs, outfitId)` 自然眨眼调度。
  - 睁眼基帧固定 `idle_1`，闭眼窗口切 `idle_3`。
  - 首眨延迟 1200–2400ms；后续间隔 2800–5600ms（按穿搭 id 播种的 8 段周期表）。
  - 闭眼时长 120ms；约 14% 概率双眨（120ms 闭 → 150ms 睁 → 90ms 再闭）。
  - 四套穿搭 60fps 连续呼吸（±1.2%，周期 3.2s）；拖拽/休息/睡眠冻结态不眨眼不呼吸。
- `frontend/src/components/XiaoXiRigCanvas.vue`：透传 `outfitId`；缓存 2D 上下文；行动流跳过重复清屏；保留每帧 DPR 清屏与状态复位。
- `frontend/src/pet/xiaoxiActionRenderer.ts`：`clearBeforeDraw` 可选参数（默认 true）。
- `frontend/src/components/XiaoXiPetLiving.vue`：调试面板去掉 `backdrop-filter`。
- `frontend/src/config/__tests__/xiaoxiOutfits.test.ts`：新增眨眼统计与显示帧/呼吸/冻结用例。

## 实测（`probe-output.txt`）

| 穿搭 | 待机基帧 | 首眨时刻 | 闭合时长 | 待机 rAF avg / p95 | 调试 FPS |
| --- | --- | --- | --- | --- | --- |
| sport | (0,0) | 2488ms | ~133ms | 16.89 / 16.8ms | 59.9 |
| training | (0,1) | 2738ms | ~118ms | 16.70 / 16.8ms | 59.9 |
| review | (0,1) | 4041ms | ~133ms | 16.70 / 16.8ms | 59.9 |
| rest | (0,1) | 3056ms | ~117ms | 16.70 / 16.8ms | 59.9 |

- 触发 happy 行动流：4 帧约 5.9fps 播放后平滑回待机，期间 rAF 平均 16.7ms、p95 16.8ms、无 >25ms 帧。
- 0 console error / 0 page error。

## 验证命令

- `npm run typecheck`（`vue-tsc --noEmit`）exit 0
- Vitest 7 个相关文件 50 项全部通过（含 `xiaoxiOutfits.test.ts` 11 项）
- `npm run build -- --emptyOutDir false` exit 0
