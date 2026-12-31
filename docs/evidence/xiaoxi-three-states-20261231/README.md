# 小析 4 套穿搭「散步 / 待机 / 拖拽」三态统一证据（2026-12-31）

> 注（2026-12-31 19:52）：本目录记录 2.1.0 时点口径。其后资源包升级 2.2.0，`training/review/rest` 的 `idle_3` 改为独立闭眼眨眼帧（`idle_1/2/4` 仍共用正面帧），最新口径见 `docs/evidence/xiaoxi-blink-20261231/README.md`。

## 统一口径

| 状态 | 帧序列（4 套一致） | 帧率 / 帧时长 | 锚点 | 说明 |
| --- | --- | --- | --- | --- |
| 待机 `idle` | `idle_1 -> idle_2 -> idle_3 -> idle_4` | 3.5fps | `anchors.ground {x:0.5, y:1.0}` | `sport` 为真实 4 帧呼吸眨眼（闭口微笑）；`training/review/rest` 4 帧共用建模正面帧，绘制层绕脚底基线补 ±1.2% 呼吸 |
| 散步 `walk_r` / `walk_l` | `walk_r_1..4` / `walk_l_1..4` | 8fps（125ms/帧，位移驱动 12.5px/帧） | `anchors.ground {x:0.5, y:1.0}` | 4 套同频同帧数；`walk_l` 由 `walk_r` 水平镜像（sport 为独立朝左素材） |
| 拖拽 `lifted` | `lifted_1 -> lifted_2 -> lifted_3 -> lifted_4` | 8fps（`frameMs [120,100,100,100]`） | `anchors.lifted {x:0.5, y:0.14}` | 惊讶抓起 → 悬空左晃 → 悬空右晃 → 闭眼乖巧悬停；顶部抓取锚点绘制 |

- 全部帧统一 200×200 画布、8×4 网格、脚底基线 `y=189`；地面状态换装与散步 ↔ 待机切换零跳动。
- `outfits_manifest.json` 与 4 份子清单 `fps` 统一为 `idle 3.5 / walk 8 / turn 9 / lifted 8`，版本 `2.1.0`。
- 构建脚本新增 `validate_three_states()`：构建期校验 4 套三态帧数、帧率、帧时长、锚点与独立帧。

## 构建产物

重跑 `frontend/scripts/preprocess_xiaoxi_outfits.py` 后 4 张精灵图字节完全不变（仅清单帧率与 `fps.lifted` 统一）：

| 穿搭 | PNG SHA256（前 12 位） | 帧键 / 唯一格 |
| --- | --- | --- |
| sport | `9436c6c78940` | 33 / 23 |
| training | `ca11e7de3b9c` | 33 / 17 |
| review | `71c7c14d20d3` | 33 / 17 |
| rest | `ea7f33b2109f` | 33 / 17 |

## 实机验收（`tests/e2e/xiaoxi_three_states_verify.mjs`）

Edge headless 1280×720，4 套 canonical 穿搭（sport / casual / study / rest）× 待机 / 散步 / 拖拽拎起，hook `xiaoxi-rig-canvas` 的 `drawImage` 单元格坐标反推实际播放帧键：

- `assets: 9`、`badAssets: 0`、`badResponses: 0`、`consoleErrors: 0`、`failedChecks: 0`、`ALL_OK: true`
- 4 套实测帧键完全一致：
  - `idle`: `idle_1|idle_2|idle_3|idle_4`
  - `walk`: `walk_l_1|walk_l_2|walk_l_3|walk_l_4`
  - `lifted`: `lifted_1|lifted_2|lifted_3|lifted_4`
- 无任何 `/characters/xiaoxi/parts/*` 或 `walk.png` 旧 rig 串装。
- 截图：`{sport,casual,study,rest}-{idle,walk,lifted}.png` 共 12 张；完整数据见 `report.json`。

## 类型检查 / 单测 / 构建

- `npm run typecheck`：0 错；`npm run test -- --run`：**94 文件 / 821 项全通过**；`npm run build -- --emptyOutDir false`：通过，dist 四套 PNG 与源哈希一致。

## 未实测项

Firefox / Safari / 真机触摸拖拽未实测；浏览器缓存需硬刷新（`Ctrl+Shift+R`）以加载最新清单。
