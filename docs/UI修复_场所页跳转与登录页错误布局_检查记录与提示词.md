# UI 问题检查：附近运动场所跳转/塌陷与登录页密码错误布局压缩

> 检查日期：2026-12-29（Asia/Shanghai）  
> 文档性质：只读检查记录 + 修复规范 + 可直接交给 Codex 的实现提示词  
> 当前状态：**已修复（2026-12-29）**。前端 npm run typecheck、npm exec -- vitest run src/views/__tests__/LoginView.test.ts src/views/__tests__/StudentExtVenues.test.ts（13 + 16 项，复跑 29/29，5.37 秒）、npm run build（Vite 10.71 秒）退出码均为 0。首轮类型检查发现新增断言误用 get().exists()，改用 find 后通过。
>
> 无头 Edge 使用前端构建及模拟接口。登录错误前后桌面文档保持 1440×900、1280×720，卡片宽 440px，390×844 下文档高度 1220→1277px，无横向溢出。场所请求延迟 650ms，展开高级设置后，1440 和 390 宽度搜索、切换类型、翻页期间保留 5 张卡片。首轮自动点击下拉项出现滚动，待菜单稳定后用可见坐标点击复测，搜索和选类型 scrollY 均保持 0，翻页分别保持 795 和 1995。未验证真机、真实高德或人工目视。
> 检查方式：代码只读核对 + 实际运行页面（`http://127.0.0.1:5173`）浏览器复现与尺寸测量；用户提供的“附近运动场所”实景测试截图用于确认高德实时数据/实景图展示正常。  
> 代码基线：`StudentExtVenues.vue`、`LoginView.vue` 当前工作区版本（2026-12-29 检查时尚未包含下述修复）。

---

## 1. 问题一：附近运动场所搜索结果跳转、页面压缩/塌陷

### 1.1 现象与复现步骤

1. 学生账号登录后进入 `/student/ext/venues`（附近运动场所页面），等待默认结果加载完成。
2. 展开“高级设置：手动指定中心点”，或修改“场所类型 / 搜索范围”。
3. 点击“搜索附近场所”（或由类型/范围 `@change` 自动触发搜索），页面会自动向下跳转，顶部搜索与场所设置面板被滚出视口；刷新期间结果列表先消失，页面高度骤缩，看起来像页面被压缩或塌陷。
4. 翻页时也会自动跳到结果区顶部。

### 1.2 代码定位

文件：`frontend/src/views/student/StudentExtVenues.vue`

- `load()` 在请求发出前执行 `result.value = null`（约 L152），已有结果卡全部从 DOM 卸载，只剩加载态 `StatePanel`，导致文档高度瞬间缩小。
- 请求结束后在 `finally -> nextTick` 中调用 `resultsTopRef.value?.scrollIntoView?.({ block: 'start' })`（L180），强制滚动到结果区。
- `requestPage()` 翻页成功后同样执行 `scrollIntoView`（L212）。
- 模板中：
  - “场所类型” `@change="handleSearch()"`（L336）；
  - “搜索范围” `@change="handleSearch()"`（L342）；
  - 搜索按钮、关键词回车、使用我的位置、恢复默认中心、错误重试也都会调用 `handleSearch()`。
- 结果区绑定 `ref="resultsTopRef"`（L414），CSS 中 `.results-area` 设置了 `scroll-margin-top`（L706–L711）以配合该自动滚动。

### 1.3 实际测量

在 1440×900 视口（已展开高级设置）：

| 时点 | scrollY | 筛选面板 top | 结果区 top | 备注 |
| --- | --- | --- | --- | --- |
| 初始加载后 | 0 | 约 157px | 约 368px | 筛选面板与结果均在视口内 |
| 点击“搜索附近场所”后 | 约 433px | 约 -276px | 约 72px | 筛选/场所设置面板整体滚出视口，结果区顶到吸顶栏下方 |

- 搜索请求期间 `result = null`，旧结果被清空；新结果返回后再通过 `scrollIntoView` 跳转，形成“先塌缩、再跳转”的体感。
- 若新搜索只有少量结果或 0 条结果，页面高度会明显小于原列表，滚动位置还会被浏览器钳制，进一步加重“压缩/塌陷”观感。

### 1.4 根因结论

