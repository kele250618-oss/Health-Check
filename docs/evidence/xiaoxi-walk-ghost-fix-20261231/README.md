# 小析散步「抽搐与重影」修复（2026-12-31）

> 目标：修复网页版小析（XiaoXi）散步时的跳帧抽搐、背景切回瞬移、暂停残影/重影、亚像素发虚与脚底基线跳动；不改后端、权限、评分规则与 AI 抽屉布局。
> 素材沿用附件分镜表（XiaoXi Complete Walk + Boundary-Bump Turn Frames，2 组 × 10 帧，`Baseline y=189`、200×200 RGBA 透明）已切出的 13 帧：`walk_r_1..3`、`walk_l_1..3`、`bump_r_brake/pivot`、`bump_l_brake/pivot`、`turn_front`、`turn_l`、`turn_r`；未新增/重绘任何角色图片。

## 1. 根因与修复对应

| 用户定位的根因 | 修复方式 |
| --- | --- |
| 区间过大，普通散步混入 `bump_*_brake` / `bump_*_pivot` / `turn_front` / `turn_r` / `turn_l`，跳帧并误入突变帧 | 行走与边界碰撞转向严格拆分为独立状态：`WALK_LEFT` / `WALK_RIGHT` 只循环 3 帧（`walk_l_1→l2→l3`、`walk_r_1→r2→r3`）；`bump/turn` 只属于 `BUMP_TURN_LEFT` / `BUMP_TURN_RIGHT`。新增运行时守卫 + 单测 + 浏览器采样三重断言。 |
| 帧间隔与位移耦合、缺少 dt 钳制，后台切回/大间隔单步跨多帧、位移突变 | 位移 `x` 仍按连续 dt 积分，但动画帧改由独立时间时钟驱动：默认 **120ms/帧**（可配置，钳制在 **80–200ms**）；状态切换时 `elapsed=0` / `frameIndex=0`；统一 `dt ≤ 0.05s (50ms)`（FSM、WalkController、渲染 rAF 三处一致），单步最多前进 1 帧。 |
| 清屏/坐标系/锚点不一致导致重影、上下跳动 | `PetRenderer` 每帧用画布像素坐标（逻辑宽高 × DPR）整幅 `clearRect`；绘制后显式复位 `globalAlpha=1`、`globalCompositeOperation='source-over'`；`PetCanvasRenderer` 在暂停（抽屉/隐藏/收边/后台标签）时立即清屏一次；锚点与脚底基线统一 `Baseline y=189 (189/200)`；锚点、平移、目标矩形全部 `Math.round` 取整；眼睑复用同一取整矩形。 |

## 2. 修改文件与关键改动点

