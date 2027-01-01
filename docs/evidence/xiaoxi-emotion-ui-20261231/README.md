# 小析「互动与换装 → 表情」用户可见入口（2026-12-31）

> 2027-01-01 更新：设置区「招呼」按钮已改用按当前穿搭绑定的 `wave` 8 帧行动流（`wave_{sport,training,review,rest}_8f.png`），不再使用 4 帧 `neutral_wave`；`neutral_wave` 仍保留给对话/自动动作/调试内部使用。详见 `docs/progress.md` 2027-01-01 14:55 节点与 `docs/evidence/xiaoxi-action-stop-20261231/`。

## 1. 本次整合内容

`Desktop/1` 过程素材中已有 4 套穿搭精灵图（sport / training / review / rest）、8 帧睡觉雪碧图和 4 条行动流（轻柔招呼 / 开心喜乐 / 认真提醒 / 低落难过），运行期已接入。此前 4 条行动流只在开发调试台可触发；本轮把它们接入用户可见的「互动与换装」面板：

- 表情按钮：👋 招呼、😄 开心、😤 生气、😢 难过；
- 点击后调用 `useXiaoXiPet.playAction()`，播放对应 4 帧行动流，结束自动回到当前穿搭待机；
- 播放期间 4 个按钮禁用，避免动作锁期间重复触发；
- 根节点新增 `data-pet-action` 属性（`idle` / 行动流 id），供实机与自动化核对。

涉及文件：`frontend/src/components/XiaoXiAssistant.vue`、`frontend/src/components/__tests__/XiaoXiAssistant.test.ts`。未修改素材、穿搭/睡觉配置、动作状态机或后端。

## 2. 实机核对

环境：Edge headless 1280×720，Vite dev（`http://127.0.0.1:5173`）+ mock `/api`。

| 检查 | 结果 |
| --- | --- |
| 展开「互动与换装」 | 显示 4 个表情按钮：👋 招呼、😄 开心、😤 生气、😢 难过 |
| 点击「开心」 | 根节点 `data-pet-action=happy`；实际 `drawImage` 来源 `happy_4f.png`，源格 `sx=0/336, sy=0, sw=336, sh=756` |
| 播放中锁定 | 4 个表情按钮均为 disabled |
| 播放结束 | `data-pet-action=idle`，按钮全部恢复可用，`data-pet-outfit` 仍为 `sport` |
| 异常 | `pageerror=[]`、`console error=[]`、无 4xx 响应 |

截图：[01-emotion-buttons.png](01-emotion-buttons.png)（点击「开心」播完回到 idle 后的互动面板）。

## 3. 定向回归

- 前端定向 Vitest 6 文件 / 128 项通过：`XiaoXiAssistant.test.ts` 71、`xiaoxiActionFlow.test.ts` 8、`xiaoxiOutfits.test.ts` 9、`xiaoxiSleep.test.ts` 11、`xiaoxiActionFlowMachine.test.ts` 10、`useXiaoXiPet.test.ts` 19。
- `vue-tsc --noEmit` exit 0。
- 浏览器回归（同一 Vite dev + Edge headless）：
  - `tests/e2e/xiaoxi_action_flow_verify.mjs`：4 条行动流 ALL_OK，资源 200，0 console error；
  - `tests/e2e/xiaoxi_outfit_all_verify.mjs`：四套穿搭 ALL_OK，`badResponses=0`、`consoleErrors=0`；
  - `tests/e2e/xiaoxi_sleep_verify.mjs`：入睡/熟睡/唤醒全部检查通过，`ALL_OK=true`。

四套穿搭和睡觉动画的完整截图/报告仍见 `docs/evidence/xiaoxi-outfits-20261231/`、`docs/evidence/xiaoxi-sleep-20261231/`、`docs/evidence/xiaoxi-action-flow-20261231/`。

## 4. 边界

- 未改后端、数据库、权限、评分、依赖或素材文件；
- 未改穿搭与睡觉的既有渲染逻辑；
- 未执行 commit / push；
- 实机仅 Edge headless，Firefox / Safari 未测。
