# 项目字典（/admin/items）表格横向滚动与完整字段展示证据

- 时间：2026-12-28 15:25～15:40（Asia/Shanghai）
- 依据：`docs/项目字典表格横向滚动需求文档.md`（UI-TABLE-SCROLL-01）
- 范围：仅 `frontend/src/views/admin/AdminItems.vue` 与其单测；不改后端、API、`Item` 类型、分页/搜索/新建/编辑/详情抽屉/口径弹窗逻辑，不改其它页面，不新增依赖；保留工作区并行 AccountCenter/V22 等未提交改动；未提交/推送。
- 环境：Vite dev `http://127.0.0.1:5173`、后端 `http://127.0.0.1:18080`；Playwright Core + 本机 Edge 无头；真实 `admin` 登录；只读访问、搜索、打开弹窗/抽屉，未提交任何业务表单。
- 说明：无头 Chromium 默认 `--hide-scrollbars`；为验证滚动条可见/可拖动，最终验收脚本显式 `ignoreDefaultArgs: ['--hide-scrollbars']`（`check-scroll.mjs`、`scrollbar-drag.mjs`、`scrollbar-dark.mjs`）。因此带页面纵向滚动条时内容宽度比隐藏滚动条时少约 15px，属正常浏览器行为；`docOverflow ≤ 0` 表示无页面横向溢出。

## 1. 实现摘要

| 需求 | 实现 |
|---|---|
| TS-01 移除按宽度隐藏列 | 删除 `showExtendedColumns`、`syncViewportColumns`、列切换 `resize` 监听、`toolbar__hint` 及 `@media (min-width:1181px) and (max-width:1439px)`；桌面端无条件渲染全部 10 列，顺序不变 |
| TS-02 列宽 | 编码 150、名称 130、单位/精度 112、成绩方向 96、适用人群 140、分类 90、标准来源 240、说明 300、状态 96、操作 120（fixed="right"）；合计 **1474px**；`.table-shell .el-table` 设 `min-width:1474px; max-width:none; width:100%`，宽屏随容器铺满、窄屏由外层容器滚动 |
| TS-03/04/05 完整换行 | 去掉标准来源/说明的 `show-overflow-tooltip` 与单元格省略号规则；`.cell` 设 `white-space:normal; overflow:visible; text-overflow:clip; overflow-wrap:anywhere; word-break:break-word; line-height:1.65`，数据单元格 `vertical-align:top`；表头单行 `nowrap`；编码/单位 chip/状态/操作保持 `nowrap`；项目名称 `font-weight:600` |
| TS-11/12 滚动容器与滚动条 | `.table-shell`：`width:100%; max-width:100%; overflow-x:auto; overflow-y:hidden; -webkit-overflow-scrolling:touch; overscroll-behavior-x:contain; touch-action:pan-x pan-y; padding-bottom:6px`；`scrollbar-width:thin; scrollbar-color:var(--color-scrollbar) transparent`；WebKit 滚动条高 10px、轨道 `--color-border-light`、滑块 `--color-scrollbar`、hover `--color-text-tertiary`、胶囊圆角；全部走 main.css 变量 |
| TS-13/14/15/16 交互与提示 | 原生滚动条可拖动；`wheel(..., {passive:false})` 于 `.table-shell`：仅溢出且 `shiftKey` 时 `scrollLeft += delta` 并 `preventDefault`；普通纵向滚轮不拦截；触控板 `deltaX` 走原生；容器 `tabindex="0"`，聚焦 `ArrowLeft/Right` 滚动 120px；`ResizeObserver` + `window.resize` 回退动态检测 `scrollWidth > clientWidth + 1`；溢出时表格上方显示左右箭头 +「按住 Shift 滚动滚轮或拖动底部滚动条查看完整字段」（12px、`--color-text-tertiary`、无底色） |
| TS-17 固定操作列 | 保留 `fixed="right"`，清除 Element Plus 中间层 `overflow` 后固定列相对外层 `.table-shell` 以 sticky 吸右；表头背景 `--color-bg-muted`、数据背景 `--color-bg-surface`、hover `--color-bg-hover`、1px 左分隔线 + 轻阴影；滚到最右端/无溢出时阴影弱化为无；深色全部复用变量，无白底 |
| TS-18/19 结构与卡片 | 分页条、StatePanel 在 `.table-shell` 之外；≤1180 隐藏表格与提示、继续显示 `.item-card-list`，卡片结构与操作不变 |
| TS-31/32 可访问性 | `.table-shell` 带 `role="region"`、`tabindex="0"`、`aria-label="项目字典表格，可左右滚动查看完整字段"`；`focus` 轮廓 `2px solid var(--color-focus-ring)`；表格底部与滚动条间 6px 间距 |
| 1920 无溢出 | 仅项目字典页放宽页面容器：`.admin-items-page { max-width:1600px }` + `:global(.content:has(.admin-items-page)) { max-width:none }`；1920 下卡片 1600、表格 1550 ≥1474 → 无横向滚动、无提示；其它页面仍为 1280（实测 `/admin/users`、`/admin/rules`） |

