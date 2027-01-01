# 小析 P0 动作（remind / wave_transition）接入验收

- 日期：2027-01-01
- 范围：四套穿搭 `sport` / `training` / `review` / `rest`
- 实机脚本：`verify.mjs`
- 报告：`report.json`（79 项检查全部通过，`allPass: true`）
- 截图：`screenshots/`（每套穿搭 4 张：`remind-f3`、`wave-in-f0`、`wave-main`、`wave-out-f1`，共 16 张）

## 资源核对

`frontend/public/characters/xiaoxi/actions/` 下 8 张 PNG 全部存在，PNG IHDR 均为 8bit RGBA（colorType 6），尺寸与约定一致：

| 文件 | 尺寸 | 网格 |
| --- | --- | --- |
| `remind_<outfit>_8f.png` | 1344×756 | 4×2，单格 336×378，8 帧 |
| `wave_transition_<outfit>_2f.png` | 384×448 | 2×1，单格 192×448，2 帧 |

## 实机结果（Edge headless 1280×720，模拟登录与接口）

每套穿搭均满足：

- `remind_<pack>_8f.png` 请求 200；切片 `sw=336 / sh=378`，`sy=0`（F0–F3）或 `sy=378`（F4–F7），`sx` 为 336 的整数倍；帧序严格 0→1→2→3→4→5→6→7。
- F3 感叹号帧约 217ms，其余帧约 100–117ms，F3 明显停留更久。
- 8 帧脚底基线恒为 708.00px、脚底中心 X 恒为 1232.00px（无位置跳变）；绘制高度与宽高比恒定，可见身高约 112.6px（无缩放/拉伸突变）；全部 `alpha=1`、`source-over`。
- `wave_transition_<pack>_2f.png` 先绘制 F0（`sx=0`，约 99–100ms）→ `wave_<pack>_8f.png` 完整 0..7 帧（含训练装经 `prepareTrainingWave` 清洗后的离屏 Canvas）→ `wave_transition` F1（`sx=192`，约 116ms）；阶段顺序严格 `in > main > out`，无跨穿搭图片混入。
- wave 起手/主循环/收手三段脚底基线跨度 0.64px、可见身高跨度 0.68px、宽高比恒定（无位置/缩放跳变）。
- 每帧动作绘制前均有 `clearRect`，每个清屏帧只有 1 次动作 `drawImage`（无叠影/残影），且每帧均辅助绘制 1 个贴地柔和阴影（修复过渡窗口阴影闪断）；控制台错误 0、404 0、异常响应 0。

## 代码修复补充

实机前发现 `drawExtraSheet()` 仅绘制角色本体、未绘制贴地柔和阴影，会在 `remind` 全程及 `wave` 进出 110ms 过渡窗口内出现阴影闪断（与 idle/walk/headpat 不一致）。现已在 `drawExtraSheet()` 补绘相同椭圆阴影（`rgba(20, 60, 56, 0.16)`，位于锚点 `y-2`），并统一重置 `alpha=1 / source-over`。