| 文件 | 关键改动 |
| --- | --- |
| `frontend/src/pet/PetAnimationFSM.ts` | 新增 `PET_DT_MAX_SECONDS=0.05`、`clampPetDeltaMs/Seconds`；新增独立巡逻状态 `PET_PATROL_STATES`（`IDLE / WALK_LEFT / WALK_RIGHT / BUMP_TURN_LEFT / BUMP_TURN_RIGHT`、`BUMP_TURN_LEFT`/`BUMP_TURN_RIGHT` 直接常量）；新增 `PetPatrolStateMachine`（状态切换重置 elapsed/frameIndex；`advanceWalk` 仅 WALK 状态推进；默认 120ms、限幅 80–200ms、dt 50ms 钳制）；`PetAnimationFSM.update` 统一 dt 钳制。 |
| `frontend/src/config/xiaoxiPatrol.ts` | `XIAOXI_PATROL_SEQUENCE` 行走循环改为 3 帧×120ms；新增 `XIAOXI_PATROL_STATE_SEQUENCES`（`WALK_*` 仅 walk 帧、`BUMP_TURN_*` 仅 bump/turn 帧）、`XIAOXI_PATROL_WALK_FRAME_KEYS` / `XIAOXI_PATROL_BUMP_TURN_FRAME_KEYS` 与判定函数；`BUMP_TURN_RIGHT`=右边界碰边后左转（`bump_r_*→turn_l`），`BUMP_TURN_LEFT`=左边界碰边后右转（`bump_l_*→turn_r`）；旧图集回退步态改为 3 拍 `walk_1/walk_2/walk_1`。 |
| `frontend/src/pet/walkController.ts` | 以 `PetPatrolStateMachine` 取代“每 11px 切拍”的距离驱动：行走帧只按 dt 时钟推进，位移与换帧解耦；状态切换/起步/触边/驻留/暂停均重置累加器；触边进入 `BUMP_TURN_*` 后 `vx=0`、`x` 固定、禁止反向滑行，520ms 转身完成才翻面/改速度符号并进入新的 `WALK_*`；`dt` 钳制 50ms；`walkFrameMs` 可配置并钳制；快照新增 `patrolStateId / walkElapsedMs / walkFrameElapsedMs / walkFrameMs`。 |
| `frontend/src/composables/useMascotPet.ts` | 暴露 `patrolStateId / walkElapsedMs / patrolWalkFrameElapsedMs / patrolWalkFrameMs`，新增 `patrolWalkFrameMs` 选项并透传控制器；`patrolState` 旧字段保留兼容。 |
| `frontend/src/pet/renderer.ts` | 每帧像素级整幅清屏并记录自检快照；绘制前后显式复位 `globalAlpha=1` / `globalCompositeOperation='source-over'`；锚点/平移/目标矩形 `Math.round`；巡逻帧按 `189/200` 脚底基线绘制；新增 `renderDebug`（清屏矩形、alpha/composite 复位、取整对齐、脚底基线）。 |
| `frontend/src/pet/renderMath.ts` | 新增 `roundPoseDrawRect`（left/top/width/height 取整，宽高 ≥1）。 |
| `frontend/src/components/PetCanvasRenderer.vue` | rAF `dt` 钳制 50ms；暂停（抽屉/隐藏/收边/后台）立即 `renderer.clear()` 一次并标记 `canvasPaused`，恢复后重新绘制；运行时守卫：`WALK_*` 状态只能画 `walk_*`、`BUMP_TURN_*` 只能画 bump/turn，混帧时 debug 下 `console.warn('[XiaoXi] patrol frame/state mismatch')`；调试快照新增 `patrolStateId / walkElapsedMs / patrolWalkFrameMs / patrolFrameGuardOk / patrolClearRect / patrolRenderAlpha / patrolRenderComposite / patrolDrawRect`。 |
| `frontend/src/pet/engine.ts` | `PetDebugSnapshot` 增加上述巡逻/渲染自检字段。 |
| `frontend/public/pet/patrol/{sport,training}/manifest.json`、`frontend/scripts/preprocess_xiaoxi_patrol_pack.py` | 行走时序改为 3×120ms；新增 `walkFrameMs` 与 `states`（`WALK_RIGHT / WALK_LEFT / BUMP_TURN_RIGHT / BUMP_TURN_LEFT / IDLE`），bump/turn 帧从散步循环拆出；切图脚本同步。 |
| 测试 | 新增 `frontend/src/pet/__tests__/patrolGhosting.test.ts`（FSM/时钟/dt/状态拆分，3 项）；更新 `xiaoxiPatrol.test.ts`、`walkController.test.ts`、`PetCanvasRenderer.test.ts`、`rendererPatrolOrientation.test.ts`、`useXiaoXiPet.test.ts`；更新并实跑浏览器脚本 `tests/e2e/xiaoxi_patrol_loop.mjs`。 |

## 3. 最小断言 / 调试日志说明

