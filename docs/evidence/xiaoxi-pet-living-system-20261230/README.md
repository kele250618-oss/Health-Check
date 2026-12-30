# 小析「拟真交互动画系统」验收证据（2026-12-30）

> 本轮按「盘点 → 设计 → 编写测试 → 实现 → 联调验证 → 交付说明」完成桌宠拟真动画改造：**全部实时交互与渲染在 Vue 3 前端**（v5 时间线 FSM + 物理 + Canvas/Sprite Sheet 渲染 + 拖拽/点击/边界 + FPS 调试面板），**Spring Boot 后端仅做状态快照/交互日志/亲密度持久化**（无轮询、无 WebSocket 逐帧指令），未改后端既有业务、评分、权限与 AI 抽屉布局。
> 采集时间：2026-12-30 18:13～18:14（Asia/Shanghai）；环境：Edge headless（Chromium）+ 真实登录 `student_b`（隔离账号）+ 前端 5173 + 后端 18080（V29 已迁移）。
> 说明：共享工作区存在并行会话共同完善桌宠（v5 时间线 FSM / `PetCanvasRenderer` / 行为大脑 `petBehavior` / 穿搭测试等）；本证据为合并后最终态实测。

## 1. 结果总览

| 验证项 | 实际结果 |
| --- | --- |
| 真实浏览器 E2E | `node tests/e2e/xiaoxi_pet_living_verify.mjs`：**62 / 62 检查通过，0 失败、0 错误**（1280×720、1920×1080、reduced-motion、后端不可用、图集失败、调试门控） |
| 前端单测 | `cd frontend && node node_modules/vitest/vitest.mjs run --maxWorkers=2`：**83 文件 / 696 项通过**，exit 0（含新增 FSM/物理/配置校验/渲染度量/同步/调试门控/v5 时间线 FSM 用例） |
| 前端类型/构建 | `vue-tsc --noEmit` exit 0；`vite build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir` exit 0（13.87s） |
| 后端单测 | 新增 `PetStateIntegrationTest`：**10 / 10 通过**（真实 MySQL 测试库 `health_check_test` + Flyway V29）；回归 `ApiIntegrationTest` 16/16、`NewRoleAuthorizationIntegrationTest` 2/2、`PetStateIntegrationTest` 10/10 = **28/28，BUILD SUCCESS**；全量套件 **35 个测试类 / 269 项，0 failures / 0 errors**（并行会话/套件执行期间存在共享 target 竞争，聚合见 surefire-reports） |
| 后端构建 | `backend/.mvnw.cmd -q -DskipTests package` exit 0；fat jar `35,056,525 bytes`（含 `BOOT-INF/classes`），18080 已用新 jar 重启并冒烟通过 |
| 证据文件 | `result.json`（62 项明细与实测值）、28 张实机截图、2 张总览、本 README |

## 2. 关键实测值（E2E）

### 2.1 Canvas 主视觉 / 性能 / DPR / 调试台

- 1280×720：`canvas.width=1280, height=720`（dpr=1，`min(devicePixelRatio,2)`）；非透明采样像素 **1310**（证明实际绘制，非空白）；独立 rAF 采样 **60.7 FPS**、p95 帧间隔 **16.8ms**、最大 16.9ms；调试台显示引擎 FPS **59.9**；Canvas 帧校验和随行走/睡眠呼吸持续变化（非静态贴图）。
- 1920×1080：canvas 1920×1080、非透明像素 1320、引擎 FPS 59.9、rAF 60.7 / p95 16.8ms；DPR=3 时按上限 2 生成（单测 `computeCanvasMetrics` 覆盖 1/2/3/1.25/非法值）。
- Canvas 启用时：`.xiaoxi-fab--living`、旧 DOM 精灵层 `.xiaoxi-fab__mascot` 计算透明度 `0`（保留为 jsdom/旧浏览器降级与无障碍回退层）；透明 FAB 仍承接点击/右键/拖拽指针（canvas `pointer-events:none`）。
- 调试门控：未开启时（无 query/localStorage）`[data-testid=xiaoxi-pet-debug-panel]` 与 `window.__xiaoxiPetLiving` 均不存在、Canvas 正常绘制；设置 `xiaoxi.pet.debug.v1=1`（或 `?xiaoxiPetDebug=1`）后出现面板与引擎句柄；开发环境 `Alt+Shift+P` 可切换。

### 2.2 盖被子 / 睡觉完整链路（`sleep_with_blanket`）

状态序列实测：`seek_blanket → grab_blanket → cover_blanket → sleeping_loop`（随后 `wake_up → walk/idle`）：

