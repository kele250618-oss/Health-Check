# 侧栏滚动条修复证据（2026-12-28）

对应 `docs/progress.md` 第 115 节。验证脚本：`tests/e2e/_sidebar_scrollbar_verify.mjs`（真实滚动条模式：`ignoreDefaultArgs: ['--hide-scrollbars']`；日志 `verify.log`、完整结果 `results.json`）。

## 修复前

浏览器实测（Edge 159 无头、关闭 `--hide-scrollbars`、admin、1280×720、全部分组展开）：

- `.sidebar__nav` 计算样式 `scrollbar-width: thin`，Chromium 因此启用原生滚动条并覆盖 `::-webkit-scrollbar`；
- `nav.offsetWidth = 227`、`clientWidth = 217`，**原生滚动条占 10px**；
- `before-scrollbar-region.png` 可见原生上下箭头按钮，thumb 为灰色系统样式；
- 分组箭头 `x = 207`、激活胶囊宽 `217`、业务徽章 `x = 185`、最长文案可用宽 `157`（相对修复后全部左移/变窄 10px）。
- `before-1280x720-no-overflow.png` 为「仅当前分组展开」时（该高度下其实已溢出），`before-1280x720-overflow.png` 为全部分组展开。

## 修复后

| 场景 | 溢出 | 滚动条占宽 | 激活胶囊宽 | 分组箭头 x | 业务徽章 x | 最长文案 label 宽 |
| --- | --- | --- | --- | --- | --- | --- |
| admin 1440×900 首屏仅当前分组展开 | 否（628/628） | 6px（预留槽位，无滑块） | 227 | 217 | —（未展开） | — |
| admin 1440×900 全部分组展开 | 是（851/628） | 6px | 227 | 217 | 195 | 167（不截断） |
| admin 1440×1400 全部分组展开 | 否（1128/1128） | 6px（预留，无滑块） | 227 | 217 | 195 | 167 |
| admin 1280×720 全部分组展开 | 是 | 6px | 227 | 217 | 195 | 167 |
| admin 1366×768 全部分组展开 | 是 | 6px | 227 | 217 | 195 | 167 |
| admin 1440×900 深色 | 是 | 6px | 227 | — | — | — |

- 溢出前后对比：激活胶囊 `x=14 / w=227 / right=241`、激活文字 `x=64 / w=167`、4 个分组箭头均 `x=217 / right=231`、nav 右留白 9px，**差值全部为 0**；`业务` 徽章在无溢出（1400 高）与溢出（720 高）均为 `x=195 / right=231`。
- 槽位像素核验（`after-*-gutter*.png`，PIL 统计）：
  - 浅色溢出：滚动条区域为 `#C9D2CF` thumb + `#F8F9F9` 轨道底，无箭头（顶部/底部 20px 均为背景色）；
  - 深色溢出：`#39413E` thumb + `#131615` 底，与 `--color-scrollbar` 深色令牌一致；
  - 无溢出（1440×900、1440×1400）：槽位区域全部为侧栏底色 `#F8F9F9`，**无轨道/滑块**，不显示滚动条仍预留 6px 槽位。
- 计算样式：`scrollbar-gutter: stable`、`margin-right: -6px`、`scrollbar-width: computed 'auto'`（Chromium 未命中 Firefox 分支）；`CSS.supports('selector(::-webkit-scrollbar)') === true`。
- 折叠态 64px：滚动条占宽 0、`margin-right: 0`、`gutter: auto`、15 项行高 40、图标中心 31.5 vs 侧栏中心 32、文字宽度 0。
- 移动端 390×844 / 360×740 抽屉：256 宽、槽位 6px、页面横向溢出 0、底部说明可见；`after-390x844-drawer-gutter.png` 无箭头。

## 文件

- 修复后截图：`after-1440x900-admin-no-overflow.png`、`after-1440x900-admin-overflow.png`、`after-1280x720-admin-overflow-light.png`、`after-1280x720-admin-overflow-dark.png`、`after-1440x1400-admin-tall-no-overflow.png`、`after-1440x900-admin-collapsed.png`、`after-390x844-admin-drawer-overflow.png`、`after-1280x720-student-expanded.png`、`after-1280x720-teacher-expanded.png`
- 滚动条局部（24px 宽裁切，`-x6.png` 为 6 倍最近邻放大）：`after-1280x720-overflow-gutter-light.png`、`after-1280x720-overflow-gutter-dark.png`、`after-1440x900-no-overflow-gutter.png`、`after-1440x1400-no-overflow-gutter.png`、`after-390x844-drawer-gutter.png`
- 修复前：`before-scrollbar-region.png`（含原生上下箭头）、`before-1280x720-*.png`

## 验证结果（实跑）

- `_sidebar_scrollbar_verify.mjs`：**58 / 58 项通过**（admin / teacher1 / student_a × 1280×720 / 1366×768 / 1440×900 × 浅/深色 + 折叠 + 移动抽屉 + 溢出前后对比）
- `npm run typecheck`：退出码 0
- `npm test -- --run`：**46 文件 / 295 项通过**
- `npm run build`：成功（13.38s）
- 回归 `_sidebar_behavior.mjs`：28 / 28 通过
- 未实测：真实 Firefox 下 `@supports not selector(::-webkit-scrollbar)` 分支渲染、thumb hover 视觉与真实移动设备（仅代码/单测与无头 Edge 验证）。
