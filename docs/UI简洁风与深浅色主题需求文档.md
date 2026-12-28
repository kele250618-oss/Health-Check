# 简洁风界面重构与深色/浅色主题切换需求文档

| 项目 | 内容 |
| --- | --- |
| 文档编号 | UI-THEME-01 |
| 版本 | v1.0 |
| 日期 | 2026-12-28 |
| 适用系统 | 《基于大模型的体质健康测试系统设计与实现》（FitInsight / Health Check） |
| 技术栈 | Vue 3 + Vite + TypeScript + Element Plus |
| 文档状态 | 已实现（2026-12-28 14:28，未提交；见 `progress.md` §108、`test-record.md` §78、`docs/evidence/ui-theme-20261228/`） |
| 关联入口 | `frontend/src/styles/main.css`、`frontend/src/layouts/AppLayout.vue`、`frontend/src/main.ts`、`frontend/index.html` |

---

## 1. 背景与目标

### 1.1 背景

当前系统前端以深绿/深黑侧边栏 + 浅色内容区为主，功能入口随迭代增多后侧边栏呈一列平铺，信息密度高、层级不清晰；同时全站只有一套浅色主题，没有深色（夜间）界面，各页面存在部分硬编码色值，图表颜色也未与主题变量联动。

### 1.2 目标

1. 将全站视觉统一为“简洁留白风”：浅灰/白底、低对比度细分隔线、克制的主色点缀、宽松留白、轻量圆角，减少装饰性元素。
2. 参考桌面工具类应用的侧边任务栏结构，重构左侧导航：顶层入口直出、同类型功能归入可折叠分组，子项通过缩进 + 左侧竖线 + 展开箭头体现层级；浅色模式下侧栏为浅灰白底，不再使用整块深色侧栏。
3. 新增“白天（浅色）/ 黑夜（深色）”两套界面，支持顶栏一键切换、跟随系统、本地持久化、刷新不闪烁。
4. 所有颜色、圆角、阴影、间距统一走 CSS 变量；Element Plus 组件、ECharts 图表、图片占位与 Logo 均随主题自适应。
5. 只改前端展示与主题机制，不改路由、接口、业务逻辑与既有功能。

### 1.3 非目标

- 不新增、不删除、不重命名任何菜单项及其路由。
- 不修改后端接口、数据库、权限与业务流程。
- 不引入新的 UI 框架或重型依赖；图标沿用 `@element-plus/icons-vue`。
- 不做高对比度模式、打印主题、自定义主题色配置。

---

## 2. 现状问题

| 编号 | 问题 | 影响 |
| --- | --- | --- |
| P-01 | 浅色模式下侧边栏为深色块，视觉对比过重 | 与简洁留白风格冲突，页面显得拥挤 |
| P-02 | 管理端 15 个菜单项一列平铺，无分组与折叠 | 菜单过长，查找效率低，层级不清晰 |
| P-03 | 全站只有浅色主题，无 `html.dark` 变量与 Element Plus 暗色适配 | 无法提供夜间界面 |
| P-04 | 部分组件/图表存在硬编码色值与固定配色 | 切换主题后易出现白底残留、文字看不清 |
| P-05 | 侧边栏品牌使用 `<AppLogo light />` 固定浅色文字 | 浅色侧栏下品牌文字对比度不足 |
| P-06 | 卡片、输入框、弹窗的圆角/阴影/边框缺乏统一层级 | 界面元素观感不统一 |

---

## 3. 设计参考：侧边任务栏拆解

参考图为一个极简桌面应用的左侧导航栏，核心特征如下。

### 3.1 结构组成（自上而下）

1. **顶部品牌/角色区**：品牌标识 + 当前角色工作区胶囊 + 登录账号。
2. **功能菜单区**：
   - 顶层直接入口：整行横向排列“线性图标 + 文字”，高度一致。
   - 分组入口：与顶层入口同排，右侧增加折叠箭头；展开时下方显示子项。
   - 子项：相对父级向右缩进，左侧有一条 1px 竖向引导线贯穿子项区域。
   - 分割线：1px 水平细线，用于区分“顶层入口 / 分组区 / 底部设置”等大块。
   - 徽章：文字右侧可带小号胶囊标签（如 Hot / Beta 样式），本系统统一使用扁平浅底胶囊，不用渐变。
3. **底部说明区**：演示环境提示与版本信息，低对比度纯文本。

### 3.2 视觉规格（参考值）

| 元素 | 规格 |
| --- | --- |
| 侧边栏宽度 | 展开 224px（沿用 `--sidebar-w`）；整体折叠 64px（沿用 `--sidebar-w-collapsed`） |
| 侧边栏底色（浅色） | `#F8F9F9`，右侧 1px 分隔线 `#E6E9E8` |
| 侧边栏底色（深色） | `#131615`，右侧 1px 分隔线 `#262B29` |
| 内边距 | 左右 12px，顶部 16–20px，底部 16px |
| 顶层/分组行 | 高 40px，圆角 10px，左右内边距 10–12px，图标 18px，图标与文字间距 10px，字号 14px、字重 500 |
| 子项行 | 高 38–40px，左缩进 36–40px，图标 16px，字号 13–14px、字重 400–500 |
| 子项竖线 | 1px 宽，距左约 20px，颜色 `--color-sidebar-border`，上下缩进 4px |
| 折叠箭头 | 右侧，14px，浅色 `--color-sidebar-text-muted`；展开 `ArrowUp`/`ArrowDown`，收起 `ArrowRight`/`ArrowDown` |
| 激活态 | 整行浅色圆角胶囊底（浅色 `--color-sidebar-active`；深色 `--color-sidebar-active`），文字加粗为 `--color-sidebar-text-strong`，不使用左侧色条 |
| 悬停态 | 整行 `--color-sidebar-hover` 圆角底，文字略提亮 |
| 分割线 | 1px，颜色 `--color-sidebar-border`，上下外边距 8px，左右缩进 8px |
| 徽章 | 高约 18–20px，圆角 999px，字号 11px，扁平浅底 + 同色系深字（主色/信息色），无渐变 |
| 分组备注 | 分组内存在激活项但分组收起时，在分组标题右侧箭头左边显示 6px 小圆点（主色）或标题提亮 |

