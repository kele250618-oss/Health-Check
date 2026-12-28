# 侧栏巡检与修复证据（2026-12-28）

对应记录：`docs/progress.md` 第 114 节。巡检脚本：`tests/e2e/_sidebar_audit.mjs`（截图 + 几何指标）、`tests/e2e/_sidebar_behavior.mjs`（交互行为断言）。

## 修复前问题证据

| 文件 | 说明 |
| --- | --- |
| `before-1280x720-clipped.png` | 1280×720 管理员端侧栏局部放大：`功能菜单` 标题被压成 8px 高、顶层菜单行被压成 21px 高（图标与文字挤在一起） |
| `before-1440-collapsed-role-pill.png` | 1440 折叠态局部放大：角色区只剩一个带浅底胶囊的圆点，看起来像无文字按钮 |

根因：`.sidebar__nav` 是定高纵向 flex 容器，直接子项（`.sidebar__section-title`、`.menu-item`）未设 `flex: none`，菜单总高超过可用高度时被子项 `flex-shrink: 1` 压缩；`.menu-group` 因内容 min-height 未压缩，导致同一容器内行高不一致。

## 修复后几何指标（节选，完整数据见 `metrics.json`）

| 场景 | 侧栏 | 菜单区 nav | 菜单行高 | 底部说明区 | 页面横向溢出 |
| --- | --- | --- | --- | --- | --- |
| 1440×900 管理员展开 | 256×900 | 高 628，无需滚动 | 40 / 38 | top 764.1，与 nav 底 764.1 相接 | 0 |
| 1280×720 管理员展开 | 256×720 | 高 448，内容 537，可滚动 | 40 / 38（修复前 21） | top 584.1 = nav 底 584.1 | 0 |
| 1280×720 全部展开滚到底 | 256×720 | scrollTop 403 = max 403 | 40 / 38 | 最后一项底边 576.2 ≤ 说明区顶边 584.1 | 0 |
| 1440×900 管理员折叠 | 64×900 | 高 791，无底部说明区 | 40 | 隐藏 | 0 |
| 390×844 移动抽屉打开 | 256×844 | 高 572 | 40 / 38 | top 708.1 = nav 底 708.1 | 0（body overflow:hidden） |
| 1920×1080 管理员展开 | 256×1080 | 高 808 | 40 / 38 | top 944.1 = nav 底 944.1 | 0 |

## 修复后截图

`1440-admin-expanded.png`、`1440-admin-dark.png`、`1440-admin-collapsed.png`、`1440-admin-collapsed-hover.png`、`1280x720-admin-expanded.png`、`1280x720-admin-scrolled-bottom.png`、`1366x768-admin-expanded.png`、`1024-admin-drawer-open.png`、`1024x560-admin-drawer-open.png`、`390-admin-drawer-open.png`、`390-admin-drawer-scrolled.png`、`1440-student-expanded.png`、`1280x720-student-expanded.png`、`1440-teacher-expanded.png`、`1280x720-teacher-expanded.png`。

## 交互行为验证

`behavior.log`：`_sidebar_behavior.mjs` 在真实 5173 前端 + 18080 后端（admin 账号）执行 **28 项断言全部通过**，覆盖：

- 分组展开/收起高度过渡（60ms 中间态 91.3px → 完成 118px）、收起后子项移出 DOM、快速连点状态一致、`prefers-reduced-motion` 下无动画直接到位；
- 全部展开后滚到底最后一项不被底部说明区遮挡、菜单行高稳定 40/38、文字无截断、nav 与页面无横向溢出；
- 菜单链接键盘焦点 2px 轮廓；折叠态 15 项不挂原生 `title`（避免与 tooltip 双提示）、hover tooltip 正常、文字宽度 0、角色区背景透明、侧栏 64px 与主区偏移 64px 一致；
- 移动端抽屉打开锁页面滚动（`body` overflow hidden，滚轮不带动背景）、Esc / 遮罩关闭并归还焦点、关闭后恢复滚动；360px 宽无横向溢出；
- 抽屉打开时拉宽至桌面自动收起并恢复 256 侧栏；桌面折叠态进入移动抽屉自动恢复 256 宽与文字；
- 控制台 0 错误（登录前预期 401 已过滤）。

## 静态/自动化回归

- `npm run typecheck`：退出码 0
- `npm test -- --run`：**46 文件 / 295 项全部通过**
- `npm run build`：成功（11.92s）
- `tests/e2e/_ui_metrics.mjs`（三角色全路由只读巡检）：退出码 0