1. **刷新时清空已有结果**：正常重新搜索不应卸载旧结果，造成不必要的高度骤变与空白闪烁。
2. **自动滚动**：`load()` 与 `requestPage()` 均主动调用 `scrollIntoView`，用户调整场所设置后页面被强制跳走；类型/范围的 `@change` 会立即触发搜索，使跳转更突然。
3. **实景图片非根因**：`VenueImage.vue` 与 `.venue-card__media` 已固定媒体尺寸（桌面 280×168、≤640px 为 16:9 比例），加载层为绝对定位，不会因实景图加载导致页面高度塌陷；截图中实时数据与实景图展示正常。

### 1.5 修复要求（最小改动）

1. **刷新期间保留已有结果**
   - 仅“首次加载且 `result` 为空”显示整页加载态；已有 `result` 时，新搜索/筛选/定位/恢复默认中心/重试期间继续渲染旧结果、结果元信息与分页，不清空 `result.value`。
   - 可在结果区顶部显示轻量 `aria-live` 提示“正在更新结果…”；搜索按钮保持 loading 状态；新响应成功后再一次性替换结果并回到第 1 页。
   - 请求失败仍进入现有错误态（允许替换为错误 `StatePanel`）；`CONSENT_REQUIRED` 仍进入授权引导态（不得展示旧结果）；0 条结果仍展示空态。
2. **移除所有自动滚动**
   - 删除 `resultsTopRef`、`scrollToResults`、`reloadQueuedScroll` 及 `load()`/`requestPage()` 中全部 `scrollIntoView`；不要改用 `window.scrollTo` 变相滚动。
   - 删除不再使用的 `nextTick` 导入与 `.results-area` 的 `scroll-margin-top`。
3. **保持既有业务交互与分页口径不变**
   - 每页 5 条、`page` + `limit=5` 服务端分页、5 条分页器、切换筛选/关键词/类型/范围/定位/恢复默认中心/重新搜索回第 1 页、翻页失败保留当前页并可重试、请求序号防旧响应覆盖、授权拦截跳转、关键词与类型/范围 `@change` 立即触发搜索等行为全部保留。
   - 高级设置展开状态、当前中心来源标签、最近一次搜索的中心/范围元信息等保持原逻辑。
4. **验收**
   - 修改场所类型/搜索范围/关键词后点击搜索：页面滚动位置不变，筛选面板保持在原位置；结果刷新期间旧卡片仍在，不出现空白塌陷；新结果返回后原地替换。
   - 翻页后不自动滚动；5 条分页与失败重试逻辑不变。
   - 1440×900 与 390×844 下页面无横向溢出；高级设置展开/收起不引发滚动跳转。

---

## 2. 问题二：登录页密码错误导致页面压缩/塌陷

### 2.1 现象与复现步骤

1. 打开 `/login`（桌面宽度 >1080px）。
2. 填入正确账号与错误密码，点击“登录系统”。
3. 表单顶部出现“账号或密码错误”提示后，登录卡片变高，整页出现纵向滚动条；页面横向可用宽度被滚动条占掉约 15px，左右两栏同时被挤窄、内容重新排版；底部演示账号区域被推到首屏下方，呈现“页面压缩/塌陷”效果。
4. 若从“切换账号”入口进入（已有“已退出当前账号”提示）再触发密码错误，叠加挤高更明显。

### 2.2 代码定位

文件：`frontend/src/views/LoginView.vue`

- `.login`：`min-height: 100vh; display: grid; grid-template-columns: minmax(0, 1fr) minmax(460px, 1fr);`（约 L278–L283），没有固定视口高度，Grid 行高会随内容增长。
- `.login__panel`：`display: flex; align-items: center; justify-content: center; padding: var(--space-6) 40px; overflow-y: auto;`（约 L320–L326）。由于父级 Grid 行高随内容撑开，`overflow-y: auto` 没有形成有效的内部滚动容器，滚动实际发生在 `body` 上。
- `.login-card`：`width: 100%; max-width: 440px;`（约 L328–L336），无 `flex: none` 与独立滚动约束。
- `.login-alert`（`v-if="errorMessage"`，模板 L174–L179；样式 L372–L380）插入在表单前，密码错误时新增约 40.8px 提示框 + 16px 上间距，共约 57px。
- 移动端媒体查询 `@media (max-width: 1080px)`（L578–L591）仅将 `.login` 改为单列并隐藏左侧品牌区，没有重置 `overflow` / 高度策略。

### 2.3 实际测量