| 阶段 | 实测 |
| --- | --- |
| seek_blanket（找被·打哈欠张望） | 桌宠从巡逻位走向被子旁（x 1003 附近），被子在地面 `(907,712)`；pose 序列含 `yawn_stretch/think_q/walk_1/walk_2` |
| grab_blanket（抱被拖回） | 被子被抱起（`blanket.mode=carry`），桌宠抱着被子回到休息点（`*` 实测被 `carry` 样本捕获） |
| cover_blanket（分层盖被） | `mode=cover`，coverProgress 0→100%；绘制顺序：**被子底层（blanket_spread）→ 桌宠 → 被子盖层遮罩（blanket_wrap 下半裁切）**；pose `blanket_spread/blanket_wrap/pillow_hug/sleep_1` |
| sleeping_loop（呼吸循环） | `mode=sleep`、盖 100%；`sleep_1/sleep_2` 2fps 循环 + 呼吸缩放 + 阴影呼吸 + 程序化 zzZ 粒子；Canvas 校验和持续变化；旧 `zzZ…` 气泡（3s 自动收起）实测出现 |
| wake_up（掀被伸懒腰） | `mode=throw`，被子被甩向一侧；`yawn_stretch` 等；实测 900ms 后回到 `walk/idle`，被子回到地面 |
| 睡眠中被打断 | 在 `seek_blanket` 阶段抓起：立即进入 `grabbed`（历史不再出现 sleep 后续状态） |

**持久化（低频同步）**：入睡完成 → 防抖 POST state（`state=sleeping_loop, sleeping=true`，被子坐标同帧）与 interaction `sleep_with_blanket`（+5）；醒来 → `wake_up`（+2）且 `sleeping=false`；全部经真实 `GET /api/pet/state` 断言（含 `blanket.x/y`、`intimacy`、`recentInteractions`）。

### 2.3 拖拽与跌落（`drag_and_drop`）

真实指针拖拽透明 FAB 命中层（Canvas 不拦截指针）：

- `grabbed`：拖动到约 `(699,358)`，引擎进入 grabbed（悬空跟随；朝向翻转；旧 DOM 层保持隐藏）；截图 `1280-06-grabbed.png`。
- 松手 → `falling`：重力加速度下落（`fallingMaxVy=736 px/s`，y 从 358 → 641 → 712），拉伸形变（scaleY>1、scaleX<1）+ 阴影随高度衰减；不越出视口。
- 触地 → `impact_fall`：触地样本命中地面线 `y=712`，最大压扁（scaleY≈0.72、scaleX≈1.26）后回弹恢复；pose `tumble/dizzy_spin/exhausted_pant`；`vy` 由正转负回弹。
- `recover` → `idle/walk`：800ms 爬起拍灰（尘土粒子）；状态回落到地面线，位置持久化。
- 同步：拖拽结束 `drag_drop`（+1）、落地恢复 `fall_recover`（+3），亲密度累计 +4；实测 `recentInteractions` 倒序 `[fall_recover, drag_drop]`。
- **睡眠/fallen 期间再抓取规则**：`falling`/`impact_fall` 不可立即打断；期间发起 `grab` 请求不改变当前状态（`pendingGrab=true`），落地进入 `recover` 时自动衔接 `grabbed`（E2E 实测 `falling → impact_fall → grabbed`，`pendingGrab` 清零）；`fsm.ts`/`physics.ts` 单测另覆盖队列超时失效、recover 可被抓起立即打断、重复/非法切换保护。

### 2.4 调试触发 / 菜单桥接 / 重置

- 调试「触发跌落」：从 `ground-190` 高度释放（`fallingMinY=522`、`fallingMaxVy=458`），完整 `falling → impact_fall → recover → idle`，`fall_recover +3` 落库。
- 调试「重置位置」：`idle`，位置 `(1232, 708)`，FAB `(1184,612,96×96, bottom 708)`（停靠安全角，底边贴地）；`reset_position` 记录（+0）。
- 右键菜单「休息模式」：驱动引擎完整入睡链路（`seek→grab→cover→sleeping_loop`）+ 既有 zzZ 气泡；再次点击 → `wake_up → idle/walk`。
- 1920×1080：调试跌落完整链路 `falling → impact_fall → recover → idle`，末态 `(1592,1072)`；`fall_recover` 落库。

### 2.5 降级与门控

- **后端不可用**（`/api/pet/**` 请求全部失败）：初始化后调试台 `sync=offline`、文案“离线 · 本地降级”；Canvas/FPS（59.9）不受影响；仍完整跑到 `sleeping_loop`；无未捕获异常、无重试刷屏（离线后不再发请求）。
- **图集加载失败**（`spritesheet_all.png` 被拦截）：Canvas 回退为程序化圆润小析（非透明像素 1603，无空白/破图），调试台 `atlasReady=false`；状态机仍跑通 `seek→grab→cover→sleeping_loop`。
- **prefers-reduced-motion**：不自动散步、不占底部停靠栏；`engine.getSnapshot().reducedMotion=true`；程序化旋转/晃动/粒子关闭（`computePoseMotion` 返回单位量）；调试跌落仍可完成物理/恢复链路。
- **调试门控**：生产（`import.meta.env.DEV=false`）一律隐藏；开发环境仅 query/localStorage/全局变量/快捷键开启。

