# 小析智能体助手 UI 风格切换：卡通 / 默认 · 需求与实施提示词

| 项目 | 内容 |
| --- | --- |
| 文档编号 | UI-ASSIST-SKIN-01 |
| 版本 | v1.0（需求与提示词；已实现并验收，2026-12-30） |
| 日期 | 2026-12-30 |
| 适用范围 | Web 端「小析」智能体助手（`frontend/src/components/XiaoXiAssistant.vue`、`XiaoXiMascot.vue`、`utils/assistant.ts`，经 `AppLayout.vue` 挂载） |
| 关联文档 | `docs/需求实现文档.md`（XX-05、UI-ASSIST-DOCK-01）、`docs/UI简洁风与深浅色主题需求文档.md`、`docs/小析四态立绘_生成提示词与接入说明.md` |
| 文档状态 | 需求分析、网络案例调研、实施提示词与实现验收均已完成；**已实现（Web 端，未改后端）**，结果见第 9 节与[证据目录](evidence/xiaoxi-skin-20261230/README.md)。 |
| 实施后需同步 | `docs/需求实现文档.md` 顶部、`docs/progress.md` 末节、`docs/test-record.md` 末节、`docs/evidence/xiaoxi-skin-YYYYMMDD/` |

---

## 1. 背景与目标

当前「小析」助手整套视觉都绑定了 Q 版四态透明 PNG 吉祥物（`xiaoxi-{idle,happy,remind,rest}.png` + 待机浮动 / 开心弹跳动画），出现在悬浮胶囊、问候气泡、面板标题（可戳一戳）、对话消息/思考中头像、戳一戳气泡等位置。

用户提出：**智能体工具 UI 可以切换成「卡通」和「默认」**。即在不改变助手功能、布局与数据口径的前提下，提供一套可逆的界面风格偏好：

- **卡通（cartoon）**：当前 Q 版四态 PNG + 萌系动效，完整保留。
- **默认（default）**：去卡通化、克制专业的智能体工具外观；用内联 SVG「心率脉冲 + 状态点」几何标记替代 Q 版角色，无浮动/弹跳动画，头像与气泡形态更方正统一。
- 切换入口放在面板头部操作区，一键即时切换，全组件同步生效并本地持久化。

---

## 2. 可行性分析

**可行，纯前端改造。**

1. 小析全部渲染集中在一个组件（`XiaoXiAssistant.vue`）与一个吉祥物子组件（`XiaoXiMascot.vue`），素材路径与状态映射集中在 `utils/assistant.ts`，6 处 `<XiaoXiMascot>` 调用点（以实际文件 `grep` 为准）都只需追加一个 `skin` 入参。
2. 皮肤是独立于明暗主题（`useTheme.ts`：`hc.theme` + `html.dark`）的显示偏好：只决定「头像/动效/圆角气质」，不改布局尺寸、字号、颜色 token，因此可与浅色/深色/跟随系统自由组合。
3. 默认档图标用内联 SVG + 现有 CSS 变量（`--color-primary`、`--color-primary-soft`、`--color-primary-border`、`--color-success`、`--color-warning`、`--color-info`），不新增位图素材、不发起图片请求、深浅色自动适配，离线可用。
4. 持久化沿用项目既有模式（`useTheme.ts` 的模块级单例 + `localStorage` + `try/catch` 回退），换皮肤不刷新页面、不丢对话记录/草稿/滚动位置/拖拽位置。
5. 风险与对策：

| 风险 | 对策 |
| --- | --- |
| 首屏闪现旧皮肤 | `useAssistantSkin` 在组件挂载前同步读 `localStorage` 初始化（小析是懒挂载的浮层组件，天然无首屏 FOUC；不必在 `index.html` 加阻塞脚本） |
| `localStorage` 被禁用/值损坏 | `try/catch` 读失败或非法值统一回退 `DEFAULT_ASSISTANT_SKIN`；写失败只影响下次访问 |
| 切换后布局跳动 | 两种皮肤外框尺寸、padding、gap 完全一致；仅更换内部图形与容器圆角/背景 |
| 默认档仍请求 PNG 造成浪费 | 仅在 `assistantSkin === 'cartoon'` 时调用 `preloadAssistantMascots()`，首次切到卡通时再懒预加载 |
| 与并行会话功能冲突 | 皮肤逻辑不触碰停靠、拖拽、30 秒空闲收起、输入框/问题栏拖拽缩放、单滚动容器、对话状态；所有 `<XiaoXiMascot>` 引用按当前文件实际情况补齐 `:skin` |
| 旧测试假设「总是 PNG」 | 现有吉祥物 PNG 用例显式传入 `skin: 'cartoon'`；新增默认档与切换/持久化用例；其余测试最小改动 |
| 去卡通化显得「AI 模板味」 | 默认档不使用渐变、霓虹、玻璃拟态、Emoji、拟人五官；只用 1px 描边 + 品牌主绿 + 单条心率折线 + 5px 状态点，留白克制，贴合系统既有 B 端政企风格 |

