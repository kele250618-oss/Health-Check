# 小析 AI 助手建模动画一致性 / 动作中缩放审计

日期：2027-01-01
范围：四套穿搭待机与移动、睡眠（sport 16 帧 / training 8 帧 / review 20 帧 / rest 8 帧）、固定行动流（neutral_wave / happy / angry_pout / sad / wave_* / cheer）、摸摸头、运动休闲 relax 8 帧。
方式：素材像素审计（Python + PIL/OpenCV 最大连通域与头部行宽）＋ 生产规则实机采样（Edge Headless，1280×720，DPR 1，直接 Hook `XiaoXiRigCanvas` 的 `drawImage` 变换矩阵与 Canvas alpha 包围盒）。
本轮为只读检查，**未修改任何业务代码、测试或资源**。

## 结论

**不一致，而且确实存在动作过程中整体缩小/放大。**

1. **建模基准不一致（最明显、肉眼即见）**：运动装（sport）新接入的 16 帧睡眠图整体是另一套“大头短身”建模。
   - 按实机 `visualSize=128` 绘制：待机 `idle_1` 站立高 112.0px、整体宽 58.9px、头宽 51.2px；睡眠第 0 帧（抱被站立）身高同为 112.6px，但整体宽 77.7px（**+32.0%**）、头宽 69.5px（**+35.7%**）。
   - 脸型更圆更大、头身比、眼睛/刘海、卫衣领口与配饰细节都与运动装待机 spritesheet 不同，属于**换了一套模型/画风**，不是等比缩放能修好的。
   - 16 帧自身头宽也在 65.5–74.9px 间波动（最大差约 14%）：f2→f3 从 71.6 降到 66.4（−7.3%），f8→f10 从 65.5 升到 74.9（+14.3%），观感上会“帧间忽大忽小 / 胖一圈”。
   - 其余三套睡眠的站立 f0 基本沿用本穿搭模型，但头宽有偏差：training −7.7%、review +4.5%、rest −8.6%。
2. **运行时存在主动缩放叠加（与原始建模大小不完全一致）**：
   - 运动装睡眠每一帧开头都从 `0.985 → 1.000` 回弹，熟睡循环又叠加最高 `+0.8%` 呼吸，**循环帧间峰谷约 2.3%**（0.985→1.008），实机采样 loop f14/f15 为 0.9864–1.0080；enter 每 250ms 一次 1.5% 脉冲。这是动作中最容易被看出来的“缩一下 / 胀一下”。
   - wave 8 帧入场前 110ms 有 `1 → 1.012 → 1` 的放大缓冲（实机峰值 +1.19%），随后行动流全程叠加 `±0.3%` 等比呼吸。
   - 运动休闲 relax：f0 有 180ms `0.975→1` 的入场缩放；f4 双臂上举时 `scaleY +1.6% / scaleX −0.6%`（实机确认），f7 `scaleY +1.0% / scaleX +0.4%`，属于明确的非等比挤压/拉伸。
   - 四套待机 `scaleY ±1.2%`（周期 3.2s，scaleX 固定 1），实机身高 110–114px 波动；幅度小但属于纵向变形。
   - training / review 的程序化动作（happy / angry / sad / cheer / relax 等）最高有 `scaleY 0.974–1.015`、`scaleX 0.985–1.015` 的收放与位移/旋转，最大约 −2.6%～+1.5%。
3. **一致/正常的部分**：
   - 固定 4 帧 / 8 帧行动流素材与基准为同一套角色（头宽偏差约 −6.6%～+5.8%，无换模型）；招手 wave 8 帧自身高度稳定在 1.000–1.006× 待机。
   - 摸摸头 16 帧人物本体大小稳定（1.000–1.006×）；整体包围盒升到 1.13–1.21× 是上方拍头的手进入画面并与主体连通，不是角色放大。
   - 唤醒序列 11→0 全部为 `scale=1.000`，无缩放脉冲；睡眠帧绘制前 `globalAlpha=1`、`globalCompositeOperation='source-over'` 全部满足，无残影混叠。
   - `prefers-reduced-motion` 下上述缩放全部归 1。
   - sad f2 偏低、cheer f1/f2 偏矮、happy f2 偏高属于低头/跳跃姿态本身，不是整段统一缩放。

## 证据图

- `benchmark-vs-animations.png`：四套穿搭按实机绘制比例（`visualSize=128` 放大 2×）对齐脚底基线后的 待机 / 睡眠 f0 / 睡眠 loop / 招手 wave / 运动休闲 f0 对比。可直接看到 sport 睡眠 f0 的头部与身体明显变宽变圆，而 training / rest 睡眠略偏小、review 基本一致。
- `live-sport-idle-sleep-wake.png`：Edge Headless 实机 Canvas 透明底像素序列（待机 → sleep f0 → f3 → f9 → f11 → 熟睡循环 → 唤醒后）。

