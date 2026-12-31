# 小析自动散步期间的自主动作（2027-01-01）

## 结论

- 小析的自动散步与自动做动作**不依赖后端或外部模型 API**：由前端本地状态机 + 行动流库完成，离线/弱网也能运行；现有 `/api/pet/*` 仅保存状态与互动记录，`/api/v1/ext/assistant/chat` 仅在用户主动对话时返回回复情绪，不负责驱动日常自主行为。
- 此前自动散步采用 `fullPatrol`（触边持续往返、不中途驻留），而行为大脑仅允许 `base.state === 'idle'` 时抽动作，因此散步期间只走不做动作。
- 本次新增「自动散步自主动作」：在 `framePreset === 'auto'` 且处于自动巡逻时，每 8–20 秒自动从单次行动流 `['neutral_wave', 'happy', 'angry_pout', 'sad', 'wave']` 中按权重抽取一条（最近 2 条不重复），原地播放一次后自然恢复散步。
- 用户交互（悬停、按住/拖拽、菜单、抽屉/问候气泡、闹钟、提醒、休息/运动休闲模式、标签页后台、减少动态效果、显式帧预设）都会暂停或取消自动调度；动作播放期间通过 `autoActionHold` 暂停散步位移，避免滑步播动作；另有按行动流时长 + 260ms 的兜底定时器，防止 Canvas 不可见时动作锁死。
- 复用现有行动流接口 `playAction()` / `tickActionFlow()`，未新增或修改任何后端 API、数据库、权限、评分与 AI 抽屉布局，未新增依赖。

## 改动

| 文件 | 说明 |
| --- | --- |
| `frontend/src/pet/xiaoxiAutoActions.ts` | 新增纯 TS 调度规则：自动动作候选、权重（3/3/1/1/3）、最近 2 条去重、8–20s 安静期、候选合法性校验 |
| `frontend/src/composables/useXiaoXiPet.ts` | 新增 `autoActionHold` 暂停散步；在自动模式 + 自动巡逻时按安静期自动 `playAction`；DEV 钩子 `__XIAOXI_PET_AUTO__`；卸载清理定时器 |
| `frontend/src/pet/__tests__/xiaoxiAutoActions.test.ts` | 新增 3 项纯规则单测 |
| `frontend/src/composables/__tests__/useXiaoXiPet.test.ts` | 新增 1 项自动散步自主动作回归测试；旧「不中途驻留」测试固定随机数避免与测试时长重叠 |
| `tests/e2e/xiaoxi_pet_auto_behavior_verify.mjs` | 新增 Edge headless 实机验收：无任何点击/悬停，验证自动散步 → 自动动作 → 暂停原地播帧 → 自动恢复散步 |
| `docs/evidence/xiaoxi-auto-behavior-20270101/report.json`、`auto-action-playing.png` | 本轮实机验收报告与动作播放中截图 |

## 验收结果

- Vitest：`xiaoxiAutoActions.test.ts` 3 项 + `useXiaoXiPet.test.ts` 23 项 + `actions.test.ts` 4 项，共 30 项通过；`XiaoXiAssistant.test.ts` 83 项通过；全量 102 文件 887 项中 101 文件 886 项通过，唯一超时的 `router.test.ts` 单独复跑 9 项全部通过（高并发测试环境资源占用导致，不是本次改动相关）。
- 类型检查：`npx vue-tsc --noEmit` 通过。
- 构建：`npm run build` 通过（35.34s）。
- E2E：`node tests/e2e/xiaoxi_pet_auto_behavior_verify.mjs` 退出码 0、`allOk=true`：
  - 自动巡逻起步并持续行走（`walkRange` 273–1324）；
  - 无人工交互时自动抽到动作 `happy`，播放 746ms、采样到 3 个不同 Canvas 动作帧；
  - 动作期间 `patrolState=idle`、横坐标稳定（≤2px 抖动），播完自动回 `idle` 并恢复行走；
  - 0 个 `pageerror`。

## 说明

- 仅验证 Edge headless + Vite dev；未测 Firefox/Safari/真机。
- 显式「帧预设」固定演示项仍按既有设计保持循环/不参与自动散步，需在右键菜单切回「跟随状态」才恢复自主行为。
- 未提交/推送。