### 3.3 参考图借鉴与不照搬

| 参考图元素 | 本系统处理 |
| --- | --- |
| 浅灰白侧栏 + 细边框 + 大留白 | 采纳 |
| 顶层入口 + 分组折叠 + 子项缩进 + 竖线引导 | 采纳 |
| 整行圆角胶囊激活态 | 采纳 |
| 扁平小胶囊徽章（Beta 风格） | 采纳（`业务` 徽章同步改为扁平浅底胶囊） |
| “Hot”渐变徽章 | 不照搬渐变，改用主色浅底胶囊 |
| 外链图标（↗） | 仅在确有外部打开行为时使用；本系统侧边栏菜单项不新增外链图标 |
| 粗体超大标题、装饰色块 | 不照搬，保持管理系统的克制密度 |

---

## 4. 需求范围

### 4.1 包含

- 全局设计令牌重构（浅色 / 深色两套）。
- 侧边栏简洁风重构与分组折叠。
- 顶栏、卡片、表格、表单、弹窗、标签、状态提示等基础视觉统一。
- 浅色 / 深色 / 跟随系统三态主题切换与持久化。
- 顶栏切换按钮、Element Plus 暗色适配、ECharts 图表主题联动、Logo 与图片占位适配。
- 相关单元测试、类型检查与构建验证。

### 4.2 不包含

- 页面业务功能新增或调整。
- 路由表、菜单权限、后端接口变更。
- 移动端原生 App 适配。

---

## 5. 详细需求

### 5.1 设计令牌（CSS 变量）

所有颜色必须定义在 `frontend/src/styles/main.css` 的 `:root`（浅色）与 `html.dark`（深色）中，组件不得直接书写十六进制或 rgba 色值。

#### 5.1.1 全局中性色与主色

| 变量 | 浅色模式 | 深色模式 | 用途 |
| --- | --- | --- | --- |
| `--color-bg-page` | `#F6F7F7` | `#101211` | 页面底色 |
| `--color-bg-surface` | `#FFFFFF` | `#171A19` | 卡片、弹层、表格底 |
| `--color-bg-muted` | `#F3F4F4` | `#1D2120` | 弱化区块、表头 |
| `--color-bg-hover` | `#EEF0EF` | `#242928` | 悬停底色 |
| `--color-border` | `#E5E7E6` | `#2A302E` | 常规边框 |
| `--color-border-strong` | `#D2D6D4` | `#3A423F` | 强调边框 |
| `--color-border-light` | `#EFF1F0` | `#232827` | 分割线、卡片内分隔 |
| `--color-text-primary` | `#1A1D1C` | `#E8ECEA` | 主文字 |
| `--color-text-secondary` | `#5C6360` | `#A7B0AD` | 次要文字 |
| `--color-text-tertiary` | `#8A918E` | `#7F8986` | 辅助说明 |
| `--color-text-placeholder` | `#A9AFAC` | `#5F6966` | 占位文字 |
| `--color-primary` | `#0E5C4F` | `#5FB7A5` | 主色 |
| `--color-primary-hover` | `#0B4A40` | `#79C7B6` | 主色悬停 |
| `--color-primary-soft` | `#E9F1EF` | `rgba(95,183,165,0.14)` | 主色浅底 |
| `--color-primary-border` | `#C9DED7` | `rgba(95,183,165,0.32)` | 主色描边 |
| `--color-success` | `#2E7D5B` | `#57B58A` | 成功 |
| `--color-success-soft` | `#E9F3EE` | `rgba(87,181,138,0.14)` | 成功浅底 |
| `--color-success-border` | `#C9E2D7` | `rgba(87,181,138,0.32)` | 成功描边 |
| `--color-warning` | `#B26A1B` | `#D9A05B` | 警告 |
| `--color-warning-soft` | `#FBF1E3` | `rgba(217,160,91,0.14)` | 警告浅底 |
| `--color-warning-border` | `#EBD6BB` | `rgba(217,160,91,0.32)` | 警告描边 |
| `--color-danger` | `#B23C34` | `#E07A70` | 危险/错误 |
| `--color-danger-soft` | `#FAECEA` | `rgba(224,122,112,0.14)` | 危险浅底 |
| `--color-danger-border` | `#EFCFCB` | `rgba(224,122,112,0.32)` | 危险描边 |
| `--color-info` | `#4A6478` | `#8DA8BC` | 信息 |
| `--color-info-soft` | `#ECF1F5` | `rgba(141,168,188,0.14)` | 信息浅底 |
| `--color-info-border` | `#D4DEE7` | `rgba(141,168,188,0.32)` | 信息描边 |
| `--color-demo-fg` | `#8A4B0F` | `#E0B27A` | 演示环境标记文字 |
| `--color-demo-bg` | `#FBF0DE` | `rgba(217,160,91,0.16)` | 演示环境标记底色 |
| `--color-demo-border` | `#E6C79B` | `rgba(217,160,91,0.36)` | 演示环境标记描边 |
| `--color-overlay` | `rgba(12,20,18,0.45)` | `rgba(0,0,0,0.6)` | 遮罩 |
| `--color-focus-ring` | `rgba(14,92,79,0.22)` | `rgba(95,183,165,0.30)` | 焦点环 |
| `--color-scrollbar` | `#C9D2CF` | `#39413E` | 滚动条 |

