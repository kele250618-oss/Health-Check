# 小析 4 套穿搭精灵图构建与接入（2026-12-31 17:10～17:35）

## 素材与脚本

- 素材目录：`C:/Users/ASUS/Desktop/1/小析二次元三视图与走路模板/`（sport 4 帧待机/走路/掉头/5 帧转身；training/review/rest 5 帧建模雪碧图 + 4 帧走路）
- 构建脚本：`frontend/scripts/preprocess_xiaoxi_outfits.py`（PIL + numpy）
  - 纯白背景：从四边泛洪（min(R,G,B)≥236 且极差≤16），仅移除与边缘连通的近白像素，内部白色卫衣/袜子/眼白保留；边界 1px 按亮度羽化 + 预乘 alpha LANCZOS 缩放。
  - 切帧：水平非透明列投影切分；≤2px 细缝合并；按区间宽度占比分摊 4/5 帧数，在等分位置 ±35% 帧宽窗口取谷值切点（修复 3 帧黏连时中点切在中间帧上的问题）。
  - 归一化：同一张源图共用一个等比缩放系数（最高帧=176px、最大宽≤188px），每帧写入 200×200 透明画布，内容底行对齐 `baselineY=189`，水平按 alpha 加权重心对齐 `x=100`；基线以下强制透明。
  - 输出：`frontend/public/assets/outfits/{sport,training,review,rest}/spritesheet_all.png`（1600×800 RGBA，8×4 格）+ `manifest.json`，以及 `frontend/public/assets/outfits/outfits_manifest.json`。
- 重跑：`python frontend/scripts/preprocess_xiaoxi_outfits.py`

## 4 套穿搭状态映射表（各 29 个帧名，8×4 格内 24/13 个唯一单元格）

| 状态/动画 | fps | sport | training / review / rest |
| --- | --- | --- | --- |
| `idle`（4 帧循环，仅 `idle_1..4`） | 3.5（sport）/ 3.0 | `小析_静止状态_4帧呼吸眨眼.jpg` 4 帧原序 | 5 帧建模雪碧图第 3 帧（正面）复用 4 次；绘制层绕脚底基线 ±1.2% 呼吸 |
| `walk_r`（4 帧） | 8 | `小析_走路姿势模板_4帧.jpg` 原序 | `小析_<装>_走路姿势模板_4帧.jpg` 原序 |
| `walk_l`（4 帧） | 8 | `小析_走路姿势模板_朝左_4帧.jpg` 原序 | `walk_r` 4 帧水平镜像（锚点/基线不变，已逐像素校验） |
| `bump_turn_right`（右边界掉头：`bump_r_brake→bump_r_pivot→turn_front→turn_l`，160/130/110/120ms） | 9 | `触碰边界掉头_右转左_4帧` 第 1–3 帧 + 第 4 帧（左向收势） | 5 帧图 `右正侧(f4)→3/4右(f3)→正(f2)→3/4左(f1)` |
| `bump_turn_left`（左边界掉头：`bump_l_brake→bump_l_pivot→turn_front→turn_r`） | 9 | `触碰边界掉头_左转右_4帧` 第 1–3 帧 + 第 4 帧 | 5 帧图 `左正侧(f0)→3/4左(f1)→正(f2)→3/4右(f3)` |
| `turn_right_to_left`（5 帧：右正侧→3/4右→正→3/4左→左正侧） | 9 | `转身帧图_5帧_基于最新原图.jpg` 反序（f4→f0） | 5 帧建模图反序（f4→f0） |
| `turn_left_to_right`（5 帧：左正侧→3/4左→正→3/4右→右正侧） | 9 | `转身帧图_5帧_基于最新原图.jpg` 正序（f0→f4） | 5 帧建模图正序（f0→f4） |

5 帧建模图原始顺序统一约定为 `[左正侧 f0, 3/4左 f1, 正面 f2, 3/4右 f3, 右正侧 f4]`。

## 前端接入

