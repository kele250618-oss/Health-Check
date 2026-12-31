# 小析行动流 neutral_wave 精灵图替换为透明底修复版（2026-12-31）

## 变更

- 来源：`C:\Users\ASUS\Desktop\1\小析二次元三视图与走路模板\小析_全身动作序列_4帧_1344x756_透明底_修复版.png`
- 目标：`frontend/public/characters/xiaoxi/actions/neutral_wave_4f.png`（原文件备份在本目录 `neutral_wave_4f.before.png`）
- 整图 1344×756、RGBA 真透明，横向 4 格等宽等高（336×756/格），未重采样、未重新编码，字节级复制。

| 项目 | 替换前 | 替换后（修复版） |
| --- | --- | --- |
| 文件大小 | 1,003,343 B | 1,004,753 B |
| SHA256 前 12 位 | `1419ee1518cd` | `503b38fefd69` |
| 尺寸 / 模式 | 1344×756 RGBA | 1344×756 RGBA |
| 与源文件一致 | — | 是（SHA256 完全相同） |

四格 alpha 包围盒（透明度 > 8）：
- 第 1 格 `(8, 149, 327, 755)`；第 2 格 `(11, 158, 327, 755)`；第 3 格 `(9, 142, 324, 755)`；第 4 格 `(8, 149, 327, 755)`
- 色块差异：第 1/4 格仅边缘 356/375 像素 alpha 修复；第 2/3 格约 10 万像素的透明边缘与线稿清理（详见 `neutral_wave_old_vs_repaired.png`，上排旧版 / 下排修复版）。

## 行动流配置核对

`frontend/src/config/xiaoxiActionFlow.ts` 的 `XIAO_XI_ACTION_LIBRARY.neutral_wave` 已与需求完全一致，无需改动数值：

```ts
{
  id: 'neutral_wave',
  label: '轻柔招呼',
  sprite: './characters/xiaoxi/actions/neutral_wave_4f.png',
  layout: 'horizontal',
  frameWidth: 336,
  frameHeight: 756,
  frameCount: 4,
  fps: 5,
  loop: false,
  anchor: { x: 0.5, y: 1.0 },
  nextState: 'idle',
  tags: ['idle', 'wave', 'joy'],
}
```

## 验证

- 定向 Vitest：6 文件 / 120 项通过（`xiaoxiActionFlow` 8、`xiaoxiActionFlowMachine` 10、`XiaoXiAssistant` 79、`XiaoXiMascot` 14、`assistantWardrobe` 7、`assistantAvatarAssets` 2）。
- 实机：`tests/e2e/xiaoxi_action_flow_verify.mjs` → `allOk=true`，4 条行动流源切片 `sx=0/336/672/1008, sy=0, sw=336, sh=756`；`neutral_wave_4f.png` 200，`requests404=[]`、`consoleErrors=[]`。
- `npm run typecheck` exit 0；`npm run build` exit 0（28.23s）；`dist/characters/xiaoxi/actions/neutral_wave_4f.png` 哈希 `503b38fefd69`、大小 1,004,753 B。
- 附带联动：`frontend/scripts/preprocess_xiaoxi_avatars.py` 的 `idle` 源图即 `neutral_wave_4f.png`，已按修复版重跑并更新 `xiaoxi-idle.png`（哈希 `9eec24b93cfb`）；小人头像 E2E 11/11 通过。