| 视口 | 状态 | body scrollHeight | 可用宽度（scrollWidth） | 登录卡片高度 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 1440×900 | 初始 | 900px | 1440px | 约 830px | 无滚动条，两栏完整 |
| 1440×900 | 密码错误后 | 951px | 1425px | 约 887px | 出现纵向滚动条，宽度减少约 15px，两栏挤窄 |
| 1280×720 | 切换账号提示状态 | 952px | 1265px | 约 888px | 卡片已超过 720px 视口高度 |
| 1280×720 | 再密码错误 | 1009px | 1265px | 约 945px | 页面被撑至约 1009px，底部演示账号完全在首屏外 |

- 关键测量：`login__panel.clientHeight === login__panel.scrollHeight`（如 1280×720 时两者均约 1008.9px），证实面板没有内部滚动，而是整个 Grid 行被撑高。

### 2.4 根因结论

1. 桌面端登录页没有将整体高度锁定在视口内，Grid 行高随登录卡片内容无限增长。
2. 错误提示显示后在 `body` 上产生新的纵向滚动条，导致视口可用宽度收缩约 15px，两栏整体被压缩重排；卡片高度也从约 830px 增至约 887px。
3. `.login__panel` 虽设置 `overflow-y: auto`，但容器本身被内容撑开，无法承担内部滚动；同时 `align-items: center` 在卡片超过容器高度时存在顶部裁切风险，需要一并避免。

### 2.5 修复要求（最小改动）

1. **桌面端（>1080px）锁定视口，右侧面板内部滚动**
   - `.login`：`height: 100vh; height: 100dvh; min-height: 0; overflow: hidden; grid-template-rows: minmax(0, 1fr);` 保留现有两栏纯色布局，不改变宽度断点。
   - `.login__story`：增加 `min-height: 0; overflow-y: auto; scrollbar-gutter: stable;`，极矮视口下仅左侧自身滚动，不撑高页面。
   - `.login__panel`：`display: flex; flex-direction: column; align-items: center; justify-content: flex-start; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable;` 保留原有内边距（可保留 `padding: var(--space-6) 40px`）。
   - `.login-card`：增加 `flex: none; margin-block: auto;`；利用 auto margin 在空间足够时垂直居中，内容超高时从顶部开始并在面板内部滚动，避免 `align-items: center` 造成顶部裁切。
   - 提示框 `.login-alert` 保持 `role="alert"` 与现有字段错误列表展示；错误出现/消失不得改变桌面页面整体高度/宽度，不得让 `body` 出现纵向滚动条或两栏横向抖动。
2. **移动端 / 窄屏（≤1080px）恢复普通文档流**
   - 在现有 `@media (max-width: 1080px)` 内：`.login { height: auto; min-height: 100dvh; overflow: visible; grid-template-columns: 1fr; grid-template-rows: auto; }`；`.login__panel { display: block; overflow: visible; scrollbar-gutter: auto; }`；`.login-card { margin: 0 auto; }`。
   - 保持页面可自然纵向滚动，不横向溢出，错误提示完整可见，登录卡片不被裁切。
3. **保持现有功能与安全口径**
   - 演示账号卡片填值、登录成功跳转、redirect 回退、首次登录强制改密提示与跳转、Caps Lock 提示、忘记密码/账号开通链接、错误字段列表、已退出当前账号提示均保持不变。
   - 仅调整 `LoginView.vue` 样式与必要测试，不改后端认证接口、不改登录校验逻辑、不新增依赖、不做整体视觉改版。
4. **验收**
   - 1440×900、1280×720 下提交错误密码：错误提示完整可见，`document.documentElement.scrollHeight === window.innerHeight`、`scrollWidth === window.innerWidth`；如卡片超高，只在 `.login__panel` 内部滚动，`.login-card` 顶部不被裁切。
   - 390×844 下：页面自然纵向滚动，无横向溢出，错误提示与演示账号均可到达。
   - 登录成功、校验错误、切换账号提示、首次改密跳转等原测试继续通过。

---

## 3. 修改范围与测试要求

- **允许修改**：
  - `frontend/src/views/student/StudentExtVenues.vue`
  - `frontend/src/views/__tests__/StudentExtVenues.test.ts`
  - `frontend/src/views/LoginView.vue`
  - `frontend/src/views/__tests__/LoginView.test.ts`
