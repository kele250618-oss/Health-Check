# 小析桌宠 v6「全穿搭」素材接入（2026-12-30）

- 素材包：`C:\Users\ASUS\Downloads\xiaoxi_codex_bundle_v6_all_outfits.zip`
- 文件大小：21,981,273 字节；SHA-256：`c6bdbb05df64f6d0e8787c14ab6dd7865a096eece66383e9770e1450eb9e507d`
- 解压目录（验证后已清理）：`_work/xiaoxi_bundle_v6/`
- 范围：前端静态素材、桌宠 Canvas/DOM 回退渲染与穿搭元数据；未改后端、Flyway、数据库、桌面端或模型/权限逻辑。未提交/推送。

## 1. 素材包清单

| 项目 | 数量 / 结论 |
| --- | --- |
| zip 条目 | 239（目录另计）；`.png` 220、`.mp4` 11、`.md` 2、`.json` 3、`.ts` 2、`.html` 1 |
| 穿搭目录 | 4：`sport`（运动装）、`training`（训练装）、`review`（复习装）、`rest`（休息装） |
| 每套动作帧 | 32 张，统一 `200×200`、RGBA、透明底；全部为 PNG（包内无 webp） |
| 每套合图 | `spritesheet_all.png`，`1600×800`，8 列 × 4 行、`200×200/格`、`anchor {x:0.5,y:1.0}` |
| 每套条图 | `sheets/*.png` 11 张（未复制，运行时使用合图） |
| 包内核心 | `public/pet/v4/`（与现有 v4 一致，未重复复制）、11 个 `.mp4` 预览（未复制）、`src/pet/` 旧示例 FSM/时间线（未覆盖现有 14 状态 living 实现）、README/测试文件 |
| 32 个动作名 | `angry_pout, blanket_spread, blanket_take, blanket_wrap, cry_sad, dizzy_spin, exhausted_pant, fall_air, greet, happy_wave, hydrate, idle, jump_cheer, lens_scan, note_taking, ok_sparkle, pillow_hug, report_board, run_1, run_2, run_3, shock_scare, sleep_1, sleep_2, star_eyes, think_q, tumble, walk_1, walk_2, walk_3, walk_4, yawn_stretch` |

## 2. 接入映射与产出

保留项目既有规范穿搭 id（兼容现有 localStorage、测试与引用），用 v6 包 id 做兼容别名；包中的名称/提示/主题色同步到现有 UI：

| v6 包 id | 项目规范 id | 显示名 | 提示 | 主题色 |
| --- | --- | --- | --- | --- |
| `sport` | `sport` | 运动装 | 轻便运动 | `#2E7D6B` |
| `training` | `casual` | 训练装 | 打卡训练 | `#C87A2B` |
| `review` | `study` | 复习装 | 复盘复习 | `#4A78A8` |
| `rest` | `rest` | 休息装 | 休息恢复 | `#7D68B0` |

**Canvas 主视觉（32 帧/套）**
- 新增 `frontend/public/pet/outfits/{sport,training,review,rest}/spritesheet_all.webp` + `spritesheet_all.png`（共 8 个文件；webp 优先、png 回退；PNG 与包内逐字节一致）。
- `PetRenderer` 支持运行时切换图集（保留旧图集直到新图集就绪，失败不破坏现有画面）；`PetCanvasRenderer` 监听当前穿搭、按 `webp → png` 顺序加载，并在挂载时预加载四套图集。
- 默认运动装仍先走既有 `/pet/v4/spritesheet_all.png`（与 v6 sport 图集一致），保留既有离线/图集失败的程序化降级路径；其他穿搭加载 `/pet/outfits/{packOutfit}/spritesheet_all.webp`。