## 素材级指标（按实机 visualSize=128 折算）

| 穿搭 | 基准待机 高/宽/头宽 (px) | 睡眠 f0 高/宽/头宽 (px) | 宽相对待机 | 头宽相对待机 | 判断 |
|---|---|---|---|---|---|
| sport | 112.0 / 58.9 / 51.2 | 112.6 / 77.7 / 69.5 | **+32.0%** | **+35.7%** | 另一套大头圆脸模型，画风/头身比不一致 |
| training | 112.6 / 62.7 / 54.4 | 112.9 / 57.5 / 50.2 | −8.4% | −7.7% | 模型接近但略小 |
| review | 112.6 / 62.7 / 54.4 | 112.6 / 66.0 / 56.9 | +5.2% | +4.5% | 基本一致 |
| rest | 112.6 / 62.7 / 54.4 | 112.6 / 57.1 / 49.7 | −9.0% | −8.6% | 模型接近但略小 |

### sport 睡眠 16 帧头宽序列（px，按 128 绘制）

`f0 69.5, f1 72.0, f2 71.6, f3 66.4, f4 69.5, f5 66.8, f6 68.2, f7 67.7, f8 65.5, f9 71.8, f10 74.9, f11 74.0, f12 73.1, f13 71.4, f14 71.8, f15 72.0`

- 最小 65.5（f8）、最大 74.9（f10），最大/最小约 **1.14×**；包含躺姿/遮挡影响，但 f10–f15 脸部本身比 f0–f8 更宽更圆，接触表中也可直接看到。
- 主连通域渲染高度相对待机：f0 1.000、f1 0.994、f2 0.997、f3 0.850、f4 0.923、f5 0.888、f6 0.917、f7 0.946、f8 0.911、f9 0.840、f10 0.901、f11 0.911、f12–f15 约 0.89–0.92；蹲/躺/盖被导致高度降低属姿态变化，但结合头宽变大说明并非统一等比缩小。

### 固定行动流 / 摸摸头（素材层）

| 素材 | 头宽范围 vs 本穿搭待机 | 主体高度范围 vs 待机 | 说明 |
|---|---|---|---|
| neutral_wave 4f | 0.99–1.01× | 0.985–1.012× | 稳定，同一模型 |
| happy 4f | 1.05–1.06× | 0.981–1.019× | 脸部略大 5%，动作内跳跃/抬手 |
| angry_pout 4f | 0.98× | 0.984–1.000× | 稳定 |
| sad 4f | 0.93–0.95× | 0.944–1.000× | 头部略小、f2 低头偏低 |
| wave_sport 8f | 1.05–1.06× | 1.000–1.003× | 8 帧自身稳定 |
| wave_training/review/rest 8f | 0.99–1.02× | 1.000–1.006× | 稳定 |
| cheer 8f | 0.98–1.06× | 0.965–1.012× | 跳跃帧高度变化属姿态 |
| headpat 4 套 16f | 0.91–1.07×（手遮挡影响） | 本体 1.000–1.006×；整体 bbox 最大 1.21× | 手进入画面撑大 bbox，本体大小稳定 |
| relax 8f（sport） | 0.96–1.05× | 0.932–1.003× | 素材模型比例基本一致，f5/f6 侧倾属姿态 |

## 运行时缩放（实机采样 + 代码定位）

| 场景 | 代码位置 | 缩放机制 | 实测/计算幅度 |
|---|---|---|---|
| 四套待机呼吸 | `frontend/src/config/xiaoxiOutfits.ts` `resolveXiaoXiOutfitBreathScale`（L295）→ `XiaoXiRigCanvas.vue` `drawOutfitSprite` | 仅 `scaleY`，周期 3200ms | `scaleY 0.988–1.012`（±1.2%），`scaleX=1`；实机 bbox 高 110–114px，宽不变（59 / 63px） |
| sport / rest 睡眠 enter + loop | `XiaoXiRigCanvas.vue` `drawSleepFrame` L382–384 | `uniformScale=(0.985+0.015*settle)*(1+0.008*breathPhase)`；`settle` 随每帧 `frameElapsedMs` 重置，180ms 才回到 1 | enter 每帧 0.985→1.000（1.5% 脉冲，每 250ms 一次）；loop 每帧 0.985→1.008，峰谷 2.3%（实机 f14/f15：0.9864–1.0080） |
| 唤醒 sleep 11→0 | `drawSleepFrame` wake 分支 `settle:false` | 无缩放 | 实机每帧 `scale=1.000` |
| wave 入场缓冲 | `XiaoXiRigCanvas.vue` `drawWaveEntryBuffer` L489 | 先画 `idle_1` 110ms，`1 + 0.012*sin(π·progress)` | 实机峰值 +1.19%（1.0119） |
| wave / happy / cheer / sad / neutral_wave 行动流 | `XiaoXiRigCanvas.vue` `drawCalibratedActionSprite` L531–533 | 每帧 `1 + 0.003*sin(...)` 等比呼吸 | 实机每个可见帧 −0.30%～+0.30% 等比 |
| 运动休闲 relax 8 帧 | `xiaoxiSportRelax.ts` `resolveXiaoXiSportRelaxMotion` L139–186 → `XiaoXiRigCanvas.vue` `drawSportRelaxFrame` L626 | f0 180ms `0.975→1`；f4 `scaleY +1.6% / scaleX −0.6%`；f7 `scaleY +1.0% / scaleX +0.4%`；f2 等比 +1%；`place.png` 放瓶步继承同变换 | 实机 f0 最低 X −1.86% / Y −1.79%；f4 X −0.6%～−0.03% / Y +0.08%～+1.6%；f7 X +0.01%～+0.4% / Y +0.03%～+1.0% |
| training / review 程序化动作 | `frontend/src/pet/xiaoxiOutfitActionFx.ts` 关键帧表 | `scaleX` 0.985–1.015、`scaleY` 0.974–1.015，叠加 offsetY/rotation | sad 最低 scaleY 0.974（−2.6%）、happy 1.015×1.01、cheer scaleX 0.99–1.01、relax scaleY 1.012 |