改动文件：
- `frontend/src/views/admin/AdminItems.vue`
- `frontend/src/views/__tests__/AdminItems.test.ts`（扩为 6 项）

## 2. 自动化验证

| 命令 | 实际结果 | 日志 |
|---|---|---|
| `npm run typecheck` | 退出码 0 | `typecheck.log` |
| `npm test -- --run` | **46 文件 / 294 项全部通过，0 失败**，13.26 s（含并行 AccountCenter 测试；本任务新增/修改的 AdminItems 6 项通过） | `vitest-full.log` |
| `npm run build` | 退出码 0，Vite 10.46 s | `build.log` |
| 定向：`AdminItems.test.ts` | 6 项通过 | 运行输出 |

AdminItems 单测新增覆盖：
- `window.innerWidth=1280` 挂载后表格仍渲染全部 10 个列头（编码、名称、单位/精度、方向、人群、分类、标准来源、说明、状态、操作）；
- 长文本 `standardSource`/`description` 直接出现在 `.el-table__body` 文本中；
- 操作列存在「详情」「编辑」按钮且 `aria-label` 为 `查看 50 米跑 详情` / `编辑 50 米跑`；
- `.table-shell` 的 `role="region"`、`tabindex="0"`、`aria-label` 断言；
- 溢出提示在 `scrollWidth>clientWidth` 时出现；`Shift+滚轮` 横移、普通滚轮不拦截；`ArrowRight/Left` ±120px；
- 原有口径弹窗、详情抽屉、窄屏卡片列表与编辑、页面说明/标题测试保持通过。

## 3. 浏览器实测（真实 5173/18080；无头 Edge；可见滚动条）

脚本：`check-scroll.mjs`、`check-details.mjs`、`scrollbar-drag.mjs`、`scrollbar-dark.mjs`；数据 `results.json`、`run.log`、`check-details.log`、`scrollbar-drag.log`、`scrollbar-dark.log`；截图 26 张。

### 3.1 列展示与长文本

- 1920/1440/1366/1280/1181 均渲染 10 列（`headers` 实测完整 10 项），无按宽度隐藏；工具栏不再出现「标准来源与说明见详情」。
- 列宽实测：150 / 130 / 112 / 96 / 140 / 90 / 240 / 300 / 96 / 120（操作表头实测 119，为 1px 边框舍入）。
- 表头：10 个 `.cell` 均 `white-space: nowrap; overflow: visible; text-overflow: clip`，`scrollWidth === clientWidth`，无换行/截断（含「单位 / 精度」）。
- 长文本：标准来源、说明、适用人群单元格计算样式均为 `white-space: normal; overflow: visible; text-overflow: clip; overflow-wrap: anywhere; word-break: break-word; line-height: 21.45px`，`scrollWidth === clientWidth`；真实数据逐字完整（如说明「按厘米（cm）录入，保留 1 位小数；与体重共同计算 BMI。」、来源「《国家学生体质健康标准（2014年修订）》」），行高 65px 自然换行。
- 项目编码：所有编码（含 `vital_capacity`、`shuttle_run_50x8`）在 150px 列内不换行、不溢出；分页第 2 页 3 行 `cellScrollWidth=150=clientWidth`。
- 操作列：固定列内「详情」「编辑」按钮 34×20px，左右位置完整位于 120px 列内（1280 下 x=1109/1155，列 x=1096..1216），无换行/截断；滚动后仍可点击打开详情抽屉。

### 3.2 横向滚动与固定列

| 视口 | 表格最小宽 | 容器/内层 scrollW | 横向滚动 | 提示 | 1920 说明 |
|---|---|---|---|---|---|
| 1920 | 1550（铺满） | 1550/1550 | 无 | 不显示 | 页面 1600，固定列阴影无 |
| 1440 | 1474 | 1103/1474 | 有（最大 371） | 显示 | 滚动后固定列始终 x=1256..1376 |
| 1366 | 1474 | 1029/1474 | 有（最大 445） | 显示 | 固定列 x=1182..1302 |
| 1280 | 1474 | 943/1474 | 有（最大 531） | 显示 | 固定列 x=1096..1216 |
| 1181 | 1474 | 844/1474 | 有 | 显示 | — |
| ≤1180 | 卡片 | — | — | 不显示 | 1180/1024/768/375 均卡片，0 页面横向溢出 |