**非目标**：不改桌面端 `desktop/` 与移动端 `mobile/`；不改后端/接口/数据库/模型提示词；不做皮肤商店、自定义上传头像、更多档位；不改问候与快捷回复文案；不改布局结构、尺寸与任何业务交互；不改全局 `styles/main.css` 令牌。

---

## 3. 网络案例调研（2026-12-30 检索）

检索关键词：`AI 助手 UI 皮肤 切换 卡通 默认 主题 外观 设置 Chatbox LobeChat Cherry Studio`、`豆包 桌面端 主题 卡通 形象 切换 设置 智能体 头像 外观`、`chat assistant mascot avatar style toggle cartoon default theme setting UX`、`web theme switcher CSS custom properties data attribute localStorage`。

| 来源（网址） | 做法要点 | 对本需求的借鉴 |
| --- | --- | --- |
| OpenClaw · Settings（<https://docs.openclaw.ai/web/control-ui/settings>） | 外观主题为内置目录 + 个人/插件主题；主题不仅换配色，也可改变吉祥物（lobster mascot）；个人主题保存到账号、浏览器本地导入仅存本地；切换即时生效无需重启 | 皮肤/主题应是一份集中偏好，切换即时生效；「是否改变吉祥物」可作为主题的一部分；本地偏好与账号偏好分层 |
| ROG 豆叮 AI 助手 FAQ（<https://rog.asus.com.cn/support/faq/1053088/>） | 「设置 → 应用设置 → 主题人物」可选豆叮或艾朵；也可点击 AI 桌面助手图标切换主题人物；主题设置浅色/深色/跟随系统切换后实时生效 | 「主题人物」用单选切换、实时生效、入口贴近助手本体；明暗主题与人物形象相互独立 |
| 豆包 App 设置形象（<https://shouyou.3dmgame.com/gl/537394.html>；<https://www.meipian.cn/5bnge8d6>） | 智能体聊天页右上角「…」→ 设置形象 → 选择形象 → 确定；智能体可配置头像、声音、字号等 | 形象切换入口放在助手自身面板头部最自然；切换结果需持久保存，用户选择即可 |
| Beamer Docs · Customizing Themes（<https://beamer.us.document360.io/docs/themes-1>） | 主题设置中 `Avatar type` 可切换卡通角色（cartoon character）、自定义图片、或完全不显示头像 | 「头像类型」作为显示档位是成熟做法；默认档可以不是卡通角色，而是非拟人的中性标记 |
| Cherry Studio 外观设置（<https://cherryai.com.cn/docs/zh-cn/pre-basic/settings/display/>） | 外观偏好集中管理：主题（浅/深/系统）、主题颜色、显示与语言、消息、代码等；支持自定义 CSS | 外观偏好集中、分档清楚；本项目皮肤无需自定义 CSS，但需与既有明暗主题并列而不互相覆盖 |
| LobeChat 自定义主题（<https://unpkg.com/@lobehub/chat@1.47.4/README.zh-CN.md>） | 明亮/深色主题之外提供主题色定制，并提供「对话气泡模式 / 文档模式」这类**内容形态档位**；配置保存在浏览器本地 | 除颜色外，「气泡 vs 文档」证明形态档位（圆角气泡 ⇄ 方正工具感）是合理切换维度，可作为默认档与卡通档的差异之一 |
| ACM CHI 2025 · Customizing Emotional Support（<https://portal.acm.org/doi/10.1145/3706598.3713453>） | 允许用户定制聊天机器人的头像等外观；默认头像是机器人 emoji，用户可从 emoji 集选择；头像与输出模态是重要的定制维度 | 默认形态应中性、可识别、低干扰；卡通/拟人是可选的个性化层，而不是唯一形态 |
| Handoff.design · Dynamic Theming with CSS Custom Properties（<https://handoff.design/js-for-css-devs/dynamic-theming/>） | 用 `data-*` 属性 + CSS 自定义属性 + `localStorage` 实现切换；首屏前设置属性避免闪烁；存储读写包 `try/catch` | 采用 `data-xiaoxi-skin` + CSS 变量覆盖；小析为懒加载浮层，初始化时同步读取即可；本地存储异常安全降级 |
| OpenReplay · Creating a Theme Switcher with CSS Variables（<https://blog.openreplay.com/theme-switcher-css-variables/>） | 提供「读取已存值 → 应用 `data-theme` → 监听切换 → 存储失败不影响本次会话」的完整最小实现 | 与 `useTheme.ts` 的模块级单例写法一致，可直接复用同一工程范式 |

**调研结论**：把皮肤做成「独立于明暗主题的显示偏好 + 面板头部一键切换 + 本地持久化 + 全组件同步」是成熟做法；默认档取非拟人的中性几何标记，卡通档保留现有 Q 版四态，二者外框尺寸一致、仅形态与动效不同。

---

## 4. 需求定义

### 4.1 两档定义