#### 5.1.2 侧边栏专用色

| 变量 | 浅色模式 | 深色模式 | 用途 |
| --- | --- | --- | --- |
| `--color-sidebar-bg` | `#F8F9F9` | `#131615` | 侧栏底色 |
| `--color-sidebar-hover` | `#EFF1F1` | `#1D2220` | 菜单悬停 |
| `--color-sidebar-active` | `#E7EBEA` | `#232B28` | 菜单激活 |
| `--color-sidebar-border` | `#E6E9E8` | `#262B29` | 侧栏边框、分割线、子项竖线 |
| `--color-sidebar-accent` | `#0E5C4F` | `#5FB7A5` | 角色圆点、提示圆点 |
| `--color-sidebar-text` | `#303835` | `#B7C0BD` | 普通菜单文字 |
| `--color-sidebar-text-muted` | `#7D8682` | `#7D8683` | 分组标题、箭头、辅助文字 |
| `--color-sidebar-text-strong` | `#141817` | `#F2F5F4` | 激活/悬停文字、品牌文字 |

#### 5.1.3 图表变量

| 变量 | 浅色模式 | 深色模式 |
| --- | --- | --- |
| `--chart-1` | `#0E5C4F` | `#5FB7A5` |
| `--chart-2` | `#4A8C7E` | `#4E8D80` |
| `--chart-3` | `#93BCB1` | `#7BA39A` |
| `--chart-4` | `#C3CBC8` | `#56605C` |
| `--chart-grid` | `#E8EDEB` | `#2A302E` |
| `--chart-axis` | `#8C9794` | `#8A9491` |
| `--chart-surface` | `#FFFFFF` | `#171A19` |

#### 5.1.4 圆角、阴影、布局

| 变量 | 浅色/深色通用值 | 说明 |
| --- | --- | --- |
| `--radius-sm` | `4px` | 小标签、小图标按钮 |
| `--radius-md` | `8px` | 按钮、输入框、下拉框 |
| `--radius-lg` | `10px` | 侧边栏菜单项、卡片内小容器 |
| `--radius-xl` | `12px` | 卡片、弹窗、抽屉 |
| `--radius-pill` | `999px` | 状态标签、徽章 |
| `--shadow-card` | 浅色 `0 1px 2px rgba(20,32,30,0.04)`；深色 `0 1px 2px rgba(0,0,0,0.4)` | 卡片阴影 |
| `--shadow-popover` | 浅色 `0 8px 24px rgba(20,32,30,0.10)`；深色 `0 12px 32px rgba(0,0,0,0.5)` | 弹层阴影 |
| `--sidebar-w` | `224px` | 侧栏展开宽度 |
| `--sidebar-w-collapsed` | `64px` | 侧栏整体折叠宽度 |
| `--topbar-h` | `56px` | 顶栏高度 |
| `--content-max` | `1280px` | 内容区最大宽度 |

> 说明：本次“简洁留白风”允许容器圆角到 10–12px（旧规范最大 8px 仅针对旧风格），但仍禁止 16px 以上超大圆角、渐变、发光、玻璃拟态与重阴影。

### 5.2 侧边栏需求

#### 5.2.1 菜单分组方案（所有原菜单项一个不少）

**管理端（ADMIN，15 项）**

| 类型 | 名称 | 菜单项 |
| --- | --- | --- |
| 顶层直出 | — | 系统治理台、统计分析与可视化、免测与批次总览 |
| 分组 | 基础与权限 | 账号管理、班级与授权、项目字典、评分规则版本 |
| 分组 | 系统运维 | 审计日志、系统公告、模型接入与切换控制台 |
| 分组 | 训练与营养 | 训练模板录入、食堂菜品与供应、食物营养库 |
| 分组 | 教学视角 | 体测教学视角、班级成长汇总（治理视角） |

**学生端（STUDENT，12 项）**

| 类型 | 名称 | 菜单项 |
| --- | --- | --- |
| 顶层直出 | — | 我的体质档案、历史成绩与对比、体测报告分层解读 |
| 分组 | 综合提升 | 综合提升工作台、训练计划与打卡、体质画像与模拟、饮食营养参考、每周复盘周报 |
| 分组 | 健康指导 | 健康筛查与训练指南、营养参考搭配、附近运动场所 |
| 顶层直出 | — | 授权设置 |

**教师端（TEACHER，6 项）**

| 类型 | 名称 | 菜单项 |
| --- | --- | --- |
| 顶层直出 | — | 学生成绩登记 |
| 分组 | 教学与成长 | 计划调整审核、周报解释复核、班级成长汇总 |
| 分组 | 训练治理 | 训练模板治理、训练处方复核 |

#### 5.2.2 数据结构

