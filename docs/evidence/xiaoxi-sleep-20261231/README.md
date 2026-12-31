# 小析休息 / 睡觉模式 8 帧雪碧图接入（2026-12-31）

## 资源预处理

- 输入：`C:/Users/ASUS/Desktop/1/xiaoxi_sleep_8frames.jpg`（1344×756，4 列 × 2 行，纯白底）。
- 脚本：`frontend/scripts/preprocess_xiaoxi_sleep.py`
  - 仅从四边泛洪去白底（`min(R,G,B) ≥ 236` 且通道极差 ≤ 16），保留被描边包围的白色短裤、袜子、枕头、被子与高光；浅色边缘 1px 羽化并清理孤立噪点。
  - 原图实际内容行/列与名义 336×378 网格并不对齐（行间隔 y=393–411，列间隔 x=327–355 等），脚本按去背后的空白投影自动识别 4×2 区域，再归一化到 336×378 统一画布：
    - 8 帧共用同一水平偏移（第 0 帧 alpha 加权重心对齐 x=168），保留帧间原始相对位置；
    - 每帧内容底边对齐基线 y=370，站立 / 坐姿 / 躺姿共用同一地面线。
  - 产出：`public/assets/sleep/xiaoxi_sleep_sheet.png`（1344×756 RGBA）、`sleep_0.png`~`sleep_7.png`（336×378 RGBA）、`manifest.json`（帧坐标 + 两段式时序 + 校验统计）。
- 构建期自检：8 帧非空、四角透明、基线均为 370、内部白色像素 6845–12386、相邻帧差异 3973–72814 像素。

## 前端接入

- 新增 `frontend/src/config/xiaoxiSleep.ts`
  - 雪碧图/时序常量：入睡 `0→1→2→3→4` 每帧 520ms（2600ms），熟睡循环 `5→6→7` 每帧 800ms，唤醒 `4→3→2→1→0` 每帧 250ms。
  - `XiaoXiSleepAnimator` 纯时间驱动两段式 FSM：不创建任何 setTimeout/setInterval/rAF，仅由渲染循环以钳制 dt 推进；`activate/deactivate` 幂等，快速重复触发只重置同一套状态；入睡中途退出时从当前帧往回落；`reset` 供拎起/拖拽硬重置。
  - `resolveXiaoXiSleepDrawRect`：按 `visualSize` 计算固定整数像素绘制矩形，站立帧角色高度与穿搭待机帧一致（176/200），底部基线 y=370/378 对齐脚底。
- 修改 `frontend/src/components/XiaoXiRigCanvas.vue`
  - 在现有 `isResting || isSleeping` 判定后接入：休息模式 / 闲置自动入睡（120s）共用同一睡觉动画；退出时播放唤醒回退再切回穿搭精灵图；拎起/拖拽时硬重置让位（拖拽帧优先）；睡觉贴图未就绪时回退既有穿搭待机帧，不阻塞行动流等其他动作。
  - 并行会话新增的行动流绘制保持原优先级（行动流播放期间先绘制行动流），睡觉动画继续由 rAF dt 推进、播完无缝接管。
- 兼容性处理：`tests/e2e/xiaoxi_outfit_no_bleed_verify.mjs` 与 `xiaoxi_outfit_all_verify.mjs` 允许 rest 状态绘制 `Bitmap:1344x756` 睡觉雪碧图（其余状态仍只允许当前穿搭精灵图，无旧 rig 串装）。

## 验证

- 单测：`src/config/__tests__/xiaoxiSleep.test.ts` 10 项通过（时序区间、资源尺寸/清单一致、单元格映射、绘制矩形整数/稳定、进入→循环、唤醒、中途退出、快速重复触发、reset/大步长结转、长时循环节奏）。
- 类型检查：`npm run typecheck` exit 0。
- 构建：`npm run build -- --emptyOutDir false` 成功，`dist/assets/sleep/` 与 `public/assets/sleep/` 哈希一致（`aade3c2a6ce4…`）。
- 全量 Vitest：98 文件 / 852 项中 847 通过；5 项失败均在并行会话修改中的 `XiaoXiAssistant.test.ts`（拖拽失焦/散步 walking 类，与睡觉动画无关）；`xiaoxiSleep.test.ts` 10/10 通过。
- 实机（Edge headless 1280×720，Vite dev + mock `/api`）：`tests/e2e/xiaoxi_sleep_verify.mjs` `ALL_OK=true`，`badResponses=0`、`consoleErrors=0`：
  - 入睡序列 `0,1,2,3,4,5,6,7,5,6,7,5`，停留 `436 / 518 / 517 / 518 / 518 / 801 / 802 / 802 / 802 …ms`（均值入睡 501ms、熟睡 802ms）；
  - 唤醒序列 `4,3,2,1,0`，停留 `267 / 251 / 250 / 251ms`（均值 255ms），随后切回 `Bitmap:1600x800` 穿搭精灵图；
  - 全程睡觉帧绘制矩形恒为 `1181,594,103,116`（整数像素、源单元格严格 336×378 对齐），无缩放抖动；
  - 快速开关（入睡中关闭→回落中重新开启）：`0,1,2,3,4,3,2,0,1,2,3,4`，重新开启后仅一套 `0→1→2→3→4`，无叠加；
  - 睡觉雪碧图请求 200，无 404。
- 回归：`xiaoxi_outfit_no_bleed_verify.mjs` `ALL_OK: true`（7 阶段）；`xiaoxi_outfit_all_verify.mjs` 72/72 项通过（`ALL_OK: true`）。

## 文件

- `docs/evidence/xiaoxi-sleep-20261231/report.json`
- `docs/evidence/xiaoxi-sleep-20261231/frame-0.png` ~ `frame-7.png`（入睡/熟睡逐帧截图）
- `docs/evidence/xiaoxi-sleep-20261231/02-sleep-loop.png`、`03-after-wake-outfit.png`

## 未验证 / 说明

- 闲置 120s 自动入睡与休息模式共用同一 `isSleeping` 判定和睡觉动画绘制分支，未单独等待 120s 做实机计时；单测覆盖 FSM 全程。
- 未实测 Firefox / Safari；未改后端、数据库、权限与评分；未提交。