| 档位 | 标识值 | 中文名 | 视觉与动效 |
| --- | --- | --- | --- |
| 默认 | `default` | 默认 | 内联 SVG「小析标记」：圆角方形底（`var(--color-primary-soft)` 填充 + `var(--color-primary-border)` 1px 描边）+ 单条心率脉冲折线（`var(--color-primary)`，圆头圆角，无填充）+ 右上角 5px 状态点（`idle` 主绿 / `happy` 成功绿 / `remind` 琥珀 / `rest` 灰蓝，未知状态回退主绿）；无卡通角色、无 Emoji、无文字、无渐变/发光/阴影；**无浮动与弹跳动画**；头像容器圆角方形（8px）、气泡与快捷问题圆角统一、不显示「气泡尾巴」；不请求 PNG |
| 卡通 | `cartoon` | 卡通 | 与当前版本完全一致：Q 版四态透明 PNG（`xiaoxi-{idle,happy,remind,rest}.png?v=...`）、圆形头像底、深色 1px 轻轮廓、待机 3s 上下浮动、开心 0.65s 单次弹跳、`prefers-reduced-motion` 关闭动画、图片失败「非 idle → idle → 文字徽章小析」三级回退 |

> 命名约定：代码与存储值只用 `default` / `cartoon`；界面文案只用「默认」「卡通」，不暴露 `skin` 等英文术语。

### 4.2 切换入口与交互

| 编号 | 需求 | 验收口径 |
| --- | --- | --- |
| UI-SKIN-01 | 面板头部操作区（`.xiaoxi-panel__actions`）在「刷新」按钮之前新增皮肤切换图标按钮（类名 `xiaoxi-icon-btn xiaoxi-skin-toggle`，`Brush` 线性图标 `aria-hidden`） | 面板打开可见该按钮；顺序为 皮肤切换 → 刷新 → 关闭；点击即可切换，不打开菜单、不弹窗 |
| UI-SKIN-02 | 按钮语义随当前档位变化：`aria-label` 与 `title` 为「切换界面风格为卡通（当前默认）」或「切换界面风格为默认（当前卡通）」；键盘 Enter/Space 可触发并保留 `:focus-visible` 焦点环 | 读屏/悬浮提示能说出当前档位和目标档位；焦点样式与现有 `.xiaoxi-icon-btn` 一致 |
| UI-SKIN-03 | 点击后立即切换，无需刷新页面：`#xiaoxi-panel`、问候气泡 `.xiaoxi-greeting`、悬浮胶囊 `.xiaoxi-fab` 及内部所有小析头像/标识同步变化，并写入 `localStorage['xiaoxi.ui.skin.v1']` | 切换后 `document.querySelectorAll('img.xiaoxi-mascot__img')` 与 `svg.xiaoxi-mascot__glyph` 随档位整体互换；localStorage 值正确 |
| UI-SKIN-04 | 切换不重置任何状态：对话记录、输入草稿、消息滚动位置、面板开关、拖拽位置、面板停靠/收起计时均保持；当前 `mascotState`（四态及状态点）不因切换改变 | 发一条对话并输入草稿后切皮肤：气泡仍为对应档位头像，对话与草稿保留，面板不关闭 |
| UI-SKIN-05 | 持久化：刷新/重新登录后沿用上次档位；无值、空串、非法值、`localStorage` 不可用时回退 `default`；写入失败不抛错、不阻塞切换 | 预置 `'cartoon'` 重挂载为卡通；预置 `'skins'`/空串/删除 key 为默认；`localStorage.setItem` 抛错时切换仍生效 |
| UI-SKIN-06 | 独立于明暗主题：浅色/深色/跟随系统下两种皮肤都可正常显示且对比清晰；默认档只使用现有 CSS 变量，不新增硬编码颜色 | 深浅色切换后默认档图标描边/折线/状态点随变量变化；无色值写死 |
| UI-SKIN-07 | 默认档不发起 PNG 请求且不播动画；卡通档懒预加载四态 PNG（已加载过不重复创建 `Image`） | 默认档首次打开 `/static/assistant/*.png` 请求数不因吉祥物增加；切到卡通时预加载且切图不闪 |
| UI-SKIN-08 | 与现有小析能力零回归：单滚动容器 + 底部固定输入区、2×2 快捷问题、输入框高度拖动条、面板右侧停靠、30 秒空闲收起、拖拽记忆位置、戳一戳、问候气泡、四态状态映射、安全词/免责声明均不变；1440×900 与 390×844 无横向溢出 | 既有 `XiaoXiAssistant.test.ts`、`XiaoXiMascot.test.ts`、`assistant.test.ts` 全部通过（PNG 相关用例显式指定卡通档）；浏览器实测两视口两档位无溢出、无 pageerror |

### 4.3 默认档视觉规范（去 AI 模板味、克制、高级感）