```ts
interface MenuItem {
  to: string
  label: string
  icon: typeof DataAnalysis
  match: string
  badge?: string
}

interface MenuGroup {
  key: string
  title: string
  items: MenuItem[]
}

interface MenuSection {
  /** 无标题分组：直接平铺的顶层入口（可空） */
  items: MenuItem[]
  /** 可折叠分组（可多个，可空） */
  groups: MenuGroup[]
  /** 该段之后是否渲染分割线 */
  dividerAfter?: boolean
}
```

按角色返回 `MenuSection[]`，菜单项的 `to`、`label`、`icon`、`match`、`badge` 必须与现状完全一致。

#### 5.2.3 折叠交互

| 编号 | 需求 |
| --- | --- |
| SB-01 | 分组标题整行可点击（`<button type="button">`），带 `aria-expanded` 与 `aria-controls`，支持 Enter/Space 切换。 |
| SB-02 | 首屏只自动展开当前路由所在分组；当前路由不在任何分组时，所有分组默认收起。 |
| SB-03 | 路由变化时自动展开目标路由所在分组；若用户手动收起当前激活分组，不立即强制展开，等下一次路由变化再展开。 |
| SB-04 | 支持同时展开多个分组；分组展开状态按角色持久化到 `localStorage`，key 为 `hc.sidebar.groups.<ROLE>`，读写需 try/catch。 |
| SB-05 | 分组内有激活项但分组收起时，分组标题显示主色小圆点提示，用户仍可看到当前页所在组。 |
| SB-06 | 桌面端整体折叠（`desktopCollapsed=true`）时，隐藏分组标题与折叠箭头，将所有菜单项以“图标 + tooltip”平铺展示，每个入口仍可用。 |
| SB-07 | 移动端抽屉（≤1100px）中分组折叠同样生效，路由跳转后按现有逻辑关闭抽屉。 |
| SB-08 | 箭头随展开状态切换方向，展开/收起采用轻量过渡（高度或透明度约 160–200ms），并尊重 `prefers-reduced-motion`。 |

#### 5.2.4 视觉与布局

| 编号 | 需求 |
| --- | --- |
| SB-11 | 浅色侧栏使用 `--color-sidebar-bg`，与页面间以 1px 右边框分隔；不再使用深色侧栏。 |
| SB-12 | 品牌区 `<AppLogo>` 不得固定写 `light`，需按当前主题传入（深色主题用浅色文字，浅色主题用默认深色文字）。 |
| SB-13 | 角色胶囊与菜单区之间、顶层入口与分组区之间用 1px 分割线分隔；分割线左右缩进 8px。 |
| SB-14 | 顶层入口与分组标题行高 40px，圆角 10px；子项行高 38–40px，左侧缩进约 36–40px，左侧 1px 竖向引导线贯穿子项列表。 |
| SB-15 | 激活态为整行圆角胶囊底色 + 加粗文字，不再使用左侧 2px 色条；悬停态为浅一档底色。 |
| SB-16 | 菜单徽章（如“业务”）与分组徽章统一为扁平浅底胶囊，字号 11px，不加渐变。 |
| SB-17 | 侧栏整体折叠动画、品牌文字/角色代码/底部说明的隐藏过渡保持现有行为。 |

### 5.3 顶栏与内容区需求

- 顶栏背景与内容区融合，底部 1px `--color-border` 分隔线，不使用毛玻璃；高度保持 `--topbar-h`。
- 顶栏右侧新增主题切换按钮：32×32，与通知铃铛同风格（细边框、圆角 8px），位于通知铃铛左侧。
  - 浅色模式显示 Moon 图标，提示“切换到深色模式”。
  - 深色模式显示 Sunny 图标，提示“切换到浅色模式”。
  - 具 `aria-label`、`title` 与可见焦点环，支持键盘操作。
- 内容区保持最大宽度 1280px 与 24px 内边距；页面标题 20–24px / 600，正文 14px，辅助文字 12px，低对比度辅助文字使用 `--color-text-tertiary`。
- 卡片统一白底/深色面底 + 1px 边框 + 12px 圆角，阴影只用 `--shadow-card` 或不用；卡片内边距 16–24px。

### 5.4 基础组件视觉需求

| 组件 | 需求 |
| --- | --- |
| 按钮 | 主按钮实心主色 + 悬停主色加深；次按钮透明底 + 1px 细边框；文字按钮无边框；圆角 8px；不加渐变、发光 |
| 输入框 / 下拉 | 边框 `--color-border`，圆角 8px，聚焦时 2px 柔和主色焦点环（`--color-focus-ring`） |
| 表格 | 只保留横向细分隔线，无重斑马纹；表头背景 `--color-bg-muted`；行悬停 `--color-bg-hover`；行高舒展 |
| 弹窗 / 抽屉 | 背景 `--color-bg-surface`，12px 圆角，`--shadow-popover`，遮罩 `--color-overlay` |
| 标签 / 状态 | 胶囊圆角，语义色浅底 + 同色系文字 + 1px 浅描边；深色模式同步使用深色语义变量 |
| 提示条 | 语义色浅底 + 1px 描边 + 对应文字色，不使用大色块 |
| 空/加载/错误态 | 保持现有组件结构，颜色全部变量化，深色模式无白底残留 |

### 5.5 主题切换需求

