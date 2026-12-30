# 小析桌宠散步帧「来回鬼畜摆动」修复验证证据

日期：2026-12-30　账号：`student_a`　环境：前端 5173 + 后端 18080　视口：1440×900

## 问题与根因

1. **横向注册点不一致（主因）**：12 帧雪碧图切片只统一了脚底基线 y≈307，没有统一横向重心。对齐前 320 画布头部 alpha 加权中心：idle≈171.2、walk1≈164.2、walk2≈154.0、run≈145.9；walk1/walk2 交替时整身约 10.2px 横跳（渲染 96px 时约 3px），朝左 `scaleX(-1)` 围绕画布中心翻转会再放大跳位，视觉上就是左右来回鬼畜摆动。
2. **步态切帧频率过高（次因）**：12 帧图集把内部 `walk_1..4` 映射为 `walk1/walk2` 两帧，但循环仍按原 64 帧 `150ms/帧` 播放，两个可见帧每 150ms 就切换一次（完整步态周期 300ms，原语义为 600ms），频率翻倍加重抖动感。

## 修复

- 新增 `frontend/scripts/align_xiaoxi_pet_frames.py`：备份原始帧到 `.runtime/xiaoxi-pet-frames-backup-20261230/`，对全部 12 帧取最大连通域顶部 42% 区域（头/上躯干）做 alpha 加权横向质心，统一平移到 x=160，纵向 y 基线不变；重新写出 `frontend/public/static/assistant/pet/frames/xiaoxi-pet-*.png` 并按 `XIAO_XI_PET_FRAME_IDS` 顺序重建 3×4 图集 `frontend/public/static/assistant/pet/xiaoxi-pet-sheet.png`（960×1280，单格 320×320）。脚本幂等（始终从备份派生）。
- `frontend/src/config/xiaoxiFrames.ts`：`ATLAS_VERSION` 更新为 `v=20261230-align1` 破缓存。
- `frontend/src/composables/useXiaoXiPet.ts`：`walk` 循环固定 `WALK_STEP_INTERVAL_MS = 200ms` 步进（落在 160–220ms 目标区间），替代原 150ms 高频切帧；`run` 与其他循环节奏不变。转向驻留期间暂停步态并回 `idle` 帧缓冲。
- `frontend/src/composables/__tests__/useXiaoXiPet.test.ts`：散步交替断言由 150ms 同步为 200ms。

## 实测结果

- 单元测试：`useXiaoXiPet.test.ts` 6 项通过；`XiaoXiPet` 5 + `xiaoxiFrames64` 6 + `xiaoxiFrames` 6 共 17 项通过；`vue-tsc --noEmit` exit 0。
- 对齐后头部锚点（320 画布，alpha>32）：idle 160.25、walk1 160.24、walk2 160.03、run 159.89，最大偏差 **0.36px**；bbox 分别为 [68,12,253,307]、[73,12,251,307]、[70,12,247,307]、[71,12,261,307]，均未裁切。
- 真实 Edge 验收：`tests/e2e/xiaoxi_pet_walk_jitter_verify.mjs` exit 0
  - `renderMode=sprite`，背景图 `xiaoxi-pet-sheet.png?v=20261230-align1`；
  - 30 次 50ms 采样：`framesSeen=['walk2','walk1']`，背景位置 `100% 0%` / `50% 0%` 一一对应；
  - 位移 `totalDx=-121.83`、`reversals=0`、`maxStepBack=0`，无反向抖动；
  - 单帧停留实测均值 **190.2ms**（50ms 采样误差内，目标 200ms），`badAlternation=0`；最新转向驻留、200ms 步进与睡眠 ZZZ / 苏醒过渡验证见 `docs/evidence/xiaoxi-pet-sleep-walk-20261230/`；
  - 停靠栏内 `left 1179.17..1275.17`、`top 796`、`bottom 892`，视口 1440×900，无溢出；
  - `errors=[]`。

## 证据文件

- `00-before-after-align.png`：idle/walk1/walk2/run 对齐前（上）对齐后（下）对比。
- `01-walk1.png`、`02-walk2.png`：真实页面抓到的两帧特写。
- `03-full-walking-1440.png`：1440×900 全页散步实拍。
- `result.json`：上述测量原始结果。