- **标识（内联 SVG，`viewBox="0 0 32 32"`，可随容器缩放）**
  - 外框：圆角方形 `<rect x="1" y="1" width="30" height="30" rx="9">`，`fill="var(--color-primary-soft)"`，`stroke="var(--color-primary-border)"`，`stroke-width="1"`。
  - 心率折线：`<path d="M7 16.5h5l2.2-5.4 3.4 11 2.2-5.6H25">`，`fill="none"`，`stroke="var(--color-primary)"`，`stroke-width="1.8"`，`stroke-linecap="round"`，`stroke-linejoin="round"`。
  - 状态点：`<circle cx="25.2" cy="7" r="2.4">`，填充色按状态：`idle` → `var(--color-primary)`；`happy` → `var(--color-success)`；`remind` → `var(--color-warning)`；`rest` → `var(--color-info)`；其他/未知状态回退 `var(--color-primary)`（兼容并行会话可能新增的状态），可加 1px `var(--color-bg-surface)` 描边提升边界清晰度。
  - 禁止：渐变、外发光、玻璃拟态、拟人五官、Emoji、文字字符、额外装饰点。
- **容器与圆角（仅默认档生效；尺寸、padding 不变）**
  - 卡通档头像底保持 50% 圆 + `var(--color-primary-soft)` 底 + 主色边框。
  - 默认档头像底（`.xiaoxi-brand__mascot`、`.xiaoxi-poke-bubble__avatar`、`.xiaoxi-chat__avatar`、`.xiaoxi-greeting__avatar`、`.xiaoxi-fab__mascot` 等）：圆角由 50% 改为 `8px`（`var(--radius-sm)` 或固定 `8px`），底色保持轻量 `var(--color-primary-soft)` 或透明、边框弱化为 `var(--color-border-light)`；不动宽高。
  - 默认档对话气泡 `.xiaoxi-chat__bubble`（含用户/助手）：四角统一 `var(--radius-md)`，取消「气泡尾巴」小圆角；快捷问题 `.xiaoxi-quick__item`、`.xiaoxi-chat__quick-item` 圆角由 pill 改为 `8px`；问候气泡 `.xiaoxi-greeting` 圆角统一。间距与内边距不变。
- **动效**：默认档无任何吉祥物动画；卡通档沿用现有 `mascot-bob` / `mascot-hop` 与 `prefers-reduced-motion` 关闭规则。
- **主题兼容**：默认档不使用 `filter: drop-shadow`（该规则仅作用于 `img.xiaoxi-mascot__img`，卡通档保留）；所有颜色取自 `frontend/src/styles/main.css` 已有变量。

### 4.4 默认取值与待确认点

| 决策点 | 默认方案 | 备选（单点可改） |
| --- | --- | --- |
| 无存储时首次显示哪一档 | `default`（与「默认」字面一致；常量 `DEFAULT_ASSISTANT_SKIN`） | 若希望升级后保持现有 Q 版观感，把 `DEFAULT_ASSISTANT_SKIN` 改为 `'cartoon'` 即可，其余逻辑不变 |
| 切换入口 | 仅面板头部一个图标按钮（覆盖悬浮胶囊→打开面板的使用动线） | 后续可在账户菜单「外观」分组追加「助手风格：默认/卡通」分段控件（复用同一 composable，不在本次范围） |
| 默认档标识 | 内联 SVG 心率脉冲 + 状态点 | 若嫌弃图标过于抽象，可改为圆角方块 + 单字「析」（不推荐，依赖字体且不够中性） |

---

## 5. 数据与组件设计约束（供实施遵循）

### 5.1 `utils/assistant.ts` 新增（放在四态素材相关代码附近）

```ts
export type AssistantSkin = 'default' | 'cartoon'
export const ASSISTANT_SKIN_STORAGE_KEY = 'xiaoxi.ui.skin.v1'
export const DEFAULT_ASSISTANT_SKIN: AssistantSkin = 'default'

/** 非法/空值/异常统一回退默认档。 */
export function normalizeAssistantSkin(value?: string | null): AssistantSkin
/** 读写均需 typeof window 判断与 try/catch；读失败/非法值返回 DEFAULT_ASSISTANT_SKIN，写入失败静默。 */
export function loadAssistantSkin(): AssistantSkin
export function saveAssistantSkin(skin: AssistantSkin): void
```

### 5.2 `composables/useAssistantSkin.ts` 新增

- 模块级单一响应式状态：`const skin = ref<AssistantSkin>(loadAssistantSkin())`，`initialized` 防重复初始化；
- 导出 `initializeAssistantSkin()`、`setAssistantSkin(next)`（归一化 + 保存 + 更新 ref）、`toggleAssistantSkin()`（`default ⇄ cartoon`）、`useAssistantSkin()` 返回 `{ skin: readonly(skin), setSkin, toggleSkin }`；
- 可选增强：组件内挂载时监听 `window.addEventListener('storage', …)`，仅当 `event.key === ASSISTANT_SKIN_STORAGE_KEY` 时同步，卸载清理（参照 `useTheme.ts` 的消费者计数，避免测试泄漏）；
- 不把皮肤写入后端、不带任何接口请求。

### 5.3 `XiaoXiMascot.vue`