| 编号 | 需求 |
| --- | --- |
| TH-01 | 支持三种偏好：`light`（浅色）、`dark`（深色）、`system`（跟随系统）；首次访问默认 `system`。 |
| TH-02 | 用户手动切换后写入 `localStorage['hc.theme']`；读写需 try/catch，隐私模式下不报错。 |
| TH-03 | 主题落地方式：给 `document.documentElement` 切换 `dark` class（兼容 Element Plus `html.dark` 变量），同时维护 `dataset.theme` 与 `color-scheme: light/dark`。 |
| TH-04 | `system` 模式监听 `prefers-color-scheme: dark` 的 `change` 事件实时切换，组件卸载时移除监听。 |
| TH-05 | `frontend/index.html` `<head>` 中在应用脚本前加入内联初始化脚本，首帧前加好 `dark` class 与主题属性，避免刷新白闪。 |
| TH-06 | 顶栏按钮调用 `toggleTheme()` 在浅/深之间即时切换并持久化；`<meta name="theme-color">` 随主题更新（浅色 `#F7F7F7`，深色 `#101211`）。 |
| TH-07 | 可选：账户菜单内提供“外观：跟随系统 / 浅色 / 深色”三选一，复用同一 `useTheme` 状态，不另起一套逻辑。 |
| TH-08 | 新增 `frontend/src/composables/useTheme.ts`，导出 `mode`、`resolvedTheme`、`setMode(mode)`、`toggleTheme()`，状态全局共享、响应式。 |

### 5.6 Element Plus 适配

1. `frontend/src/main.ts` 引入顺序：`element-plus/dist/index.css` → `element-plus/theme-chalk/dark/css-vars.css` → `./styles/main.css`（保证自定义变量覆盖 Element Plus）。
2. 在 `:root` 与 `html.dark` 中同时重写以下 Element Plus 变量：
   - 主色/成功/警告/危险/信息：`--el-color-primary`、`-light-3/5/7/8/9`、`-dark-2` 及对应语义色系列；
   - 文字：`--el-text-color-primary/regular/secondary/placeholder/disabled`；
   - 边框：`--el-border-color`、`-light`、`-lighter`、`-extra-light`、`-dark`、`-darker`；
   - 背景与填充：`--el-bg-color`、`--el-bg-color-page`、`--el-bg-color-overlay`、`--el-fill-color` 系列；
   - 遮罩与阴影：`--el-mask-color`、`--el-box-shadow` / `-light` / `-lighter`。
3. 组件（`el-button`、`el-input`、`el-select`、`el-table`、`el-dialog`、`el-drawer`、`el-tooltip`、`el-message`、`el-message-box`、`el-pagination` 等）应通过变量自动跟随主题，禁止在页面中逐个写死颜色覆盖。

### 5.7 图表与图片适配

- ECharts 图表颜色统一从 CSS 变量读取（`--chart-1~4`、`--chart-surface`、`--chart-grid`、`--chart-axis` 及文字颜色），不得硬编码。
- 监听 `resolvedTheme` 变化，在 `nextTick` 后重新读取变量并更新图表 option 或重建实例，保证深色模式下坐标轴、图例、网格、tooltip 可读。
- `VenueImage` 等图片占位容器在深色模式使用 `--color-bg-muted` 底色，加载过程避免白块闪烁。
- 登录页、DemoBadge、通知面板、FeatureSearch 下拉、移动端遮罩与抽屉等全部跟随主题变量。

### 5.8 响应式与可访问性

- ≤1100px 时侧边栏转为抽屉，顶栏显示菜单按钮；抽屉内分组折叠同样生效。
- 顶栏主题按钮、分组标题、菜单项均需有可见 `:focus-visible` 焦点样式。
- 浅色与深色模式下正文文字与背景对比度满足 WCAG AA（≥4.5:1），辅助文字不低于 3:1。
- 图标仅装饰性时标注 `aria-hidden="true"`；主题切换按钮与分组按钮必须有可读 `aria-label` 或文本。

---

## 6. 技术实现约束与涉及文件

| 文件 | 变更类型 | 说明 |
| --- | --- | --- |
| `frontend/src/styles/main.css` | 修改 | 重写 `:root` 浅色令牌，新增 `html.dark` 深色令牌，补齐 Element Plus 变量映射 |
| `frontend/src/main.ts` | 修改 | 增加 Element Plus 暗色变量样式引入，保证顺序在自定义 `main.css` 之前 |
| `frontend/index.html` | 修改 | 增加首帧前主题初始化内联脚本 |
| `frontend/src/composables/useTheme.ts` | 新增 | 主题状态、持久化、系统主题监听、toggle/setMode |
| `frontend/src/layouts/AppLayout.vue` | 修改 | 侧边栏分组折叠 + 简洁风重构、顶栏主题切换按钮、AppLogo 主题适配 |
| `frontend/src/components/AppLogo.vue` | 修改 | 适配浅色/深色侧栏品牌文字与图形对比度（如需） |
| `frontend/src/components/VenueImage.vue` | 修改 | 占位底色跟随主题变量 |
| 图表相关组件 | 修改 | 读取主题变量并在主题变化时刷新 |
| 其它 `.vue` 页面/组件 | 按需修改 | 仅替换硬编码颜色为 CSS 变量，不改业务逻辑 |
| `frontend/src/composables/__tests__/useTheme.test.ts` | 新增（可选） | 主题工具单测 |

禁止事项：

- 不得增删菜单项、修改路由 `to`、`label`、`icon`、`match`。
- 不得修改后端、API、数据库、权限判断、业务文案含义。
- 不得在组件中直接写十六进制/rgba 颜色（图表运行期读取变量除外）。
- 不得使用渐变（参考图 Hot 徽章渐变不照搬）、发光、玻璃拟态、emoji 图标。
- 不得引入新的第三方图标库或 UI 库。

---

## 7. 接口设计（`useTheme`）

