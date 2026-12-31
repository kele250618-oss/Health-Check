# 小析桌宠图层建模与动作切帧稳定性（2027-01-01）

## 改动摘要（仅前端小析桌宠/助手模块，未改后端/权限/AI 抽屉/素材 PNG）

- **L0–L5 图层建模**（`xiaoxiActionRenderer.ts` / `xiaoxiOutfitActionFx.ts` / `xiaoxiOutfitActionRenderer.ts`）
  - L0 地面接触阴影（Canvas 椭圆，不烤入 PNG）→ L1 脚底锁定 + L2 躯干呼吸 + L3 头部阻尼 + L4 手臂前景（合并为一次 `drawImage` 的 `single-calibrated-frame`，不做帧间 alpha 交叉淡化）→ L5 可选状态特效（reducedMotion 跳过）。
  - 每次绘制前按物理像素 `clearRect` 整幅清屏，复位 `globalAlpha=1` / `globalCompositeOperation='source-over'` / 阴影 / filter，再恢复 DPR 变换。
- **逐帧校准与基线锁死**（`xiaoxiActionFlow.ts`、`XiaoXiRigCanvas.vue`）
  - wave 四套穿搭 × 8 帧逐帧校准 `contentHeight / bottomPaddingPx / footCenterOffsetX / headCenterOffsetX / anchorOffsetX / anchorOffsetY`；`anchorOffsetY - bottomPaddingPx = 1.8` 源 px，脚底像素与 idle 严格重合；仍为单一等比缩放。
  - `headCenterOffsetX` 实测 f4 为 +6.5（四套一致），配置更负的 `anchorOffsetX`（-5.9 / -2.1 / -5.5 / -4.1）抵消切帧右跳，帧间 X 轴重心按 38ms 时间常数阻尼（垂直基线即时锁定）。
  - `resolveXiaoXiActionVisualHeightRatio(contentHeight, frameHeight) = 0.88 * frameHeight / contentHeight`（336×756/572 → 1.1631）。
- **idle → wave 过渡缓冲 110ms**
  - `transitionIn: { frameKey:'idle_1', durationMs:110, source:'outfit' }`；先画当前穿搭同源 idle_1（围绕脚底统一等比微呼吸 1→1.012→1），再起播 8 帧 wave。
  - `xiaoxiActionFlowMachine.ts` 增加 `idle → transition → playing` 相位，总时长=基础 1000ms+110ms。
  - 修复实跑发现的三个切帧稳定性问题：
    1. 素材（穿搭图集/行动流图集）异步加载耗时吞掉 110ms 缓冲并跳过起始帧：显式 wave 分支在素材未就绪时冻结时钟，仅画当前穿搭 idle_1 静态占位；
    2. 兜底定时器在慢加载穿搭（review）截断 f7：存在可见 Canvas 时由 Canvas 播完调用 `finishOneShot`，兜底定时器额外留 600ms 宽限（无 Canvas 的纯 DOM/单测环境仍按原准确时长）；
    3. `prefers-reduced-motion` 下显式 wave 的 `waveTransitionMs` 归零，与兜底定时器口径一致，仅静态帧 0、无微缩放。

## Edge headless 实测（`tests/e2e/xiaoxi_action_layers_verify.mjs`）

- 4 套穿搭均完整出现：transition 绘制 7–8 次（111–140ms，等比微呼吸 scale 最大 1.0119）→ wave 帧序严格 `0,192,384,576,768,960,1152,1344`（8 帧全到齐）。
- 过渡首帧变换 `e/f` 与 calm idle_1 完全一致；全部 wave 帧 `alpha=1`、`composite='source-over'`、等比缩放（`a≈d`）。
- `prefers-reduced-motion`：仅静态帧 0、无过渡微呼吸、无缩放变化。
- 0 console error、0 pageerror、0 bad response、`allOk=true`（`report.json`）。

## 像素级复核（`tests/e2e/xiaoxi_action_layers_pixel_audit.py` → `pixel-audit.json`）

| 穿搭 | 脚底底线 y（calm / 8 帧） | 8 帧脚底中心 X 波动 | 脚底中心相对 calm 最大偏移 | 8 帧头中心 X 波动 | 头中心相对 calm 最大偏移 |
| --- | --- | --- | --- | --- | --- |
| sport | 158 / 158（0px） | 0.78 CSS px | 0.83 | 2.15 | 2.23 |
| training | 158 / 158（0px） | 1.22 CSS px | 0.89 | 2.06 | 2.32 |
| review | 158 / 158（0px） | 1.06 CSS px | 1.00 | 2.08 | 2.28 |
| rest | 158 / 158（0px） | 0.67 CSS px | 0.67 | 1.88 | 2.08 |

对照联系表：`contact-calm-vs-wave.png`（每行 calm idle_1 + wave f0..f7）。

## 验证命令结果

- `vue-tsc --noEmit`：exit 0
- `vitest run xiaoxi XiaoXi`：20 文件 / 250 项通过（含新增 `xiaoxiActionRendererLayers.test.ts` 6 项、更新后的 `xiaoxiActionFlow.test.ts` / `xiaoxiOutfitActionFx.test.ts`）
- `npm run build`：exit 0（30.75s）