## 3. 截图索引（28 张实机 + 2 张总览）

**总览**：`00-living-overview.png`（1280 核心 16 图）、`00-wide-reduced-fallback.png`（1920/reduced/离线/图集回退 7 图）。

- 1280 睡觉链路：`1280-02-sleep-seek_blanket.png`、`1280-02-sleep-grab_blanket.png`、`1280-02-sleep-cover_blanket.png`、`1280-02-sleep-sleeping_loop.png`、`1280-03-sleeping-loop-zzz.png`、`1280-04-wake-up.png`、`1280-05-wake-idle.png`。
- 1280 拖拽跌落：`1280-06-grabbed.png`、`1280-07-falling.png`、`1280-07-impact_fall.png`、`1280-07-recover.png`、`1280-08-recover-idle.png`、`1280-09-floating-regrab.png`、`1280-10-sleep-interrupted-by-grab.png`。
- 1280 调试/菜单/回退：`1280-01-idle-walk-debug.png`、`1280-11-debug-fall-{falling,impact_fall,recover}.png`、`1280-12-reset-position.png`、`1280-13-menu-rest-zzz.png`、`1280-offline-sleep.png`、`1280-atlas-fallback-sleep.png`。
- 宽屏/动态偏好：`1920-01-living-idle.png`、`1920-02-debug-fall-{falling,recover}.png`、`1920-03-fall-recovered.png`、`1440-reduced-no-debug-panel.png`、`1440-reduced-debug-fall.png`。

## 4. 复跑命令

```powershell
# 前端
cd frontend
node node_modules/vitest/vitest.mjs run --maxWorkers=2     # 83 files / 696 tests
node node_modules/vue-tsc/bin/vue-tsc.js --noEmit          # exit 0
node node_modules/vite/bin/vite.js build --outDir ../.runtime/xiaoxi-pet-build --emptyOutDir   # 13.87s

# 浏览器验收（需 5173 前端 + 18080 后端）
cd ..
node tests/e2e/xiaoxi_pet_living_verify.mjs                # 62/62；默认 student_b，可用 E2E_ACCOUNT 覆盖
# 单场景：$env:E2E_ONLY='1280' | '1920' | 'gate' | 'offline' | 'atlas'

# 后端
cd backend
.\mvnw.cmd -q -Dtest=PetStateIntegrationTest test          # 10/10
.\mvnw.cmd -q "-Dtest=PetStateIntegrationTest,NewRoleAuthorizationIntegrationTest,ApiIntegrationTest" test  # 28/28 BUILD SUCCESS
.\mvnw.cmd -q -DskipTests package                           # fat jar 35,056,525 bytes
```

## 5. 边界与手工验收点

- 仅测 Edge headless（Chromium）1280×720 / 1920×1080 / 1440×900；未跑 Firefox/Safari、真机触屏拖拽、深色主题与人工逐像素目视；Canvas 真实画面（分层被子、压扁回弹、粒子）建议按 §2 截图与 §6 调试按钮人工过目。
- 动画包 v4 素材为程序化缓动 + 单帧/条图组合：被子“分层遮罩”由底层 `blanket_spread` + 桌宠 + `blanket_wrap` 下半裁切实现；待真实美术到位后按 §7 替换即可。
- 后端不可用后进入离线降级，不再重试（避免动画期间刷请求）；刷新页面会重新 GET 一次，后端恢复后自动回到在线。
- 调试面板默认关闭（生产不可见）；手工验收：打开 `http://127.0.0.1:5173/?xiaoxiPetDebug=1` 或在控制台执行 `localStorage.setItem('xiaoxi.pet.debug.v1','1')` 后刷新；页面内 `Alt+Shift+P` 可开关。
- 同步接口依赖登录会话 + CSRF（沿用仓库 web 安全链）；`/api/pet/**` 必须登录（401），POST 缺 CSRF 403；未登录/越权/非法枚举均按仓库 `ErrorResponse` 返回。
- 旧 DOM 精灵层仍保留在 DOM（Canvas 激活时透明隐藏）以兼容既有 83 文件单测与旧 E2E；Canvas 动画循环自身不切换 `<img>.src`、不读写 Vue 响应式状态（调试面板 5Hz 轮询普通字段）。
- 未提交/推送；共享工作区并行会话的 `PetAnimationFSM.ts`/`pet_timeline_v5.json`/`PetCanvasRenderer.vue`/`petBehavior.ts` 等已合并进最终态。

## 6. 调试面板手工验收流程