- 新增 `frontend/src/config/xiaoxiOutfits.ts`：清单类型、`/assets/outfits/outfits_manifest.json` 预加载与 4 张精灵图解码（`createImageBitmap`，失败回退 `<img>`；vitest 环境直接跳过不发起请求）、canonical 穿搭 id 映射（`casual→training`、`study→review`）、行走 3 拍 → 4 帧映射、掉头帧键校验、待机帧索引与呼吸系数。
- 修改 `frontend/src/components/XiaoXiRigCanvas.vue`：新穿搭精灵图是可见桌宠的**唯一视觉来源**，不再加载/绘制 `/characters/xiaoxi/parts/*.png` 旧 rig 与 `/characters/xiaoxi/walk.png`（避免换装后拖拽或功能交互串出其他服装）：
  - 掉头/转身（`patrolState=turn` 或 `bump_*/turn_*` 帧键）→ 清单掉头帧；
  - 行走 → 按朝向取 `walk_l/walk_r` 4 帧（3 拍 360ms 均匀映射 4 帧，每帧 90ms）；
  - 拖拽 / 休息（`activityMode=rest`）/ 睡眠 → 当前穿搭 `idle_1` 静态帧（静态待机帧保留绕脚底基线的呼吸，拖拽时取消呼吸），绝不回退旧 rig；
  - 其余待机 → `idle` 4 帧循环（静态待机帧叠加绕脚底基线的呼吸缩放）；
  - 精灵图未就绪时画布清空，不显示其他服装；每帧 `clearRect` 清屏；位置/朝向/状态/帧进度仍唯一来自 WalkController；换装只改当前帧读取的 outfit 贴图，不重置任何状态；掉头一次性过渡由 WalkController 的 `turn` 状态锁（520ms）驱动，渲染层不重复触发。
- 新增 `resolveXiaoXiOutfitDisplayFrame()`（`src/config/xiaoxiOutfits.ts`）收敛上述帧决策，单测覆盖 4 套穿搭 × 拖拽/休息/睡眠。

## 验证结果

- 资源独立校验（`validation.json`，`ALL_OK=true`）：4 套均为 1600×800 RGBA PNG、透明率 83.4%/91.7%/91.4%/91.4%、四角 alpha=0、29 个帧名全部在网格内且底行=189、无基线以下像素；`walk_r` 4 帧互不相同；`training/review/rest` 的 `walk_l` 与 `walk_r` 逐像素水平镜像；`sport` 为独立左向素材。
- 实机 Edge headless（`tests/e2e/xiaoxi_outfits_verify.mjs`，`verify-live.json`）：4 套 canonical 穿搭（sport/casual/study/rest）分别验证待机、行走、掉头，共 9 个资源请求全部 200（`outfits_manifest.json` + 4×manifest + 4×spritesheet），**404=0、badResponses=0、consoleErrors=0**；每个状态画布在 FAB 区域均有非透明像素（待机 4160–4411、行走 3399–3582、掉头 3202–3313），截图见 `live-<outfit>-{idle,walk,turn}.png`，4 套外观肉眼可辨。
- 单测：新增 `src/config/__tests__/xiaoxiOutfits.test.ts`（5 项：清单/目录/PNG 尺寸、帧坐标与动画映射、id 归一化、3 拍→4 帧映射、帧键与呼吸/索引边界）。全量 `npm test`：93 文件 / 807 项通过（首次运行时 `sessionRevalidation.test.ts` 2 项因并发负载时序抖动，单独与整体重跑均通过）。
- `npm run typecheck` exit 0；`npm run build` exit 0（25.22s，`dist/assets/outfits/**` 已随 public 一起拷贝）。
- 清理：`docs/evidence/xiaoxi-outfits-20261231/qa-*.png` 为合成预览、`_zoom-idle1.png` 为去背 4 倍放大检查。

## 追加修复：换装后拖拽 / 功能交互串出其他服装（17:36～17:45）

- **现象与复现**：`review`（复习装）待机时画布只绘制新穿搭精灵图（`Bitmap:1600x800`）；一旦拖拽桌宠或进入休息模式，画布 drawImage 来源全部变为 `/characters/xiaoxi/parts/*.png` 旧 rig 部件（成女比例、另一套服装），拖拽结束后恢复新穿搭，形成明显串装。原因：`XiaoXiRigCanvas.vue` 原条件 `if (outfitPack && !isDragging && !isResting && !isSleeping)` 在拖拽/休息/睡眠时跳过新精灵图并回退旧 rig 与 `walk.png`。
- **修复**：
  - `frontend/src/components/XiaoXiRigCanvas.vue`：移除 `XiaoxiRigRenderer` 与 `walkSheet` 的加载/绘制（不再请求 `/characters/xiaoxi/parts/*`、`/characters/xiaoxi/walk.png`），4 套穿搭精灵图成为唯一视觉来源；精灵图未就绪时画布清空，不显示其他服装；拖拽 / `activityMode=rest` / 睡眠统一取当前穿搭 `idle_1` 静态帧（静态待机帧保留绕脚底基线呼吸，拖拽时取消呼吸），位置/朝向/状态/帧进度仍唯一来自 `WalkController`，换装不重置状态。
  - `frontend/src/config/xiaoxiOutfits.ts`：新增 `resolveXiaoXiOutfitDisplayFrame()` 收敛帧决策（掉头 → 行走 → 拖拽/休息/睡眠静态待机 → 待机循环），杜绝旧 rig 回退分支。
  - `frontend/src/config/__tests__/xiaoxiOutfits.test.ts` 新增 1 项（4 套穿搭 × 拖拽/休息/睡眠均取当前穿搭 `idle_1` 且帧坐标存在）；`frontend/src/components/__tests__/XiaoXiAssistant.test.ts` 同步移除旧 `/characters/xiaoxi/walk.png` 预加载断言。
