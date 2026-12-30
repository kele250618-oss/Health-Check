# 学生首页“成绩总览”两列布局修复（2026-12-30）

> 时间：2026-12-30 12:48～13:05（Asia/Shanghai）  
> 范围：仅前端布局/样式与对应测试。未改后端接口、评分计算、AI 输出、权限或数据库结构。  
> 页面：学生端 `/student`（`frontend/src/views/student/StudentHome.vue`）——“最近一次已发布成绩”深绿总分卡（86.0 分）＋右侧“单项得分一览”卡片。  
> 实测：真实 `http://127.0.0.1:5173` 前端 + `http://127.0.0.1:18080` 后端，Edge headless（Playwright Core），学生甲 `student_a`；另含 8 项明细压力与正式等级（GB）两个 route mock 场景。  
> 脚本：[student_score_overview_verify.mjs](../../../tests/e2e/student_score_overview_verify.mjs)；原始数据：[result.json](result.json)。

## 1. 根因（实测修复前）

| 问题 | 实测证据（修复前） |
| --- | --- |
| 深绿总分卡底部大片空白 | `.hero-grid` 为 `align-items: stretch`，右卡较高（含图表+页脚），左卡被拉到同高；卡片内容（标题+总分+元信息+冻结说明）仅到 y≈596，卡片底边 y≈731，底部空白 **134.1px**（扣除当时 20px 内边距仍多出 **114.1px**）。1280×720 下空白 101.9px（多出 81.9px）。 |
| 右侧数据表“贡献分”列被裁掉 | 右卡内 `查看数据表` 展开的 6 列表格：`white-space: nowrap` 使表宽 445px，而卡片内容宽仅 425px（1920）/371px（1440）/311px（1280）；“贡献分”列表头 right=1724/1466/1366，全部超出卡片右边界（1705/1393/1233），**滚动条未滚动时完全不可见**。 |

## 2. 改动文件

| 文件 | 改动 |
| --- | --- |
| `frontend/src/views/student/StudentHome.vue` | ① `.hero-grid`：`align-items: start`（两列各取自然高度，左卡不再被右卡拉伸）；列宽改为 `minmax(0, 1.42fr) minmax(340px, 0.95fr)`（略加宽右列，利于图表/数据表）；`.chart-card` 去掉 `min-height: 100%`。② 新增紧凑“等级定位”块（`.hero-card__level`）：当前等级、距下一等级差距、分数在等级带上的位置条与 `86.0 / 100 分`；阈值/满分全部来自 `detail.levelInfo`（用既有 `buildGradeScale/findCurrentGrade/nextGradeInfo/gradeToneIndex`），DEMO/未配置等级时如实显示“未配置等级带 + 演示规则仅用于流程演示，不映射正式等级”。③ 冻结说明/操作按钮：`.hero-card__foot` 保持 `margin-top: auto` 并贴底内边距（22px + 1px 边框）；`.hero-card__actions` 增加 `margin-left: auto`，换行时仍靠右；卡片 `gap 18px`、`padding 26px 28px 22px`。④ `itemTable` 列标签精简：`原始值（单位）→原始值`、`权重占比→权重`（键名/数值/tooltip/长描述不变）。⑤ 合并并行会话的 `.hero-card__score { flex: 1; align-items: center }` 与 ≤700px 字号/对齐微调。 |
| `frontend/src/components/EChart.vue`（并行会话改造，已合并验证） | 数据表由“卡片内展开”改为点击“查看数据表”打开 `el-drawer`（`min(560px, 96vw)`，6 列完整展示，纵向滚动）；新增打印专用表（`echart__print-only`）；表格单元格由 `white-space: nowrap` 改为允许换行（`white-space: normal; overflow-wrap: anywhere`）、内边距收紧为 `6px 8px`；移除 beforeprint 展开逻辑。 |
| `frontend/src/views/__tests__/StudentHome.test.ts` | 新增主卡等级定位断言：DEMO 场景断言“等级定位 / 未配置等级带 / 演示规则仅用于流程演示，不映射正式等级 / 86.0 / 100 分 / 无分段填充”；正式等级场景断言“良好 / 距「优秀」还差 4.0 分 / 86.0 / 120 分 / 4 段等级带”。 |
| `frontend/src/components/__tests__/EChart.test.ts`（并行会话同步） | 随数据表抽屉/打印专用表更新用例（9 项通过）。 |

> 说明：`EChart.vue` 的“查看数据表 → 侧边抽屉”与打印专用表为并行会话改动，本任务合并保留并一并实测；本次修复负责主卡自然高度/等级定位/底部对齐、列标签精简、右列加宽，以及最终回归验证。

## 3. 修复后实测（Edge headless，真实 5173 + 18080）

