# 小析桌宠散步稳定性、渐进睡眠 ZZZ / 呼吸与苏醒过渡验证证据

日期：2026-12-30　账号：`student_a`　环境：前端 5173 + 后端 18080

## 改动摘要

- **确定性巡逻（`useMascotPet.ts` / `useXiaoXiPet.ts`）**：rAF 仍使用 `dt = Math.min(rawDt, 0.05)` 与 px/s 速度积分；到达左右边界先钳制坐标，进入 240ms `turn_pause` 驻留并回 `idle` 帧缓冲，满 800ms 方向切换冷却后才翻转 `direction`，避免边界来回甩头。
- **步态节奏**：`WALK_STEP_INTERVAL_MS = 200ms`（160–220ms 目标区间），12 帧 Snow 图集两帧 `walk1/walk2` 同步切换 `background-position`，雪碧图 `transition-duration: 0s`，无背景位移过渡拖影。
- **层级与基线（`XiaoXiPet.vue`）**：`.xiaoxi-pet__scale`（外层 scale）→ `.xiaoxi-pet__facing`（内层 `scaleX(-1)`）→ `.xiaoxi-pet__breath`（呼吸/苏醒）→ `.xiaoxi-pet__stage`（精灵）；`facing/breath/stage` 的 `transform-origin: 50% 100%`（实测 84px 高角色为 `42px 84px`），阴影在翻转层之外，实测朝向切换时阴影相对偏移 0px。
- **渐进睡眠 / ZZZ**：睡眠帧时 `.xiaoxi-pet__breath.is-breathing` 以 3.8s 周期做 `scaleY 0.975 ↔ 1.02`，`z` / `Zz` / `Zzz` 三个 glyph 错峰 0s / 1.25s / 2.5s、4.2s 上升正弦漂移并淡入淡出（最大 3 个活动粒子，`pointer-events: none`）；`prefers-reduced-motion` 下关闭。
- **苏醒过渡**：离开 `sleep`（点击/摸摸头/拖动/抽屉/关闭休息模式/AI 事件）进入 520ms 哈欠伸懒腰过渡（`yawn_stretch` → hydrate + `is-waking` 关键帧 +“哈啊～”），期间暂停巡逻，结束后恢复 idle / walk。
- **守卫与持久化**：`drawerOpen`、`dragging`、`menuOpen`、`alarmDialogOpen`、`edgeTab`、`waking`、`activityMode` 及悬停暂停巡逻；悬停/聚焦离开增加 150ms 防抖再恢复；`scale`、`patrolPreference`、`outfit`、`hidden` 沿用 localStorage 持久化；卸载清理 rAF、定时器与监听。

## 真实浏览器验收（result.json）

脚本：`tests/e2e/xiaoxi_pet_sleep_walk_verify.mjs`（Edge headless，exit 0）

| 视口 | 散步帧 | 反向次数 | 步帧均值 | 背景过渡 | facing origin | 阴影偏移 | 抽屉挤压 main/content |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1280×720 | walk1 / walk2 严格交替 | 0 | 185.2ms | 0s | 42px 84px（底边 84） | 0px | 0 / 0 |
| 1920×1080 | walk1 / walk2 严格交替 | 0 | 192.2ms | 0s | 42px 84px（底边 84） | 0px | 0 / 0 |

- 两个视口均 `reversals=0`、`maxStepBack=0`、`badAlternation=0`，小析边界始终在视口内。
- 睡眠（1920×1080）：`frame=sleep`、`data-sleeping=true`、`is-breathing`、呼吸动画 `xiaoxi-pet-breathe` 3.8s；`[data-testid="xiaoxi-sleep-zzz"]` 存在，字形 `z,Zz,Zzz`，动画 `xiaoxi-sleep-z` 4.2s，延迟 `0s / 1.25s / 2.5s`。
- 苏醒：通过右键菜单关闭“休息模式”后立即出现 `.xiaoxi-pet__breath.is-waking`、`data-waking=true`、哈欠元素可见、ZZZ 移除；约 700ms 后 `data-waking=false`，`is-breathing` 与哈欠/ZZZ 均已清理，恢复 walk。
- 页面脚本错误 `errors=[]`。

## 单测 / 构建

- `useMascotPet.test.ts` 12 项（新增边界 240ms 驻留 + 800ms 转向冷却用例）、`useXiaoXiPet.test.ts` 7 项（200ms 步态、休息唤醒哈欠过渡、悬停 150ms 防抖）、`XiaoXiPet.test.ts` 6 项（ZZZ/呼吸/唤醒/减少动态）；`XiaoXiAssistant.test.ts` 63 项、`XiaoXiMascot.test.ts` 14 项通过。
- `vue-tsc --noEmit`、`vite build` 结果以本轮命令输出为准。

## 截图

- `walk-1280x720.png`、`walk-1920x1080.png`
- `sleep-zzz-1920x1080.png`
- `wake-yawn-1920x1080.png`