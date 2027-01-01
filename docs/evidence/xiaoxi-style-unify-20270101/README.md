# 小析画风统一：按穿搭头像/回复表情 + 训练装动作素材归一（2027-01-01）

针对用户反馈的「画风不一致」，逐项核对并按“当前穿搭 Q 版素材族”统一可统一的部分（不重绘角色、不新增 AI 生成素材）：

| 问题点 | 之前 | 修复后 |
| --- | --- | --- |
| 问候/抽屉品牌/戳一戳/对话头像 | 固定使用运动装 4 帧行动流裁出的 `xiaoxi-*.png`，切换训练/复习/休息装后头像仍是运动装 | 训练/复习/休息装改用各自穿搭生成的四态头像（与桌宠同素材族）；运动装沿用既有 4f 表情头像 |
| 对话回复表情头像 | `XiaoXiReplyFace` 裁运动装 4 帧行动流条图，换装后串运动装 | 改为当前穿搭四态 Q 版头像（开心→happy、生气→remind、难过→rest、平静/惊讶→idle），保留情绪标记与强度动效 |
| 训练装挥手/摸头素材 | 后补训练装素材比训练装待机/其余三套偏窄约 10%、偏暗偏暖（头区均色低 7–13） | 几何 + 配色归一：宽度/头肩宽对齐其余三套，站立高对齐 317/316，均色对齐训练装待机，脚底/基线不动 |
| 走路/转身 vs 待机/招手 | 经核对四套穿搭 idle/walk_l/walk_r/turn 全部来自同一 `spritesheet_all.png`，身高/基线一致；新自主行为未引入跨素材 | 保持现状（同一图集）；专项 e2e 复核 walk/turn 素材与当前穿搭一致 |
| 动作帧节奏 | 4 帧表情 5–6fps、wave 8fps、转身末帧 80ms 偏快 | 由并行工作项统一为 4fps / 6fps / 180ms 与转身 720ms（见 progress 16:20～16:50） |

## 1. 按穿搭头像（16 张，512×512 RGBA 圆形徽章）

构建脚本：`frontend/scripts/preprocess_xiaoxi_outfit_avatars.py`（沿用四态头像规范：圆直径 464/512、圆外透明、四角透明、头肩缩放 1.36，头部按内容顶部 26% 行宽定位避开挥手手臂）。

| 状态 | 素材来源（当前穿搭） | 说明 |
| --- | --- | --- |
| idle | 图集 `idle_1` | 睁眼正面微笑 |
| happy | `wave_<pack>_8f.png` f4 | 挥手笑 |
| remind | 图集 `lifted_1` | 睁眼抬手警觉 |
| rest | 图集 `idle_3` | 闭眼休息 |

输出：`frontend/public/static/assistant/outfits/{sport,training,review,rest}/xiaoxi-{state}.png`（16 张，219–288 KB，两两哈希不同；逐张 opaque 占比 0.63–0.72、圆外 max alpha=0、四角 alpha=0）。  
预览：`outfit-avatars-preview.png`；指标：`outfit-avatars-build-report.json`。

接线：
- `utils/assistant.ts`：`ASSISTANT_OUTFIT_AVATAR_VERSION='q8-20270101'`、`assistantOutfitAvatarUrl(pack,state)`。
- `utils/assistantWardrobe.ts`：训练/复习/休息装 `assets` 分别绑定各自头像；运动装（`default-sport`）沿用 `xiaoxi-*.png`（q7，运动装 4 帧行动流裁头肩，表情更完整，与运动装 4 帧开心/生气/难过同源）。
- `XiaoXiReplyFace.vue`：改为按当前穿搭 + 情绪映射四态头像；`XiaoXiAssistant.vue` 传入 `:outfit="pet.outfit.value"`。

## 2. 训练装动作素材归一（不重绘，只做几何 + 色彩匹配）

脚本：`frontend/scripts/normalize_xiaoxi_training_actions.py`（原图备份 `before/`，指标 `training-actions-normalize-report.json`）。

| 素材 | 缩放 | 头肩宽（前→后 / 其余三套目标） | 站立高（前→后 / 目标） | 均色 RGB（前→后） | 脚底中心最大漂移 |
| --- | --- | --- | --- | --- | --- |
| `wave_training_8f.png` | kx=1.1086, ky=1.016 | 148.9 → 165.0（目标 165.0） | 312–314 → 317–319（目标 317） | 175/178/167 → 182/186/175（训练装待机 ≈181/186/175） | 0.77px（底边不变） |
| `headpat_training.png` | kx=1.0976, ky=1.0064 | 127.2 → 140.1（目标 139.6） | 314–357 → 316–359（目标 316） | 180/180/168 → 182/186/175 | 0.90px（底边不变） |

## 3. 验收与回归

- **新增专项 E2E** `tests/e2e/xiaoxi_style_unify_verify.mjs`：**22/22 checks 全 true**，`allOk=true`、`errors=[]`、`badResponses=[]`：
  - 四套穿搭各自：问候头像 / 品牌头像 / 对话回复表情头像 src = 当前穿搭头像（sport 为 q7 默认；training/review/rest 为 `outfits/<pack>/...?v=q8-20270101`），均 512×512 解码，无其他穿搭头像串入，本穿搭头像请求 200；
  - 训练装：悬停招手只画 `wave_training_8f.png`、双击摸头只画 `headpat_training.png`（不串运动装/复习装/休息装）。
- 单测：`assistantAvatarAssets`（新增按穿搭头像 16 张规格与 URL 断言）、`assistantWardrobe`、`XiaoXiMascot`、`XiaoXiAssistant` 共 4 文件 108 项通过；全量结果见 progress/test-record。
- 既有 E2E 回归（本工作区）：`xiaoxi_avatar_unify_verify` 11/11、`xiaoxi_wave_jitter_verify` allOk、`xiaoxi_headpat_verify` allOk、`xiaoxi_action_layers_verify` ok、`xiaoxi_style_consistency_verify`、`xiaoxi_outfit_no_bleed_verify` ALL_OK、`xiaoxi_outfit_all_verify --relax` ALL_OK。

## 4. 仍未改动/需要素材的边界

- **非运动装的「开心/生气/难过/应援」专属动作帧**：项目现有素材中只有运动装有 4 帧 `happy/angry_pout/sad` 与 8 帧 `cheer_8f`；训练/复习装当前走同穿搭图集程序化姿态，休息装沿用自家旧版整段图（`pet/actions/*.png`）。本轮未新造/未重绘这些素材，因此“四套穿搭之间”仍存在**动作表现丰富度**差异；若要彻底统一，需要为训练/复习/休息装各补一套「开心/生气/难过/应援」Q 版帧集（可按 wave/headpat 同底图规范生成）。
- **`XiaoXiMascot` DOM 降级层（Canvas 不可用时）** 仍保留旧版全身插画与 2 帧 CSS 行走（桌面端 Canvas 正常时不显示）；本轮未替换。
- 未改后端/数据库/权限/评分；仅 Edge headless 1280×720；未提交/推送。