**自动化断言（Vitest，91 文件 / 785 项通过）**
- 散步期间帧键必须匹配 `^walk_[rl]_[123]$`，状态必须与朝向一致（`WALK_LEFT/WALK_RIGHT`）；长时间巡逻不变量中永不出现 bump/turn 帧。
- 进入 `BUMP_TURN_RIGHT` 的瞬间：`frameIndex=0`、`walkElapsedMs=0`、`vx=0`、`x=maxX`；转身 520ms 内 `x` 恒定、`vx=0`、只出现 `bump_r_brake → bump_r_pivot → turn_front → turn_l`；结束后 `facing=-1`、`WALK_LEFT`、`frameIndex=0`、首帧 `walk_l_1`。
- 帧间隔只由时间决定：每 120ms 切帧；92 与 110 px/s 切帧时刻一致；`dt=1000ms` 只推进 50ms、最多 1 帧；帧间隔配置 160ms 生效，越界自动钳制 80/200ms。
- 渲染：每帧 `clearRect(0,0,canvasWidth,canvasHeight)`（300×300 逻辑 × DPR 2 = 600×600）；绘制后 `globalAlpha===1`、`globalCompositeOperation==='source-over'`；13 帧巡逻目标矩形全部整数对齐；脚底本地像素行 `footBaselineY` 13 帧完全一致且距基线 ≤0.5px；隐藏帧/`clear()` 清空 `lastDraw` 并复位状态。
- 暂停：`PetCanvasRenderer` 隐藏/收边/抽屉时 `clear` 只调用一次；持续暂停不重复清屏；恢复后重新渲染。

**调试字段与日志**
- `window.__xiaoxiPetLiving.engine.getSnapshot()` 可直接读取：`patrolStateId`、`walkElapsedMs`、`walkFrameElapsedMs`、`patrolWalkFrameMs`、`patrolFrameGuardOk`、`patrolClearRect`、`patrolRenderAlpha`、`patrolRenderComposite`、`patrolDrawRect`（含 `footBaselineY/integerAligned`）、`patrolRenderedPose/Key` 等。
- 仅 debug 模式（`xiaoxi.pet.debug.v1=1`）下，若状态与帧区间不匹配会输出 `[XiaoXi] patrol frame/state mismatch` 并携带 `patrolStateId/patrolKey/patrolPose/facing`，不影响生产。
- `PetRenderer.renderDebug` 暴露最近一帧清屏矩形、alpha/composite、最近绘制矩形与脚底基线，供调试台/单测读取。

## 4. 实跑结果

- `vue-tsc --noEmit`：**exit 0**
- 全量 Vitest：**91 文件 / 785 项通过**
- `vite build`：**exit 0（12.41s）**
- `python -m py_compile frontend/scripts/preprocess_xiaoxi_patrol_pack.py`：exit 0
- 浏览器实跑 `tests/e2e/xiaoxi_patrol_loop.mjs`（Edge headless，1280×720 / 1440×900 / 390×844；真实页 + 路由 mock；sport/casual/study/rest 四套穿搭；结果见 `edge.json` 与本目录截图）：

| 视口 | 普通散步帧（双向各 3） | 转身帧 | 故障自检 | 暂停后画布非透明像素 | x 单帧最大跳变 | 4 套穿搭 |
| --- | --- | --- | --- | --- | --- | --- |
| 1280×720 | walk_l_1..3 + walk_r_1..3 | bump_l_* → turn_front → turn_r；bump_r_* → turn_front → turn_l | `faults=[]`（清屏/复位/取整/帧守卫/边界/基线/命中框全过） | 0 | 3.34px | 全部通过，0 errors |
| 1440×900 | 同上 | 同上 | `faults=[]` | 0 | 2.40px | 全部通过，0 errors |
| 390×844 | 同上 | 同上 | `faults=[]` | 0 | 2.21px | 全部通过，0 errors |

> 浏览器采样中 `faults` 覆盖：清屏矩形=画布像素尺寸、`globalAlpha=1`、`globalCompositeOperation='source-over'`、目标矩形整数对齐、WALK 状态仅 walk 帧、BUMP_TURN 状态仅 bump/turn 帧、`patrolFrameGuardOk`、转身 `vx=0`、脚底基线、轨道边界与命中框对齐。暂停验证通过点击 FAB 打开抽屉后读取整幅 Canvas 像素，`nonTransparent=0` 且 `patrolDrawRect=null`。

**复跑命令**
```powershell
cd frontend
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit
node node_modules/vitest/vitest.mjs run
node node_modules/vite/bin/vite.js build
cd ..
node tests/e2e/xiaoxi_patrol_loop.mjs   # 需 5173 前端运行
```

**边界**：未改后端/数据库/权限/评分规则/AI 抽屉；未新增图片资源；转身仍沿用既有 4 段 520ms 节奏与方案 B 预烘焙朝向规则；本轮改动与并行会话的巡逻系统 WIP 一同留在工作区，未提交/未推送。