```ts
export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'hc.theme'
export const SYSTEM_DARK_QUERY = '(prefers-color-scheme: dark)'

export const themeState: {
  mode: Readonly<Ref<ThemeMode>>
  resolvedTheme: Readonly<Ref<ResolvedTheme>>
}

export function initializeTheme(): void   // 应用入口调用一次：读取偏好、应用主题、订阅系统主题变化
export function setMode(nextMode: ThemeMode): void
export function toggleTheme(): void       // 在 light / dark 间切换并持久化

export interface UseThemeReturn {
  mode: Readonly<Ref<ThemeMode>>            // 用户偏好，默认 'system'；只读，修改统一走 setMode
  resolvedTheme: Readonly<Ref<ResolvedTheme>> // 实际生效主题；只读
  setMode: (next: ThemeMode) => void
  toggleTheme: () => void
}

export function useTheme(): UseThemeReturn
```

行为约定：

- （已按此实现）`initializeTheme()` 读取 `localStorage['hc.theme']`，值为 `light`/`dark`/`system` 之外时按 `system` 处理；`useTheme()` 内部会兜底调用 `initializeTheme()`，可重复调用不重复初始化。
- `resolvedTheme = mode === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : mode`。
- 主题变化时同步 `html.classList.toggle('dark', ...)`、`html.dataset.theme`、`html.style.colorScheme` 与 `meta[name="theme-color"]`。
- 全局共享同一份响应式状态（`mode`/`resolvedTheme` 为只读 ref），组件不得直接改写；组件内通过 `setMode` / `toggleTheme` 修改。`useTheme()` 登记组件监听持有者，最后一个组件卸载后移除 `matchMedia` 监听。
- 非组件场景（如 `EChart.vue` / `utils/chart.ts`）可读取 `themeState.resolvedTheme`，但修改仍调用 `setMode` / `toggleTheme`。
- 打印样式：`main.css` 的 `@media print` 强制使用浅色令牌覆盖 `html.dark`，避免打印深色背景。

---

## 8. 验收标准

| 编号 | 验收项 | 通过条件 |
| --- | --- | --- |
| AC-01 | 浅色简洁风 | 侧栏为浅灰白底 + 1px 边框；内容区白底、细边框、留白舒展；无深色大块、无重阴影、无渐变 |
| AC-02 | 侧边栏分组 | 管理端 15 项、学生端 12 项、教师端 6 项全部存在且路由不变；顶层直出、分组折叠、子项缩进与竖线符合规范 |
| AC-03 | 侧边栏折叠交互 | 首屏仅展开当前路由所在分组；点击分组标题可展开/收起；路由切换自动展开目标分组；收起时激活分组有提示圆点 |
| AC-04 | 整体折叠模式 | 桌面端收起侧栏后所有菜单项以图标+tooltip 可用；移动端抽屉分组正常 |
| AC-05 | 主题切换 | 顶栏按钮可在浅/深色间即时切换，图标与提示文案随状态变化；无需刷新 |
| AC-06 | 主题持久化 | 刷新后保持上次选择；首次访问跟随系统；`system` 模式下修改系统外观实时生效 |
| AC-07 | 无闪烁 | 深色模式下刷新页面，首帧即深色，不出现先白后黑 |
| AC-08 | Element Plus 适配 | 按钮、输入框、下拉、表格、弹窗、抽屉、消息提示、分页在深色下无白底残留、无不可读文字 |
| AC-09 | 图表适配 | 深浅色切换后图表背景、网格、坐标轴文字、tooltip、图例均清晰可读 |
| AC-10 | 图片与品牌 | 深色下图片占位容器无白块；浅色/深色侧栏下 `AppLogo` 文字均清晰 |
| AC-11 | 质量门禁 | `npm run test`、`npm run typecheck`、`npm run build` 全部通过，现有测试不回归 |
| AC-12 | 业务无回归 | 登录、各角色主要页面、搜索、定位授权、通知、侧边栏折叠等原有功能与文案不变 |

---

## 9. 测试计划

### 9.1 自动化

- 在 `frontend` 目录运行：`npm run test`、`npm run typecheck`、`npm run build`。
- 可选新增 `useTheme` 单测（需 mock `matchMedia` 与 `localStorage`）：
  1. 默认 `system` 且系统为深色时 `resolvedTheme=dark`、`html.dark` 存在；
  2. `toggleTheme()` 在 light/dark 间切换并写入 `localStorage['hc.theme']`；
  3. `system` 模式下媒体查询 change 事件触发主题切换；
  4. 存储抛异常时不报错。

### 9.2 人工走查矩阵

角色：管理员 `admin` / 教师 `teacher1` / 学生 `student_a`（密码均为 `Demo@1234`）。

| 场景 | 浅色 | 深色 |
| --- | --- | --- |
| 登录页 | 检查背景、表单、按钮 | 检查输入框/按钮对比度 |
| 管理端：系统治理台、统计分析与可视化（图表）、账号管理（表格/弹窗）、审计日志 | 卡片、表格、筛选区 | 图表、弹窗、表格无白块 |
| 管理端：体测教学视角、班级成长汇总、训练模板录入、食堂菜品与供应、食物营养库、模型接入与切换控制台 | 侧栏分组展开/切换 | 侧栏分组展开/切换 |
| 教师端：学生成绩登记、周报解释复核、训练处方复核 | 分组折叠 | 分组折叠 |
| 学生端：我的体质档案、附近运动场所（图片占位）、训练指南、运动场所 | 占位图/图片 | 占位图/图片 |
| 侧栏整体折叠（仅图标）与移动端（≤1100px 抽屉） | 菜单可点、tooltip 正常 | 同左 |
| 刷新页面 / 切换系统深浅色（system 模式） | 无闪烁、自动跟随 | 同左 |

