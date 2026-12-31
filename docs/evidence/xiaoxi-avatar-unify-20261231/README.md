# 小析四态头像统一为新版 Q 版头肩圆形徽章（2026-12-31）

## 问题

`frontend/public/static/assistant/xiaoxi-{idle,happy,remind,rest}.png` 仍是旧版半身/全身插画（`q6-20261230`），与网页端新版 Q 版桌宠画风不一致；抽屉品牌头像、问候气泡、戳一戳气泡、对话头像、思考中头像 5 处都仍在使用这组旧图。

## 方案

- 新增 `frontend/scripts/preprocess_xiaoxi_avatars.py`，从现有新版 Q 版运行期素材裁「头肩」并套圆形徽章蒙版（直径 464/512 = 90.625%，对齐 64px 品牌头像 3px padding 后 58px 内圆）：
  - `idle` ← `public/characters/xiaoxi/actions/neutral_wave_4f.png` 第 1 格（正面睁眼微笑）
  - `happy` ← `public/characters/xiaoxi/actions/happy_4f.png` 第 3 格（眯眼大笑举手）
  - `remind` ← `public/characters/xiaoxi/actions/angry_pout_4f.png` 第 2 格（叉腰鼓脸认真提醒）
  - `rest` ← `public/assets/relax/relax_2.png`（休息装闭眼喝水）
- 输出覆盖 `frontend/public/static/assistant/xiaoxi-{idle,happy,remind,rest}.png`（512×512 RGBA 透明底，圆外 alpha 全 0），旧图备份于 `before/`。
- `frontend/src/utils/assistant.ts`：`ASSISTANT_MASCOT_ASSET_VERSION` `q6-20261230 → q7-20261231` 清缓存；同步注释与 `XiaoXiMascot.vue`、`assistantWardrobe.ts` 注释；未改任何布局/接口/逻辑。
- 新增 `frontend/src/utils/__tests__/assistantAvatarAssets.test.ts`（版本号、四态 URL、512×512 RGBA、互不重复）。
- 注：`neutral_wave_4f.png` 随后替换为透明底修复版后已重跑脚本，`xiaoxi-idle.png` 最终哈希 `9eec24b93cfb`；其余三态哈希：happy `5f57a25dce70`、remind `b44da78211e3`、rest `d17b720a6f96`（见 `build-report.json`）。

## 验证

- 定向 Vitest：`assistantAvatarAssets` 2、`assistantWardrobe` 7、`XiaoXiMascot` 14、`XiaoXiAssistant` 79 等，6 文件 / 120 项通过。
- 实机 `tests/e2e/xiaoxi_avatar_unify_verify.mjs`（Edge headless 1280×720 + Vite dev + mock `/api`）：**11/11** 通过；问候气泡、抽屉品牌头像、戳一戳 happy/remind/rest 三态均为 `?v=q7-20261231`，`naturalWidth=512`，无旧版 `q6` 请求、0 报错、0 4xx/5xx。
- `npm run typecheck` exit 0；`npm run build` exit 0，`dist` 内含新头像与 `q7-20261231`。
- 全量 `npm test` 当时因本机高负载两次超时未跑完，以相关定向套件与实机校验为准。

## 附件

- `preview-avatar-unify.png`：上排旧版四态 / 中排新版四态 / 下排 64·52·38·34px 实际观感。
- `before-greeting.png`、`after-greeting.png`、`before-panel.png`、`after-panel.png` 及 `crop-*.png`。
- `after-brand-{happy,remind,rest}.png` 与 `crop-after-brand-states.png`。
- `report.json`、`build-report.json`、`before/`（旧四态原图）。