- **禁止修改**：后端 Controller/Service/Mapper、数据库迁移、路由、权限配置、其他页面、无关样式；不安装新依赖；不覆盖工作区并行未提交改动；不执行 `git reset/checkout/stash/clean/commit/push`（除非用户明确要求）。
- **自动化测试**
  - 场地页新增测试：已有结果时发起新搜索，mock `searchVenues` 返回挂起 Promise，断言加载期间旧 `.venue-card` 仍保留、不切换为整页 loading 空态；resolve 后替换为新结果；spy `HTMLElement.prototype.scrollIntoView` 与 `window.scrollTo`，断言搜索与翻页后均未被调用（测试结束恢复 spy）。
  - 登录页新增测试：mock `auth.login` 返回拒绝错误（按现有 `ApiError` 构造方式），断言 `.login-alert` 显示错误文案、输入值保留、不调用 `router.replace`；保留现有校验/演示账号登录/redirect/首次改密等测试。
  - 运行：前端目录下 `npm run typecheck`、`npx vitest run src/views/__tests__/StudentExtVenues.test.ts src/views/__tests__/LoginView.test.ts`、`npm run build`。
- **人工验收**：浏览器实际访问 1440×900、1280×720、390×844 视口，按第 1.5 / 2.5 节步骤检查；若项目已有 E2E 或 Playwright 脚本，可按现有方式补一条或手动留证据，不新增测试依赖。
- **文档同步（实现后）**：在 `docs/需求实现文档.md`、`docs/progress.md`、`docs/test-record.md` 如实记录实际改动、测试结果与未执行项；未完成前不要把本文件标记为已修复。

---

## 4. 实现提示词（可直接复制给 Codex）