1. 打开带 `?xiaoxiPetDebug=1` 的页面（或设置 localStorage）；右上角出现“小析 · 拟真动画调试台”，实时显示 FPS、当前状态/姿态/进度、坐标/速度、被子场景、渲染（DPR/Canvas/Atlas）、持久化（在线/离线/亲密度/最近交互）。
2. 点「盖被子睡觉」：观察 `seek_blanket → grab_blanket → cover_blanket → sleeping_loop`，被子从地面被抱起、分层盖好、zzZ 出现；等待 ~1s 后调试台/后端出现 `sleep_with_blanket +5`。
3. 点「唤醒」：`wake_up → walk/idle`，被子甩向一侧，`wake_up +2`。
4. 直接用鼠标拖住右下角桌宠（透明命中层）上移后松手：`grabbed → falling → impact_fall → recover → idle`；调试台速度/坐标可见下落加速与触地；后端 `drag_drop +1`、`fall_recover +3`。
5. 点「触发跌落」：从上方释放，观察完整跌落恢复；点「重置位置」回到停靠安全角。
6. 在 `seek_blanket` 期间抓起桌宠：立即进入 `grabbed`（低优先级被抢占）；在 `falling`/`impact_fall` 期间再次抓起：不立即生效，排队到 `recover` 衔接。
7. 断网/拦截 `/api/pet/**` 后重复 2：动画照常、面板显示“离线 · 本地降级”。

## 7. 替换真实动画包（Sprite Sheet 约定）

**当前资源位置**
- 构建期图集（`PetRenderer` 实际加载）：`frontend/src/assets/mascot/xiaoxi/living/v4/spritesheet_all.png` + `spritesheet.json`；由 `src/pet/animationConfig.ts` 读取元数据/帧表，`src/pet/renderer.ts` 预加载并离屏缓存全部 pose。
- 完整 v4 资源包副本（含 `frames/`、`sheets/`、`preview.html`、`spritesheet.json`）：`frontend/public/pet/v4/`；`pet_timeline_v5.json` 的 `renderer.atlasUrl=/pet/v4/spritesheet_all.png` 与 `fallbackVideo` 占位引用该目录。**替换时两处保持同步**（或仅保留一处并把引用改为同一路径）。

**帧/图集约定**
- 图集 `1600×800`、8 列 × 4 行、单格 `200×200`、透明 RGBA；共 32 个 pose（idle、walk_1..4、run_1..3、sleep_1/2、blanket_spread/take/wrap、pillow_hug、fall_air、tumble、dizzy_spin、exhausted_pant 等）。
- 锚点 `(0.5, 1.0)`：单格底部中心为脚底接触基线（角色内容底边约在 y≈190/200）；渲染时按帧矩形缩放至 `128px × scale`，脚底锚点对齐桌宠 `(x, y)` 地面坐标；`object-fit` 不适用（Canvas `drawImage`），行/列切分来自 `frameRects`。
- `spritesheet.json`：`meta{atlasImage,atlasSize,cellSize,columns,rows,totalUniqueFrames}` + `frames{pose:{frame:{x,y,w,h},anchor:{x,y}}}`；新增/改名 pose 时同步 `animationConfig.ts` 的 `poses`/`frameRects` 与 `pet_timeline_v5.json` 的 `states[*].frames`。
- `pet_timeline_v5.json`：`renderer{maxDeltaTimeMs:50, defaultFps,...}`、`states{priority, interruptible, loop, fps, durationMs, nextState, frames, gravityPxPerSec2, moveSpeedPxPerSec, bounceDamping,...}`、`interactions{sleep_with_blanket, drag_and_drop}`；`animationConfig.ts` 提供同构的 64/32 帧动作表与 `validatePetAnimationConfig()`（nextState/事件目标存在、帧坐标/帧率/时长合法、无孤立/死循环）。
- 若替换为**分状态条图**（`sheets/`）或视频回退：在 `PetRenderer.buildPoseCache`/`loadAtlas` 中按 `spritesheet.json` 或 `sheets/*.json` 载入即可；`renderer.atlasUrl` 与 `fallbackVideo` 已预留字段；不建议改变 200×200 单格与底部锚点，否则需同步改 `PET_ATLAS_META`、`frameRects`、`timeline` 的帧映射与 `computePoseDrawRect` 锚点约定。

**替换步骤**：① 覆盖两张图集/JSON（及 `public/pet/v4/`）；② 如尺寸/网格变化更新 `spritesheet.json` 与 `PET_ATLAS_META`（当前由 JSON 自动派生）；③ 如 pose 改名更新 `animationConfig.ts` 的 `poses` 与 `timeline_v5` 的 `frames`；④ 跑 `vitest`/`vue-tsc`/E2E 与调试台逐阶段目视；⑤ 若新增状态，在 `animationConfig.ts`/`timeline_v5` 增加 state、nextState/events 并补 FSM 单测。