**DOM 回退（16 动作/套，64 帧）**
- 用 v6 的 32 帧按下列映射生成 16 个规范动作，统一缩放为 `320×320`、RGBA、webp（quality 90）+ png，覆盖 `frontend/src/assets/mascot/xiaoxi/wardrobe/{sport,casual,study,rest}/f00..f15.{webp,png}`（128 个文件）。
- 映射：`idle→idle, walk_a→walk_1, walk_b→walk_2, walk_c→walk_3, run→run_1, happy→happy_wave, angry→angry_pout, sad→cry_sad, surprised→shock_scare, doubt→think_q, greet→greet, analyze→lens_scan, point_tip→report_board, hydrate→hydrate, exhausted→exhausted_pant, fall_or_sleep→sleep_1`；`sleep` 仍渲染 `rest/f15`（即 v6 rest/sleep_1）。
- `xiaoxiWardrobe.ts` 新增 v6 32 姿态表、动作→姿态映射、4 套图集元数据与 `webp→png` 候选函数、图集预加载函数；补齐 v6 动作名兼容别名；16 帧预加载函数现在加载新生成的帧。
- DOM/右键菜单/抽屉同步显示新名称与主题色，`XiaoXiWardrobe.vue` 的当前项判断改为归一化 id，兼容新旧穿搭 id。

**未同步的内容与原因**
- `frontend/public/static/assistant/`：是助手头像/旧 4 态/12 帧资源，与 v6 的 4 套 × 32 帧 Canvas 体系不同，保持原样。
- `desktop/public/assistant/`：桌面端仍使用独立 4 态/12 帧静态资源，没有 Canvas 32 帧渲染路径；v6 包不含这些旧键资源，未复制（如需桌面端后续迁到 Canvas 体系，应单独接入）。
- 未复制 `sheets/*.png`、`.mp4` 视频、旧示例 `PetAnimationFSM.ts`/时间线；未将 zip 放入 `frontend/public/`。

## 3. 透明通道、脚底基线与完整性检查

| 检查项 | 结果 |
| --- | --- |
| 帧完整性 | 4 套 × 32 = 128 张源帧齐全，无缺失、无残缺；单套内无重复帧；无全透明空帧 |
| 分辨率/格式 | 源帧全部 `200×200` PNG RGBA；图集全部 `1600×800` PNG RGBA，透明像素约 72.82%；webp 与 png 同尺寸、alpha 均值差 0.0（透明通道保留） |
| 脚底基线（源） | 每套 25 帧不透明底边 y=190、7 帧 y=189，包内偏差 ≤1px；统一锚点 `{x:0.5,y:1.0}` |
| 脚底基线（DOM 回退，320 缩放） | 每套 4 帧 y=303、1 帧 y=304、11 帧 y=305，偏差 ≤2px；旧版 320 素材为 y=302–306，新素材更集中 |
| 合图 vs 单帧 | 包内单帧与同位置合图裁剪存在轻微边缘像素差（既有 v4 同样如此），帧数/命名/尺寸/锚点一致，运行时不混用同一帧的两种来源：Canvas 用图集，DOM 回退用映射后的单帧 |
| 素材去重 | 已确认 4 套之间图集各不相同（sport 与现有 v4 相同；training/review/rest 为新图集） |

详细机器可读结果见 [asset-inventory.json](asset-inventory.json)。

## 4. 验证结果（2026-12-30）

| 命令（frontend 下，使用捆绑 Node/npm） | 结果 |
| --- | --- |
| `npm run typecheck` | 退出码 0（18:30 复跑） |
| `npm test` | **84 文件 / 707 项全部通过**，退出码 0 |
| `npm run build` | 退出码 0（Vite `✓ built in 20.18s`，dist 含 4 套 `.webp/.png` 图集） |
| 新增渲染测试 | `rendererAtlas.test.ts` 2 项通过：webp 图集切换成功；加载失败时保留旧图集且后续图集可恢复 |
| 既有组件/配置测试 | `xiaoxiWardrobe` 10 项、`XiaoXiPet` 8 项、`XiaoXiWardrobe` 4 项、`useXiaoXiWardrobe` 4 项、`XiaoXiAssistant` 64 项全部通过 |

日志：[typecheck.log](typecheck.log)、[test.log](test.log)、[build.log](build.log)。

**边界**：本轮未单独运行“切换四套穿搭”的真实浏览器截图验收（现有小析 living E2E 环境由并行会话维护；Canvas 切换逻辑以上述渲染单测与全量单测覆盖）；未验证微信小程序真机/主包体积；未重新启动共享后端 18080（本轮未改后端）。

**补充验收（2026-12-30 20:30）**：四套穿搭逐套切换截图验收已补齐，见 [`docs/evidence/xiaoxi-pet-v6-outfits-20261230/README.md`](../xiaoxi-pet-v6-outfits-20261230/README.md)（Edge headless 1440×900，自动断言 58/58 通过）；原“未单独运行”边界自此解除，其余边界仍有效。
