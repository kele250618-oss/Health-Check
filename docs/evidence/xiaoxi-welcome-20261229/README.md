# 小析悬浮助手：首屏欢迎与快捷提问（2026-12-29）

> 时间：2026-12-29 22:40–23:00（Asia/Shanghai）
> 目标：点开小析面板时的首屏动态问候、3–4 个快捷提问胶囊，延续深松绿 `#0E5C4F` + 浅灰白 `#F6F7F7` 的克制风格。
> 范围：仅改前端（`XiaoXiAssistant.vue`、`utils/assistant.ts` 与对应测试）；未改后端、迁移、权限或现有天气接口，天气仍复用 `GET /api/v1/ext/assistant/weather`（无 Key/失败/加载中都有独立兜底文案）。

## 1. 实现

- 首条消息（问候）：`buildAssistantGreeting(weather, now, weatherStatus)` 按当前时段（早上好 / 中午好 / 下午好 / 晚上好 / 夜深了）与天气状态拼装。
  - 晴/多云：`今天 ${weather} ${temp}℃，${风感}，挺适合出去活动一下～`（如 `今天多云 13℃，微风，挺适合出去活动一下～`）。
  - 雨天/低温：`今天有雨，气温偏低，建议先在室内做些轻松训练，注意保暖。`；雨天温度不低时提醒带伞；另有雪/雷雨/霾雾、高温、低温、大风分支。
  - 降级/失败：`暂时没拉到天气信息，出门运动前记得看看窗外哦～`；加载中：`先让我看看天气，稍等一下下～`（拿到结果后替换）。
- 快捷提问胶囊（4 个）：`今天练什么？`、`今天天气适合户外跑吗？`、`我今天有点累`、`看看本周周报`。
  - `今天练什么？` → 汇总今日待执行课次（时间、模板、时长）并给出“去今日计划”入口；未授权/未开启/无课次/概览加载中有对应回复。
  - `今天天气适合户外跑吗？` → 根据实时/降级天气给出是否适合户外跑的回复。
  - `我今天有点累` → 温和劝休息并提示身体不适联系体育教师或校医。
  - `看看本周周报` → 直接跳转 `/student/growth/reviews` 并收起面板。
- 样式：欢迎区使用既有令牌（主色 `--color-primary`/`--color-primary-soft`、页面底 `--color-bg-page`、表面 `--color-bg-surface`），未新增硬编码色值或依赖；无 emoji、无 AI 话术；快捷胶囊为描边胶囊，回复为左右对话气泡，支持 `prefers-reduced-motion`。
- 无障碍：问候与回复 `aria-live="polite"`，快捷按钮组 `role="group" aria-label="快捷提问"`，问候区有 `aria-label`；键盘可聚焦胶囊按钮。

## 2. 验证（实跑）

| 项目 | 命令/方式 | 结果 |
| --- | --- | --- |
| 定向单测 | `vitest run src/utils/__tests__/assistant.test.ts src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=2` | **2 文件 / 23 项通过**（`assistant.test.ts` 11 项；组件 12 项，其中欢迎区 4 项，另含并行会话的对话问答 2 项）；22:57 复跑 |
| 类型检查 | `vue-tsc --noEmit`（DSH Node） | 退出码 **0**（22:57 最新复跑） |
| 前端全量 | `vitest run --maxWorkers=2` | **58 文件 / 416 项通过**，0 失败（22:58，69.17 s；22:45 快照为 58/414） |
| 生产构建 | `vite build --outDir .tmp-build/xiaoxi-welcome --emptyOutDir` | 退出码 **0**（22:58，12.19 s；早先 14.85 s） |
| 浏览器（真实 5173/18080，登录 student_a） | Playwright Core + 本机 Edge headless，1440×900 / 390×844 | **16 项检查通过**（22:57 最新）；天气接口 200、`weather=多云`、`temperature=13`、`degraded=false`（AMAP，cacheHit=true）；问候为“嗨，我是小析！晚上好，今天过得怎么样？今天多云 13℃，微风，挺适合出去活动一下～”；4 个胶囊、3 类回复、周报跳转、无横向溢出、面板在视口内均通过；pageerror 0，console 仅登录引导 401（2 条） |
| 降级态浏览器检查 | 仅拦截 `/ext/assistant/weather` 返回降级响应，其他接口真实；390×844 | **6 项检查通过**（22:59 最新）：问候与天气问题回复均走兜底；计算样式主色 `#0E5C4F`、页面底 `#F6F7F7`、快捷胶囊文字 `rgb(14, 92, 79)` |
| 截图 | 见文件清单 | 1440/390 欢迎、训练回复、疲惫回复；390 降级态 |

## 3. 文件与影响

- `frontend/src/components/XiaoXiAssistant.vue`：欢迎区模板、快捷提问逻辑、状态派生、样式。
- `frontend/src/utils/assistant.ts`：新增问候/快捷回复纯函数与类型（不影响既有 `buildAssistantAdvice`、`completionPercent` 等）。
- `frontend/src/utils/__tests__/assistant.test.ts`（新增）、`frontend/src/components/__tests__/XiaoXiAssistant.test.ts`（扩项）。
- 截图：`xiaoxi-welcome-{1440,390}.png`、`xiaoxi-training-{1440,390}.png`、`xiaoxi-tired-{1440,390}.png`、`xiaoxi-degraded-390.png`。
- 原始结果：`result.json`、`style-degraded.json`。

## 4. 边界

- **并发合并说明**：22:47–22:57 另一并行会话在同一个 `XiaoXiAssistant.vue` 中加入主动问候气泡、可拖拽悬浮球与位置记忆、对话问答（含 2 项新测试）以及挂载预取/30 秒缓存。其 `onMounted` 预取使旧用例“打开前不调用天气”不再成立；已将首条用例更新为“挂载时预取天气/概览、30 秒内再次打开复用”，并保留本轮 4 项欢迎区用例。欢迎区与快捷提问逻辑未被替换；上方 22:57–22:59 的定向/类型检查/浏览器结果为合并后的最新实跑。
- 当前工作区仍有并行会话未提交改动（V24–V27、移动端、桌面端、处方联动、对话问答等）；本轮只覆盖小析欢迎区与快捷提问，不代表最终冻结。
- 真实天气取决于 `.env` 中高德 Key/网络；降级态通过浏览器路由拦截验证（`style-degraded.json`），单元测试覆盖降级/失败/加载/高温/低温/大风等分支。
- 未做真实读屏/跨浏览器/深色主题人工目视；截图供人工复核。未改后端接口、未提交/推送。