| 场景 | 主卡高 / 图表卡高 | 主卡底部空白（超出内边距） | 底部说明/按钮 | 数据表“贡献分” | 页面横向溢出 / 错误 |
| --- | --- | --- | --- | --- | --- |
| 1920×1080（真实 2 项） | 445.2 / 449.3 | **1.0px**（仅 1px 边框；底边距 22px） | 冻结说明/按钮在卡内，按钮底距 23px | 抽屉 560px，表 518/518，“贡献分”表头+单元格完整可见 | 0 / 0 |
| 1440×900（真实 2 项） | 464.0 / 449.3 | **1.0px** | 同左 | 518/518，完整可见 | 0 / 0 |
| **1280×720**（真实 2 项） | 497.2 / 469.1 | **1.0px** | 同左（按钮换行后靠右） | 518/518，完整可见 | 0 / 0 |
| 390×844（真实 2 项，单列） | 672.9 / 503.1 | **1.0px**（底边距 16px） | 同左 | 抽屉 374px，表 332/332，完整可见 | 0 / 0 |
| 1920×1080（8 项明细 mock 压力） | **445.2** / 652.1 | **1.0px**（主卡高度不随图表增高） | 同左 | 518/518，完整可见 | 0 / 0 |
| 1280×720（8 项明细 mock 压力） | **497.2** / 731.3 | **1.0px** | 同左 | 518/518，完整可见 | 0 / 0 |
| 1440×900（正式等级 GB mock） | 445.2 / 449.3 | **1.0px** | 同左 | 518/518，完整可见 | 0 / 0 |

- **修复前 vs 修复后（主卡底部空白，扣除内边距）**：1920：114.1px → **1.0px**；1440：114.1px → **1.0px**；1280：81.9px → **1.0px**。8 项明细下主卡高度与 2 项时完全一致（1920 445.2 / 1280 497.2），不再被右卡拉长。
- **等级定位**：真实 DEMO 数据（86.0 分、`levelsEnabled=false`）显示“等级定位 86.0 / 100 分 · 未配置等级带 · 演示规则仅用于流程演示，不映射正式等级”，进度标记 86%；正式等级 mock（满分 120）显示“86.0 / 120 分 · 良好 · 距「优秀」还差 4.0 分”，4 段等级带，标记 71.67%。
- **分数下钻表（`ScoreBreakdown`）**：1920/1440/1280 表宽 1230/1086/926，“加权贡献分”列 right=1684/1372/1212 均在表内；390 切换为卡片式（`headDisplay=none`），“加权贡献分”仍可见。
- 页面无横向溢出；7 个场景 `pageerror=0`、无相关 console error；登录后接口无失败。

![主卡自然高度与等级定位](00-hero-overview.png)

![右侧数据表贡献分列完整可见](00-datatable-drawer.png)

## 4. 验证命令与结果

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 定向单测 | `node node_modules/vitest/vitest.mjs run src/views/__tests__/StudentHome.test.ts src/components/__tests__/EChart.test.ts` | **2 文件 / 14 项通过**（StudentHome 5、EChart 9），exit 0 |
| 关联组件单测 | `node node_modules/vitest/vitest.mjs run src/components/__tests__/GradeScaleBand.test.ts src/components/__tests__/ScoreBreakdown.test.ts` | **2 文件 / 9 项通过**，exit 0 |
| 类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | exit 0 |
| 生产构建 | `node node_modules/vite/bin/vite.js build --outDir ../.runtime/score-overview-build --emptyOutDir` | exit 0（13.27s） |
| 浏览器布局验收 | `node tests/e2e/student_score_overview_verify.mjs`（真实 5173 + 18080，Edge） | exit 0；7 个场景全部通过；结果见 `result.json` |

## 5. 截图清单

- `00-hero-overview.png`：主卡自然高度 + 正式等级定位（1440×900）与 8 项明细压力（1920×1080）拼图。
- `00-datatable-drawer.png`：1280×720 打开数据表抽屉后的整页与抽屉特写。
- `1920x1080-real-{hero,chart-table,drawer}.png`、`1440x900-real-*.png`、`1280x720-real-*.png`、`390x844-real-*.png`：真实 2 项数据四视口。
- `1920x1080-8items-*.png`、`1280x720-8items-*.png`：8 项明细压力场景（route mock 明细）。
- `1440x900-formal-*.png`：正式等级 GB 场景（route mock 等级）。

## 6. 边界 / 未验证

- 8 项明细压力场景与正式等级（GB）场景仅对 `/api/v1/me/tests` 与 `/api/v1/me/tests/2` 做 route mock（用于布局压力与等级样式展示），其余接口走真实后端；真实开发库当前为 DEMO 规则、2 项明细。
- 仅 Edge headless（Chromium）1440×900 / 1920×1080 / 1280×720 / 390×844 浅色；未做 Firefox/Safari、深色主题实测或人工逐像素目视（当前环境模型不支持读图；截图可人工打开复核）。
- 右侧“查看数据表”已由并行会话改为侧边抽屉，贡献分列在抽屉内完整展示；若需保留卡片内展开的旧交互，需回退 `EChart.vue` 抽屉改造（本次未回退）。
- 未改后端、评分计算与接口；未执行 `git commit/push`。