- 固定操作列：`scrollLeft=240/300` 前后，固定表头与数据单元格的 `x/right` 完全不变（right 始终等于 `.table-shell` 右边），`position: sticky`；表头背景 `--color-bg-muted`、数据背景 `--color-bg-surface`（浅色 `rgb(255,255,255)`、深色 `rgb(23,26,25)`），左 1px `--color-border-light` 分隔线 + 轻阴影；滚到最右端 `table-shell--at-end` 时阴影计算为 `none`，1280/1366/1440 均验证。
- 固定列 hover：行 hover 时固定单元格背景变为 `rgb(238,240,239)`（`--color-bg-hover`），按钮仍清晰。
- 页面级：所有视口 `documentElement.scrollWidth - innerWidth` 为 0 或 -15（页面纵向滚动条占位），无页面横向滚动条。
- 分页条、StatePanel 在 `.table-shell` 之外；搜索空态时表格与提示均移除，空态面板完整显示（`emptyState.panel` 正常、`table=false`、`hint=false`、`overflow=0`）。

### 3.3 滚动条与交互

- 滚动条：1280 下 `.table-shell` `offsetHeight=716 / clientHeight=706`（10px 横向滚动条）、`scrollbar-width: thin`、`scrollbar-color: rgb(201,210,207) rgba(0,0,0,0)`；像素检查浅色滑块为 `#C9D2CF`、深色为 `#39413E`；深色下无白色滑块/白底。轨道 CSS 使用 `--color-border-light`，滑块 hover 使用 `--color-text-tertiary`。
- 拖动底部滚动条：鼠标从滚动条 x=right-80 拖到 right-300，`scrollLeft` 从 0 → **531**（到最右端，`atEnd=true`），浅色与深色均验证成功。
- Shift+滚轮：鼠标悬停表格，`Shift+wheel(0,200)` → `scrollLeft=200`、`pageY=0`（已 preventDefault）；未按 Shift `wheel(0,220)` → `scrollLeft=0`、`pageY=121`（页面正常纵向滚动，不拦截）。
- 触控板/横向滚轮：`wheel(160,0)` → `scrollLeft=160`（原生 deltaX 生效）。
- 键盘：聚焦 `.table-shell` 后 `ArrowRight` → 120、`ArrowLeft` → 0；焦点轮廓计算为 `solid 2px rgba(14, 92, 79, 0.22)`（`--color-focus-ring`）。
- 溢出提示：1280/1366/1440/1181 显示，文案「按住 Shift 滚动滚轮或拖动底部滚动条查看完整字段」，`font-size:12px`、`color:rgb(138,145,142)`（浅）/`rgb(127,137,134)`（深）、背景透明，配 `DArrowLeft/DArrowRight` 图标；1920 无溢出时不渲染；≤1180 卡片下隐藏/不显示。
- 动态检测：1280⇄1920 改变视口后，1280 显示提示、1920 隐藏且无滚动条（`ResizeObserver` + `resize`）；1180 卡片 → 1280 后表格出现并显示提示；固定列/长文本布局随宽度正确重算。
- 空态/回归：`run` 搜索 4/13 行且 10 列头仍在；第 2 页 3 行（`run800` 起）；新建弹窗 640px「新建体测项目」；详情抽屉 560px 且含标准来源；口径弹窗 560px「项目字典口径与维护约束」；卡片 390 详情 374px、编辑 367px，均无横向溢出；滚动后点击固定列「详情」正常打开抽屉；0 pageerror/console error。

### 3.4 主题与页面隔离

- 浅色/深色固定列背景、表头、文字、按钮、提示、滚动条滑块均随变量切换；深色白块扫描 `white: []`。
- `/admin/users`、`/admin/rules` 在 1920 下页面宽度仍为 1280、`content maxWidth=1328px`、0 溢出，说明宽表页面加宽仅作用于项目字典页。

## 4. 边界

- 未运行完整浏览器 E2E/性能/真实模型；本轮为定向 UI 验收。
- 未改后端/数据库/接口/路由/权限/业务校验/分页/搜索/新建/编辑/详情逻辑；未新增依赖、未改其它页面；`AdminItems` 的页面加宽仅在本页生效。
- 总列宽 ≥1440（1474px）且在 1440 视口下页面可用内容约 1103～1118px，因此 1440 仍横向滚动；1920 通过页面加宽到 1600 实现无溢出、无提示。
- 当前工作区含并行 AccountCenter/V22 等未提交改动，全量 294 项包含并行测试；本轮改动未提交/推送，非最终冻结。