- Props 增加 `skin?: AssistantSkin`，默认 `'default'`；
- 根节点 `.xiaoxi-mascot` 增加 `:class="['xiaoxi-mascot--' + resolvedState, 'xiaoxi-mascot--' + skin]"` 与 `:data-skin="skin"`，保留现有 `data-state`、`draggable="false"`、`@dragstart.prevent`；
- 卡通分支：原 `<img>`/`xiaoxi-mascot__fallback`、`failed`/`useIdleFallback` 加载失败回退、样式与动画全部保持，不得改类名与行为；
- 默认分支：渲染内联 `<svg class="xiaoxi-mascot__glyph" viewBox="0 0 32 32" role="img" :aria-label="alt || '小析'">…</svg>`，不渲染 `<img>`、不绑定 error 处理、不引入网络请求；默认分支的动画为 `none`；
- 样式：现有 `.xiaoxi-mascot__img` 深色投影仅影响卡通 `<img>`；默认档 SVG 无投影；SVG 需 `display:block; width:100%; height:100%; pointer-events:none`。

### 5.4 `XiaoXiAssistant.vue`

- 引入 `useAssistantSkin`，解构 `assistantSkin` / `toggleAssistantSkin`；
- 对所有 `<XiaoXiMascot … />` 统一补 `:skin="assistantSkin"`（当前 6 处：面板标题品牌按钮、戳一戳气泡头像、助手对话消息头像、思考中头像、主动问候气泡头像、悬浮胶囊吉祥物；以 `grep -n "<XiaoXiMascot"` 实际结果为准，包括空态头像等任何新增引用）；
- 给 `#xiaoxi-panel`、`.xiaoxi-greeting`、`.xiaoxi-fab` 绑定 `:data-xiaoxi-skin="assistantSkin"` 与 `xiaoxi-skin--default` / `xiaoxi-skin--cartoon` 类，供 scoped CSS 覆写；
- 面板头部 `.xiaoxi-panel__actions` 第一个按钮为皮肤切换按钮（`Brush` 图标来自 `@element-plus/icons-vue`，如当前依赖未导出该图标则改用已安装图标库中语义最接近的线性图标并在说明中注明），后接既有刷新、关闭按钮；按钮点击只调用 `toggleAssistantSkin`，不触发关闭/刷新或额外状态变化；
- 头像/气泡默认档覆写使用 `#xiaoxi-panel.xiaoxi-skin--default …`、`.xiaoxi-greeting.xiaoxi-skin--default …`、`.xiaoxi-fab.xiaoxi-skin--default …` 作用域，禁止污染全局；
- `preloadAssistantMascots()` 改为仅在 `assistantSkin === 'cartoon'` 时执行，并 `watch(assistantSkin, …)` 在首次切入卡通时懒加载；
- 不改任何对话/天气/概览/心情/快捷入口/拖拽/停靠/收起/缩放/滚动逻辑。

---

## 6. 验收与测试清单（实施完成后由 Codex 执行并记录）

| 检查 | 要求 |
| --- | --- |
| 定向单测 | `assistant.test.ts`（皮肤归一化/读写/异常回退）、`XiaoXiMascot.test.ts`（默认 SVG 与卡通 PNG 两形态、切 prop、无 img；原 8 项显式 `skin: 'cartoon'` 保持通过）、`XiaoXiAssistant.test.ts`（默认档首屏、切换按钮语义、点击切换与持久化、刷新/重载恢复、对话与草稿不丢、既有 34 项功能回归） |
| 类型检查 | `cd frontend && npx vue-tsc --noEmit` 退出码 0 |
| 全量单测 | `cd frontend && npx vitest run --maxWorkers=2` 全部通过（测试总数随新增用例更新；不得有跳过或删除既有用例） |
| 生产构建 | `cd frontend && npx vite build` 退出码 0（不提交产物） |
| 浏览器实测 | Playwright Core + Edge headless，真实登录 `student_a`，1440×900 与 390×844：默认档无 `img.xiaoxi-mascot__img`、`svg.xiaoxi-mascot__glyph` 出现在标题/胶囊/问候/对话；点 `.xiaoxi-skin-toggle` 后变卡通 PNG 且 `localStorage['xiaoxi.ui.skin.v1']==='cartoon'`；刷新后保持；再切回默认；浅色/深色各截一张；两档均无横向溢出、无 pageerror；截图存 `docs/evidence/xiaoxi-skin-YYYYMMDD/` |
| 文档同步 | `docs/需求实现文档.md` 顶部新增条目、`docs/progress.md` 与 `docs/test-record.md` 追加本节结果，并将本需求文档状态改为「已实现」 |

---

## 7. 可直接复制的 Codex 实施提示词