> 注：`XiaoXiRigCanvas.vue` 主睡眠配置中 `syntheticMotion:false` 的只有 training 与 review；sport 与 rest 默认走合成缩放，因此同样存在每帧 0.985→1.008 脉冲。学习服 20 帧 `syntheticMotion:false`，睡眠固定 scale=1。

## 为什么当前素材校准没兜住

`XIAO_XI_SLEEP_DRAW_HEIGHT_RATIO = (176/200) * (378/313)` 只把“站立帧内容高度”对齐到待机的 0.88×visualSize（112.64px），**只校了高度、没有校头身比和头宽**；sport 睡眠源图本身头部/身体都更宽，等比缩放只会把高度对齐而把宽度放大 +32%，非等比压窄会直接破坏画风。因此素材层问题需要重做/重绘素材或换回与待机同源的睡眠帧，程序层缩放只能修正“动作中忽大忽小”的脉冲。

## 建议处理优先级

1. **P0（素材）**：重新生成/重绘 sport 16 帧睡眠图，以当前运动装 `idle_1` 为唯一建模基准（同一头身比、脸型、眼睛/刘海、卫衣/短裙/臂带/叶子配饰），逐帧保持头部宽度与待机一致（建议目标头宽 51.2±2px、站立身高 112px，允许蹲/躺姿态改变 bbox 高但不改变头宽）；或暂时回退到原 sport 睡眠素材，避免明显串模型。重做后需再跑 `audit_xiaoxi_scale.py` / 接触表复核 16 帧头宽波动 ≤±3%。
2. **P1（程序，改完即可消除“动作中缩放”）**：
   - `drawSleepFrame`：去掉每帧重置的 `0.985 + 0.015*settle` 入场缩放（enter 和 loop 都只在进入睡眠的整段过渡开头至多做一次，或 `settle` 不再随帧重置）；熟睡呼吸 ±0.8% 若追求绝对等比稳定可移除或只保留极小的整体起伏。
   - `drawWaveEntryBuffer`：去掉 1.012 的入场放大缓冲（或改为仅 1 倍交叉切换）。
   - `drawCalibratedActionSprite`：去掉 `±0.3%` 的 scale 呼吸，改为纯位移/旋转或 0。
   - `resolveXiaoXiSportRelaxMotion`：去掉 f0 的 0.975→1 settle；将 f4/f7 的非等比 `scaleX/scaleY` 改为 1（保留 offsetY/rotation 姿态）。
   - `resolveXiaoXiOutfitBreathScale`：如果要求待机也完全不变形，改为固定 1（或仅保留极小的等比呼吸）。
   - training/review 程序化动作的 `scaleX/scaleY` 同步按等比化/去缩放处理（保留位移、旋转）。
3. **P2（可选）**：把其余的 training / review / rest 睡眠素材站立帧头宽微调（−8%～+5%）纳入下次素材统一；并把本次“基准对比/实机缩放”脚本收敛为固定测试，防止后续素材替换再次串模型。

## 复现与明细

- `summary.json`：上表核心折算值。
- `live-report.json`：实机逐帧 `scaleX/scaleY` 范围、bbox 与行动流帧级采样。
- `static-metrics.json` / `static-metrics.txt`：素材像素指标（所有帧 bbox、头宽、面积、脚底中心）。
- `tools/audit_xiaoxi_scale.py`、`tools/make_scale_sheets.py`：静态像素审计与接触表生成脚本；`tools/audit_live_xiaoxi.mjs`、`tools/audit_live_shots.mjs`：Edge Headless 实机采样与截图脚本（Fixtures 拦截 `/api/*`）。