---

## 10. 风险与注意事项

| 风险 | 说明 | 应对 |
| --- | --- | --- |
| 硬编码色值残留 | 若干页面/组件写死颜色，深色模式下出现白底或深字 | 全目录检索 `#`、`rgb(`、`rgba(`，除 `main.css` 与图表变量读取外全部替换为变量 |
| ECharts 不自动响应 CSS 变量 | Canvas 颜色在实例创建时读取 | 封装统一图表主题读取函数，监听 `resolvedTheme` 后 `setOption` 或重建 |
| 刷新白闪 | 主题 class 在应用挂载后才设置 | `index.html` 内联脚本在首帧前设置 `html.dark` |
| 侧栏改造影响既有测试 | 测试可能依赖 `.menu-item` 结构或文本 | 保留现有 class 与文案结构，新增分组 class，仅做包裹层；同步更新测试 |
| AppLogo 固定 `light` | 浅色侧栏下品牌文字不可见 | 由主题决定 `:light="resolvedTheme === 'dark'"` |
| 大面积改样式影响可读性 | 深色下对比度不足 | 按令牌表取值并做 WCAG AA 对比度抽查 |
| 向用户写死“默认 8px 圆角”的旧约束 | 与简洁风参考图冲突 | 按本文档 5.1.4 更新为 8–12px 分级圆角 |

---

## 11. 交付与后续

- 本轮交付：设计令牌重构、侧边栏简洁风与分组折叠、深浅主题切换机制、组件/图表/图片适配、测试通过记录。
- 完成后建议在 `docs/progress.md` 追加一节变更记录（改动文件、验证命令、验收截图/说明）。
- 后续可选：高对比度模式、侧栏分组搜索定位、主题色自定义。

---

## 附录 A：配套开发提示词（可直接复制给开发模型）

> 说明：开发时可将下面整段作为提示词使用；如提示词与本文档正文冲突，以正文为准。