```text
请先只读检查当前工作区（Health Check / FitInsight：Spring Boot + Vue 3 + TypeScript + MySQL 的体质健康测试系统），然后按本文档实现「小析智能体助手 UI 风格切换：默认 / 卡通」，并补齐测试与文档同步。不要改后端、数据库、迁移、移动端、桌面端与任何接口。

开始前必须依次读取并对齐：
1. AGENTS.md；docs/guides/AI开发提示词.md、01_任务指导书.md、02_任务实现文件.md；docs/progress.md 末尾；docs/需求实现文档.md 顶部。
2. 需求唯一口径：docs/小析UI风格切换_卡通与默认_需求与提示词.md（UI-ASSIST-SKIN-01，重点看 §4、§5、§6）。
3. 现状代码：frontend/src/components/XiaoXiAssistant.vue、frontend/src/components/XiaoXiMascot.vue、frontend/src/utils/assistant.ts、frontend/src/composables/useTheme.ts、frontend/src/styles/main.css（只读令牌）、frontend/src/layouts/AppLayout.vue 中小析挂载处。
4. 现有测试：frontend/src/components/__tests__/XiaoXiMascot.test.ts、XiaoXiAssistant.test.ts、frontend/src/utils/__tests__/assistant.test.ts。

注意：工作区有并行会话持续改动 XiaoXiAssistant.vue（右侧停靠、拖拽小气泡、30 秒空闲收起、单滚动容器 + 底部固定输入区、问题栏/输入框拖拽缩放、四态 PNG 头像等）。请以当前磁盘上的真实代码为准，用 grep 找全所有 <XiaoXiMascot 引用点再统一接入；不要回退、覆盖或重写这些既有功能与测试。

一、数据模型与持久化（frontend/src/utils/assistant.ts）
- 新增：export type AssistantSkin = 'default' | 'cartoon'
- 新增常量：ASSISTANT_SKIN_STORAGE_KEY = 'xiaoxi.ui.skin.v1'；DEFAULT_ASSISTANT_SKIN: AssistantSkin = 'default'
- 新增函数：normalizeAssistantSkin(value?: string | null): AssistantSkin（仅接受 'default' | 'cartoon'，其余回退 DEFAULT_ASSISTANT_SKIN）；loadAssistantSkin(): AssistantSkin（typeof window 判断 + try/catch 读取 localStorage，非法/异常回退默认）；saveAssistantSkin(skin: AssistantSkin): void（try/catch 静默失败）。
- 不要改四态素材映射、ASSISTANT_MASCOT_ASSETS、状态解析函数与既有位置/问候存储键。

二、共享响应式状态（新建 frontend/src/composables/useAssistantSkin.ts）
- 参照 useTheme.ts 的模块级单例写法：module 级 ref<AssistantSkin>(loadAssistantSkin()) + initialized 标记。
- 导出 initializeAssistantSkin()、setAssistantSkin(next: AssistantSkin)（归一化后保存并更新 ref）、toggleAssistantSkin()（default ⇄ cartoon）、useAssistantSkin() 返回 { skin: readonly(skin), setSkin, toggleSkin }。
- 推荐在组件使用时监听 window 的 storage 事件同步其他标签页（仅匹配 ASSISTANT_SKIN_STORAGE_KEY，卸载清理；如实现监听请确保测试不泄漏）。不写后端、不发任何请求。

三、XiaoXiMascot.vue 双形态
- props 增加 skin?: AssistantSkin，默认 'default'；根节点 .xiaoxi-mascot 追加类 xiaoxi-mascot--default / xiaoxi-mascot--cartoon 与 :data-skin="skin"，保留 data-state、draggable="false"、@dragstart.prevent。
- 卡通档（skin==='cartoon'）：完整保留当前实现——<img class="xiaoxi-mascot__img">、失败三级回退（非 idle → idle → .xiaoxi-mascot__fallback 文字徽章「小析」）、expanded 类名、深色 1px drop-shadow、idle 3s 浮动与 happy 0.65s 单次弹跳、prefers-reduced-motion 关闭动画。
- 默认档（skin==='default'）：渲染内联 SVG，不渲染 <img>、不绑定图片错误回退、不发起请求：
  <svg class="xiaoxi-mascot__glyph" viewBox="0 0 32 32" role="img" :aria-label="alt || '小析'">
    外框圆角矩形 x=1 y=1 width=30 height=30 rx=9，fill=var(--color-primary-soft)，stroke=var(--color-primary-border)，stroke-width=1；
    心率折线 path d="M7 16.5h5l2.2-5.4 3.4 11 2.2-5.6H25"，fill=none，stroke=var(--color-primary)，stroke-width=1.8，stroke-linecap=round，stroke-linejoin=round；
    右上状态点 circle cx=25.2 cy=7 r=2.4，fill 按状态：idle=var(--color-primary)、happy=var(--color-success)、remind=var(--color-warning)、rest=var(--color-info)，未知/其它状态回退 var(--color-primary)，可加 stroke=var(--color-bg-surface) stroke-width=1。
  </svg>
  默认档不得有任何浮动/弹跳动画，不使用渐变、发光、Emoji、文字、拟人五官；SVG 宽高 100% 填满容器、display:block、pointer-events:none。
- 保留 .xiaoxi-mascot__img、.xiaoxi-mascot__fallback 等既有类名仅用于卡通档。

四、XiaoXiAssistant.vue 全量接入与切换按钮
- 引入 useAssistantSkin，取得 assistantSkin 与 toggleAssistantSkin；grep 所有 <XiaoXiMascot … /> 并为每一处补 :skin="assistantSkin"（包括但不限于：面板标题品牌按钮、戳一戳气泡头像、助手对话消息头像、思考中头像、主动问候气泡头像、悬浮胶囊吉祥物、空态头像等任何当前存在的引用）。
- 为 #xiaoxi-panel、.xiaoxi-greeting、.xiaoxi-fab 绑定 :data-xiaoxi-skin="assistantSkin" 以及 xiaoxi-skin--default / xiaoxi-skin--cartoon 类，用于 scoped CSS 覆写。
- 在面板头部 .xiaoxi-panel__actions 内、刷新按钮之前新增第一个按钮：
  class="xiaoxi-icon-btn xiaoxi-skin-toggle"，type="button"，
  :aria-label 与 :title 动态为「切换界面风格为卡通（当前默认）」/「切换界面风格为默认（当前卡通）」，
  图标用 @element-plus/icons-vue 的 Brush（如当前安装版本未导出则改用已安装图标库中语义最接近的线性图标并在结果中说明），el-icon 加 aria-hidden；
  @click="toggleAssistantSkin"；不弹窗、不关闭面板、不触发刷新，不改其它状态。
- 仅默认档生效的 scoped 样式覆写（尺寸、padding、gap、字号完全不变，只改形态）：
  * 头像容器（.xiaoxi-brand__mascot、.xiaoxi-poke-bubble__avatar、.xiaoxi-chat__avatar、.xiaoxi-greeting__avatar、.xiaoxi-fab__mascot）：圆角改 8px，底色可保持 var(--color-primary-soft)，边框弱化为 var(--color-border-light)；
  * 对话气泡 .xiaoxi-chat__bubble（含用户/助手）：四角统一 var(--radius-md)，去掉气泡尾巴的小圆角；
  * 快捷问题 .xiaoxi-quick__item、.xiaoxi-chat__quick-item：圆角由 pill 改为 8px；
  * 问候气泡 .xiaoxi-greeting：圆角统一 var(--radius-md)，去掉尾巴小圆角；
  * 默认档不加任何阴影/投影/动画；卡通档样式保持现状不变。
- preloadAssistantMascots() 仅在 assistantSkin === 'cartoon' 时调用；watch assistantSkin，首次切到 cartoon 时懒预加载。默认档不得因吉祥物请求 xiaoxi-*.png。
- 不修改任何对话发送、历史截取、天气/概览/状态、快捷回复、拖拽、停靠、自动收起、滚动定位、输入框/问题栏高度逻辑；不修改全局 styles/main.css。

五、测试（最小必要更新 + 新增）
- utils/__tests__/assistant.test.ts：normalize/load/save 皮肤用例（合法值、非法值、空值、localStorage 异常回退、默认值、存储键名 xiaoxi.ui.skin.v1）。
- components/__tests__/XiaoXiMascot.test.ts：既有 PNG 用例显式传 skin: 'cartoon' 保持行为覆盖；新增默认档用例（无 img、存在 svg.xiaoxi-mascot__glyph、data-skin='default'、根类含 xiaoxi-mascot--default、不同 state 渲染对应状态点类/标记、切换 skin prop 可互换形态）。
- components/__tests__/XiaoXiAssistant.test.ts：beforeEach 清理 xiaoxi.ui.skin.v1 并按需重置状态；原有「统一使用四态透明 PNG」用例改为先切到卡通档（或预置 localStorage）再断言；新增：默认档打开后标题/胶囊/问候/对话处为默认 SVG 标识、点击 .xiaoxi-skin-toggle 后全部切为卡通 PNG 且 localStorage 写入 'cartoon'、对话记录与输入草稿不丢、再次点击切回并写 'default'、预置 'cartoon' 重挂载直接为卡通、非法值回退默认。不删除、不跳过任何既有用例；如并行会话仍在新增测试，保持其内容不动。

六、禁止项
- 不改后端、数据库/迁移、API、模型/提示词、安全词、桌面端 desktop/、移动端 mobile/。
- 不改面板宽高、定位、拖拽/停靠/收起/缩放、单滚动容器与底部固定输入区布局。
- 不新增 npm 依赖、不新增位图素材、不改/删现有四态 PNG。
- 不使用硬编码浅色/深色色值，不新增全局 CSS 令牌，不写 !important 覆盖布局。
- 不执行 git commit / push。

七、验证与文档同步
- 运行并记录：cd frontend && npx vue-tsc --noEmit；npx vitest run src/utils/__tests__/assistant.test.ts src/components/__tests__/XiaoXiMascot.test.ts src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=1；npx vitest run --maxWorkers=2；npx vite build（不提交产物）。
- 用 Playwright Core + Edge headless（参考 tests/e2e 或 .runtime 下既有脚本）真实登录 student_a，在 1440×900 与 390×844 实测：默认档无 img.xiaoxi-mascot__img、默认 SVG 出现在标题/胶囊/问候/对话；点切换按钮变卡通 PNG 且 localStorage 为 cartoon；刷新后保持；切回默认；无横向溢出、无 pageerror；浅色与深色各留截图，存 docs/evidence/xiaoxi-skin-YYYYMMDD/ 并写 README。
- 同步文档：docs/需求实现文档.md 顶部追加本次条目；docs/progress.md 与 docs/test-record.md 末尾追加实测记录；把 docs/小析UI风格切换_卡通与默认_需求与提示词.md 文档状态改为「已实现」并补实测结果。
- 完成后汇报：改动文件清单、组件/composable 结构、测试与构建结果（含用例总数）、浏览器实测项与截图路径、文档更新位置、任何未验证边界。
```