- **实机回归**：新增 `tests/e2e/xiaoxi_outfit_no_bleed_verify.mjs`（hook `xiaoxi-rig-canvas` 的 `drawImage` 来源），覆盖 7 个阶段：复习装待机 → 拖拽中 → 拖拽后 → 休息模式 → 运动休闲 → 切换休息装 → 休息装拖拽中。结果 `legacySources=0`、`failedChecks=[]`、`badResponses=0`、`consoleErrors=0`、`ALL_OK=true`；每阶段仅绘制 `Bitmap:1600x800` 且 FAB 区域非透明像素 ≥100；截图见 `no-bleed/01..07-*.png`，报告 `no-bleed/report.json`。
- **全量复验**：前端 Vitest 93 文件 / 808 项通过，`vue-tsc --noEmit` exit 0，`vite build` 成功；后端 `./mvnw verify` 35 测试类 / 269 用例通过（0 errors / 0 failures，独立测试库 `health_check_test`）。

## 追加校验：4 套穿搭全功能状态精确防串装（18:16～18:20）

- **校验脚本**：新增 `tests/e2e/xiaoxi_outfit_all_verify.mjs`。Hook `createImageBitmap` 用 `WeakMap` 将每张精灵图 `blob.size` 绑定到解码后的 `ImageBitmap`（4 张 PNG 大小互不相同：`sport=745137`、`training=512520`、`review=532341`、`rest=512592`），再 hook `xiaoxi-rig-canvas` 的 `drawImage`，把每一次真实绘制精确归因到具体套装，解决旧脚本只能识别 `Bitmap:1600x800` 而无法区分套装的问题。
- **覆盖范围**：4 套 canonical 穿搭（sport / casual→training / study→review / rest）各 18 个阶段，共 **72 项**：待机、拎起拖拽 5 阶段（grab / 左晃 / 右晃 / 悬停 / 落体）、休息模式、休息态拖拽 5 阶段、休息态切走再切回、休闲模式、右边界巡逻与掉头、助手面板 `<img>` 来源、跨页面导航（`/student/history` → `/student`）后穿搭保持。
- **结果**：`72/72 passed`、`failedChecks=[]`、`badResponses=0`、`consoleErrors=0`、`ALL_OK=true`；每阶段画布只绘制当前穿搭精灵图，FAB 区域非透明像素 ≥100；助手面板 `<img>` 在 4 套下分别只指向 `wardrobe/{sport,casual,study,rest}/f10.webp`，无跨服装引用。证据见 `all-outfits/report.json` 与 `all-outfits/*.png`。
- **环境说明**：校验期间发现 Vite dev server 模块缓存返回空内容（`/src/config/xiaoxiOutfits.ts` 编译结果为空），已重启 `npx vite --host 127.0.0.1 --port 5173 --force` 恢复；前端全量 Vitest 94 文件 / 821 项、`vue-tsc --noEmit` 均通过。

## 追加校验：衣柜体系 4 套服装 DOM + Canvas 双重精确防串装（18:09～18:25）

- **校验脚本**：新增 `tests/e2e/xiaoxi_wardrobe_all_verify.mjs`。按图片 URL 精确归因 DOM 形象来源：`wardrobe/<sport|casual|study|rest>/fXX.webp|png`（64 帧）、`pet/wave/<sport|training|review|rest>/fXX.webp|png`（8 帧招手）、`/static/assistant/xiaoxi-{idle,happy,remind,rest}.png`（四套共享基础头像 + 配饰叠加，设计如此）；同时复用 `WeakMap(blob.size → ImageBitmap)` 归因 `xiaoxi-rig-canvas` 的每一次绘制。
- **覆盖范围**：衣柜 4 套（sport / casual / study / rest）× 16 阶段 = **64 项**：基础态、7 个动作帧预设（auto / calm / walking / wave / focus / cheer / rest）、戳一戳、摸摸头、拖拽后、休息 / 休闲 / 巡逻、换装切走再切回。
- **结果**：`64/64 passed`、`failedChecks=[]`、`badResponses=0`、`consoleErrors=0`、`brokenImages=0`、`ALL_OK=true`。每阶段 DOM 图片与 Canvas 精灵图均只属于当前服装或共享头像，无跨服装残留。证据 `wardrobe-all/report.json`。
- **口径说明**：新 4 套精灵图（sport/training/review/rest）与衣柜 4 套（sport/casual/study/rest）为两套共存资源，canonical id 映射 `casual→training`、`study→review`；两轮精确归因共 **136 项**全部通过，未发现任何服装串装。