```text
请对《基于大模型的体质健康测试系统》前端做一次“简洁留白风 UI 重构 + 侧边任务栏分组折叠 + 浅色/深色主题切换”改造。只改前端展示与主题机制，不改路由、接口、业务逻辑和页面功能。完整需求见 docs/UI简洁风与深浅色主题需求文档.md，本提示词为执行版。

一、核心风格
- 参考极简桌面应用侧边任务栏：浅灰白侧栏、1px 细分隔线、整行圆角胶囊激活态、顶层入口 + 可折叠分组 + 子项缩进加左侧竖线引导、扁平小胶囊徽章、大量留白。
- 浅色模式：页面底 #F6F7F7，卡片 #FFFFFF，边框 #E5E7E6，主文字 #1A1D1C，主色继续用深松绿 #0E5C4F；侧栏浅灰白 #F8F9F9 + 右边框 #E6E9E8，不再用深色大块侧栏；激活项整行圆角胶囊底色 #E7EBEA、文字加粗 #141817，不再用左侧色条。
- 深色模式：页面底 #101211，卡片 #171A19，边框 #2A302E，主文字 #E8ECEA，主色提亮 #5FB7A5；侧栏 #131615、悬停 #1D2220、激活 #232B28、边框 #262B29、文字 #B7C0BD、强化文字 #F2F5F4、弱化 #7D8683。
- 全站只用 CSS 变量，组件禁止直接写十六进制/rgba；颜色、圆角、阴影、间距、字号全部走 frontend/src/styles/main.css 的 :root 与 html.dark。圆角分级：按钮/输入框 8px，侧栏菜单项 10px，卡片/弹窗/抽屉 12px，状态标签与徽章 999px 胶囊。禁止渐变（参考图的彩色渐变 Hot 徽章不照搬，改用主色浅底扁平胶囊）、发光、玻璃拟态、重阴影、emoji。

二、侧边栏（frontend/src/layouts/AppLayout.vue）
1. 结构：品牌区 → 角色胶囊 → “功能菜单”区（顶层直出入口 + 分割线 + 可折叠分组 + 子项）→ 底部演示说明与版本。分组内子项左侧 1px 竖向引导线（距左约 20px），子项左缩进约 36~40px。
2. 菜单数据改为分段结构 MenuSection[]（含顶层 items、分组 groups、dividerAfter），原菜单项的 to/label/icon/match/badge 一个不增不减不改：
   - 管理端(15项)：顶层直出 系统治理台、统计分析与可视化、免测与批次总览；分组「基础与权限」账号管理、班级与授权、项目字典、评分规则版本；分组「系统运维」审计日志、系统公告、模型接入与切换控制台；分组「训练与营养」训练模板录入、食堂菜品与供应、食物营养库；分组「教学视角」体测教学视角、班级成长汇总（治理视角）。
   - 学生端(12项)：顶层直出 我的体质档案、历史成绩与对比、体测报告分层解读；分组「综合提升」综合提升工作台、训练计划与打卡、体质画像与模拟、饮食营养参考、每周复盘周报；分组「健康指导」健康筛查与训练指南、营养参考搭配、附近运动场所；顶层直出 授权设置。
   - 教师端(6项)：顶层直出 学生成绩登记；分组「教学与成长」计划调整审核、周报解释复核、班级成长汇总；分组「训练治理」训练模板治理、训练处方复核。
3. 交互：分组标题为整行 <button type="button">，带 aria-expanded/aria-controls，支持 Enter/Space；右侧 14px 箭头（展开 ArrowUp/ArrowDown，收起 ArrowRight/ArrowDown）；首屏只自动展开当前路由所在分组，路由切换时自动展开目标分组；若用户手动收起当前激活分组则等下次路由变化再展开；可多组同时展开；展开状态按角色存 localStorage（key: hc.sidebar.groups.<ROLE>，try/catch）；分组内存在激活项而分组收起时，标题右侧显示主色小圆点提示。
4. 样式：顶层与分组标题行高 40px、圆角 10px、图标 18px、字号 14px/500；子项行高 38~40px、图标 16px、字号 13~14px；悬停整行 --color-sidebar-hover；激活整行 --color-sidebar-active 并加粗；分割线 1px --color-sidebar-border、左右缩进 8px、上下 8px；徽章（如“业务”）用 11px 扁平浅底胶囊，无渐变。
5. 桌面端侧栏整体折叠（desktopCollapsed）：隐藏分组标题与箭头，把所有菜单项按“图标+tooltip”平铺，全部入口仍可用，现有折叠过渡保持；移动端抽屉（≤1100px）分组逻辑同样生效。
6. 品牌 <AppLogo> 不能固定写 light，需按当前主题切换（深色主题用浅色文字，浅色主题用默认深色文字）。

三、主题切换机制
1. frontend/src/styles/main.css 中 :root 定义浅色全部变量，html.dark 覆盖同名变量为深色并设置 color-scheme，同时为两套模式重写 Element Plus 变量（--el-color-primary 及 light-3/5/7/8/9、--el-color-success/warning/danger/info 系列、--el-text-color-*、--el-border-color-*、--el-bg-color、--el-bg-color-page、--el-bg-color-overlay、--el-fill-color 系列、--el-mask-color、--el-box-shadow 等）。
2. frontend/src/main.ts 按顺序引入：element-plus/dist/index.css → element-plus/theme-chalk/dark/css-vars.css → ./styles/main.css。
3. 新增 frontend/src/composables/useTheme.ts：支持 mode: 'light'|'dark'|'system'（默认 system），resolvedTheme: 'light'|'dark'，setMode(mode)，toggleTheme()；通过给 html 切 class="dark" 生效并同步 dataset.theme、colorScheme；持久化 localStorage['hc.theme']（try/catch）；system 模式监听 matchMedia('(prefers-color-scheme: dark)') 的 change 并卸载时移除；全局共享状态。
4. frontend/index.html 的 <head> 在应用脚本前加内联初始化脚本，读取 localStorage['hc.theme']（缺省按 system + prefers-color-scheme），首帧前设置 html.dark 与 dataset.theme，避免刷新白闪；同步 meta[name="theme-color"]（浅色 #F7F7F7，深色 #101211）。
5. 顶栏右侧、通知铃铛左侧增加 32×32 主题切换按钮，样式与通知铃铛一致；浅色显示 Moon（切换到深色模式），深色显示 Sunny（切换到浅色模式），带 title/aria-label 与 focus-visible；点击调用 toggleTheme() 并持久化。可在账户菜单增加“外观：跟随系统/浅色/深色”三选一，但复用同一 useTheme。

四、全站简洁风与适配
- 顶栏：与内容区融合，1px 底部边框，无毛玻璃；页面标题 20~24px/600，正文 14px，辅助 12px。
- 卡片：白/深色面底 + 1px 边框 + 12px 圆角 + 极轻 --shadow-card，padding 16~24px。
- 按钮/输入/下拉：8px 圆角；主按钮实心主色、次按钮透明底细边框；聚焦用 --color-focus-ring；表格只留横向细分隔线、表头 --color-bg-muted、行悬停 --color-bg-hover；弹窗/抽屉 12px 圆角 + --shadow-popover；状态标签扁平胶囊。
- 全项目检索并替换硬编码颜色（#、rgb(、rgba(）为 CSS 变量（main.css 令牌定义与图表变量读取除外）；所有页面、组件、登录页、DemoBadge、通知面板、FeatureSearch、移动端遮罩都要在深色下正常，无白底残留。
- ECharts 图表改为从 --chart-*、--chart-surface、--chart-grid、--chart-axis 与文字变量读取颜色，并 watch resolvedTheme 在 nextTick 后 setOption/重建图表，保证坐标轴、图例、网格、tooltip 深浅模式都清晰。
- VenueImage 等图片占位容器深色下使用 --color-bg-muted 底色，避免白块。
- 不得改动业务逻辑、接口、文案含义、路由与表单校验；不得引入新的 UI 库或图标库。

五、测试与验收
- 运行 frontend 目录下 npm run test、npm run typecheck、npm run build 全部通过；如新增 useTheme 可补单测（mock matchMedia 与 localStorage，覆盖默认跟随系统、toggle 持久化、system 监听变化）。
- 验收：浅色侧栏为浅灰白简洁风且分组折叠正常；管理端 15 项/学生端 12 项/教师端 6 项菜单完整；首屏只展开当前分组、点击可收起/展开、路由切换自动展开目标分组、收起态当前分组有圆点；桌面端整体折叠后所有入口图标+tooltip 可用；顶栏按钮即时切换浅/深色并持久化，刷新不闪烁；深色下表格、表单、弹窗、抽屉、下拉、分页、图表、图片占位、Logo 全部可读无白块；原搜索、定位授权、通知等功能回归正常。
```