---

## 8. 参考链接

- OpenClaw · Settings：<https://docs.openclaw.ai/web/control-ui/settings>
- ROG 玩家国度 · 豆叮 AI 助手 FAQ：<https://rog.asus.com.cn/support/faq/1053088/>
- 豆包切换人物形象方法：<https://shouyou.3dmgame.com/gl/537394.html>
- 豆包智能体设置形象/声音/字号：<https://www.meipian.cn/5bnge8d6>
- Beamer Docs · Customizing Themes（Avatar type）：<https://beamer.us.document360.io/docs/themes-1>
- Cherry Studio 文档 · 外观设置：<https://cherryai.com.cn/docs/zh-cn/pre-basic/settings/display/>
- LobeChat README（自定义主题 / 对话气泡模式与文档模式）：<https://unpkg.com/@lobehub/chat@1.47.4/README.zh-CN.md>
- ACM CHI 2025 · Customizing Emotional Support: How Do Individuals Construct and Interact With LLM-Powered Chatbots：<https://portal.acm.org/doi/10.1145/3706598.3713453>
- Handoff.design · Dynamic Theming with CSS Custom Properties：<https://handoff.design/js-for-css-devs/dynamic-theming/>
- OpenReplay · Creating a Theme Switcher with CSS Variables：<https://blog.openreplay.com/theme-switcher-css-variables/>