```text
请修复体测系统的两个前端 UI 问题，只改前端相关文件与测试，不改后端接口、数据库、权限、依赖，也不改无关页面；保留工作区并行未提交改动，不执行 git reset/checkout/stash/clean/commit/push（除非用户明确要求）。先阅读 AGENTS.md、docs/guides 下的开发提示词/任务指导书/实现文件，以及 docs/UI修复_场所页跳转与登录页错误布局_检查记录与提示词.md，并只读检查相关代码与现有测试。

一、修复「附近运动场所」搜索时页面跳转、结果区先清空导致页面塌陷
文件：frontend/src/views/student/StudentExtVenues.vue、frontend/src/views/__tests__/StudentExtVenues.test.ts

现状与根因：
- StudentExtVenues.vue 的 load() 在请求前执行 result.value = null，导致已有结果卡全部卸载、页面高度骤缩；请求结束后又在 nextTick 中调用 resultsTopRef.value?.scrollIntoView?.({ block: 'start' }) 强制滚动。
- 实测 1440×900 点击搜索后 scrollY 从 0 跳到约 433px，筛选面板完全滚出视口；结果较少/为空时整页高度明显塌缩。
- 场所类型/搜索范围 @change 直接调用 handleSearch()；requestPage() 翻页后也有 scrollIntoView。

请按以下方式实现：
1. 保留已有结果直到新请求返回：只有“首次加载且当前没有 result”时才显示整页 StatePanel loading；已有 result 时刷新搜索期间继续渲染现有 venue-card、分页和元信息，不清空 result.value。可在结果区附近显示轻量 aria-live 提示“正在更新结果…”，并给搜索按钮保留 loading 状态；新请求成功后一次性替换 result 和页码，重置 pendingPage/pageError。请求失败仍按现有错误态处理（可替换为错误 StatePanel），consentRequired 仍按现有授权拦截态处理，但不要在正常刷新 loading 阶段清空旧结果。
2. 彻底移除自动滚动：删除 resultsTopRef、scrollToResults/reloadQueuedScroll 及 load()/requestPage() 中所有 scrollIntoView 调用；不要用 window.scrollTo 替代，也不要在搜索、筛选、定位、恢复默认中心、翻页、重试后自动改变页面滚动位置。可删除不再使用的 ref、nextTick 导入和 .results-area 的 scroll-margin-top。
3. 保持现有业务行为与分页口径：固定每页 5 条、服务端 page+limit=5、关键词/类型/范围/定位/恢复默认中心/重新搜索回到第 1 页、翻页失败保留当前页可重试、授权拦截跳转、请求序号防止旧响应覆盖新响应均不变；场所类型和搜索范围仍保留现有 @change 触发搜索的交互，但刷新过程不再跳页或塌陷。
4. 测试：更新/新增 StudentExtVenues.test.ts：
   - 新增用例：已有 5 条结果时发起新搜索（用 pending Promise 挂起），断言加载期间旧 .venue-card 仍保留、不会切回整页 loading 空态；resolve 后替换为新结果；同时 spy HTMLElement.prototype.scrollIntoView 和 window.scrollTo，断言搜索与翻页后均未被调用（测试结束恢复 spy）。
   - 保持并确保现有 5 条分页、失败重试、类型/范围变更回第 1 页、授权跳转、实景图/占位图等测试全部通过；测试夹具缺字段时做安全默认。
   - 运行 npm run typecheck、npx vitest run src/views/__tests__/StudentExtVenues.test.ts、npm run build。手动在 1440×900 与 390×844 验证：展开高级设置后搜索/切换类型/翻页，页面不自动滚动，筛选区留在原位置，结果刷新期间不空白塌陷。

二、修复「登录页密码错误导致页面压缩/塌陷」
文件：frontend/src/views/LoginView.vue、frontend/src/views/__tests__/LoginView.test.ts

现状与根因：
- .login 仅有 min-height: 100vh，Grid 行高随内容增长；.login__panel 的 overflow-y: auto 未形成内部滚动，密码错误时 .login-alert 插入使 login-card 增高约 57px，body 出现纵向滚动条，视口宽度被占去约 15px，两栏布局整体被挤窄。
- 实测 1440×900：错误后 scrollHeight 900→951、scrollWidth 1440→1425；1280×720 时卡片高度约 945px，页面被撑到约 1009px。

请按以下方式实现：
1. 桌面端（>1080px）锁定登录页为视口高度：
   - .login 使用 height: 100vh; height: 100dvh; min-height: 0; overflow: hidden; grid-template-rows: minmax(0, 1fr); 保留现有两栏纯色布局。
   - .login__story 增加 min-height: 0; overflow-y: auto; scrollbar-gutter: stable;（极矮视口内部滚动，不把页面撑高）。
   - .login__panel 改为 flex 纵向布局：display:flex; flex-direction:column; align-items:center; justify-content:flex-start; min-height:0; overflow-y:auto; overscroll-behavior:contain; scrollbar-gutter:stable; 保留适当 padding。
   - .login-card 设置 flex: none; margin-block: auto; 用 auto margin 在空间足够时垂直居中，内容超高时从顶部开始并由面板内部滚动，不能因 align-items:center 裁掉顶部。
2. 移动端/窄屏（≤1080px，沿用现有媒体查询）：恢复普通文档流，.login 使用 height:auto; min-height:100dvh; overflow:visible; grid-template-columns:1fr; grid-template-rows:auto; .login__panel 使用 display:block; overflow:visible; scrollbar-gutter:auto; .login-card 使用 margin:0 auto;，允许页面自然纵向滚动且不横向溢出。
3. 空状态、错误提示、切换账号提示均保持原位置和语义：.login-alert 保留 role="alert"，不隐藏字段错误列表；错误提示出现/消失时桌面页面整体宽高不变化，不出现 body 滚动条和两栏挤窄；登录、演示账号卡片、Caps Lock 提示、忘记密码/账号开通链接、首次登录强制改密跳转等现有功能全部保持。不新增依赖、不引入插画/渐变/大幅改版。
4. 测试：在 LoginView.test.ts 补一条 mock auth.login 拒绝（ApiError，例如账号或密码错误）的用例：断言 .login-alert 显示错误文本、输入框仍在、不调用 router.replace；保留现有校验、演示账号登录、redirect 回退、首次改密等测试。运行 npm run typecheck、npx vitest run src/views/__tests__/LoginView.test.ts、npm run build。手动在 1440×900、1280×720、390×844 验证：提交错误密码后错误提示完整可见、无横向溢出；桌面 body 不出现纵向滚动（超出部分只在右侧面板内部滚动），登录卡片不被裁切，移动端正常页面滚动。

三、验证与交付
- 仅改上述前端文件与对应测试；不改后端接口/迁移/数据库/路由/权限/无关页面，不安装新依赖。
- 完成后给出变更文件清单、测试命令与真实结果；若遇到并行改动冲突或环境问题先报告，不覆盖他人修改。
- 实际验证并修复后，按项目文档同步要求更新 docs/需求实现文档.md、docs/progress.md、docs/test-record.md，并把本文档状态改为已修复（写明验证日期与结果）；未验证前不要标记已修复。
```
