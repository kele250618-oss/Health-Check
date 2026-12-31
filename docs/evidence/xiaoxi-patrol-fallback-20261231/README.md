# 小析回退穿搭转身镜像 / 步态起伏 / 调试输出验收（2026-12-31）

- **命令**：`node tests/e2e/xiaoxi_patrol_fallback_verify.mjs`（需前端 `5173` 已启动；Edge headless）。
- **环境**：1280×720，虚构学生夹具，穿搭 `casual`（无独立巡逻帧），调试面板开启（`localStorage['xiaoxi.pet.debug.v1']='1'`）。
- **结果**（原始数据见 `edge.json`）：
  - 左边界 `BUMP_TURN_LEFT`：`bump_l_brake→walk_2`（不镜像）→ `bump_l_pivot→walk_1`（不镜像）→ `turn_front→idle` → `turn_r→walk_1`（镜像）。
  - 右边界 `BUMP_TURN_RIGHT`：`bump_r_brake→walk_2`（镜像）→ `bump_r_pivot→walk_1`（镜像）→ `turn_front→idle` → `turn_l→walk_1`（不镜像）。
  - 直行只出现 `walk_1/walk_2`，镜像与移动方向一致；持续位移期间无 `idle` 帧；`faults=[]`。
  - 步态起伏 `bobMin=-0.9px`；`motionScale` 0.997–1.006（阴影/步态随相位变化）；转身期间 `x` 固定、`vx=0`。
  - 调试日志 82 条，字段 `state / patrolStateId / direction / frameIndex / x / frameKey` 齐全；`console/pageerror` 0。
- **结论**：无独立转身帧穿搭也能看到“旧朝向 → 正面 → 新朝向”的镜像转身，直行有轻微步态起伏；原生运动装路径（`xiaoxi_patrol_loop.mjs`，1280×720 / 1440×900 / 390×844）回归通过。