---

## 9. 实现与验收记录（2026-12-30 回填）

> 需求口径未改。实现范围仅 Web 端小析；未改后端、Flyway 迁移、API、桌面端、移动端或 `frontend/src/styles/main.css` 令牌。

- **状态**：`AssistantSkin = 'default' | 'cartoon'`，首次无存储时默认 `default`，存储键为 `xiaoxi.ui.skin.v1`；面板头部 Brush 按钮一键切换并持久化，刷新后保持，非法/空值或 localStorage 异常回退默认。切换不关闭面板、不触发刷新，不丢对话记录、输入草稿、滚动/拖拽/停靠等状态。
- **代码**：
  - `frontend/src/utils/assistant.ts`：`AssistantSkin`、`ASSISTANT_SKIN_STORAGE_KEY`、`DEFAULT_ASSISTANT_SKIN`、`normalizeAssistantSkin`、`loadAssistantSkin`、`saveAssistantSkin`。
  - 新增 `frontend/src/composables/useAssistantSkin.ts`：模块级单例、初始化、保存、`toggleAssistantSkin`、`storage` 事件跨标签同步。
  - `frontend/src/components/XiaoXiMascot.vue`：`skin` prop（默认 `default`）；默认档为内联 SVG（圆角框 + 心率折线 + 按四态变色的状态点），不渲染 `img`、不请求 PNG、无浮动/弹跳动效；卡通档完整保留四态 PNG、三级图片回退、深色轮廓与既有动效。
  - `frontend/src/components/XiaoXiAssistant.vue`：面板头部 `.xiaoxi-skin-toggle`（`Brush` 线性图标，位于刷新按钮之前）；6 处 `<XiaoXiMascot>` 全部传 `:skin`；`#xiaoxi-panel`、`.xiaoxi-greeting`、`.xiaoxi-fab` 增加 `xiaoxi-skin--default/cartoon` 与 `data-xiaoxi-skin`；仅默认档覆写头像容器、聊天气泡、快捷问题、问候气泡的圆角/描边；仅卡通档调用 `preloadAssistantMascots()`。
- **自动化验收（2026-12-30 01:41，Asia/Shanghai）**：
  - 定向测试：`XiaoXiAssistant.test.ts` 49 项 + `XiaoXiMascot.test.ts` 10 项 + `assistant.test.ts` 19 项 = **78/78 通过**。
  - 全量前端：**66 文件 / 523 项通过，0 失败**。
  - `vue-tsc --noEmit`：退出码 0；`vite build`：退出码 0，**2470 modules**，16.73 s（输出 `.runtime/xiaoxi-skin-build-20261230/`）。
- **浏览器验收**：`tests/e2e/xiaoxi_skin_toggle_verify.mjs`（Playwright Core + Edge headless；1440×900 与 390×844；真实登录 `student_a`）**70/70 checks 通过**，12 张截图，`pageerror=0`、横向溢出 0、非预期 4xx/5xx 接口 0。证据见 [`docs/evidence/xiaoxi-skin-20261230/README.md`](evidence/xiaoxi-skin-20261230/README.md)、`skin-verify-results.json` 与 12 张 PNG。
- **边界**：浏览器验收仅对当时 18080 尚未包含的 `GET /api/v1/ext/assistant/status` 使用路由夹具；登录、聊天、天气与概览等仍走真实 5173/18080。仅验证 Edge/Chromium headless；未验证 Firefox/Safari、真机触屏、真实读屏、200% 缩放、高对比度/灰度人工项。本回填未执行 git commit/push。