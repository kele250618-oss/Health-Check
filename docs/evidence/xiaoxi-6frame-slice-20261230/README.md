# 小析 6 帧题图切片记录（2026-12-30 14:11，lead）

> 输入：用户提供的 6 帧全身 Q 版精灵图 `C:\Users\ASUS\Desktop\2ef09836-8d36-4cf2-ac53-4f0053b96ffb.webp`（1024×1024 RGBA，透明底，2 行 × 3 列）。
> 映射：row1 col1 idle · row1 col2 walk1 · row1 col3 walk2 · row2 col1 thinking · row2 col2 happy · row2 col3 sleep。
> 脚本：[lead_xiaoxi6_extract.py](lead_xiaoxi6_extract.py)（可复现；原图已同时存档到 `frontend/src/assets/mascot/xiaoxi/5xpngx4a4072.webp`）。

## 处理

- 按 1/3 宽 × 1/2 高等分 6 格（341/342 × 512）；每格 alpha 裁边（阈值 16）。
- 全部 6 帧使用**同一缩放系数**（最高帧 430px → 452px，scale≈1.0512），统一 512×512 透明画布，水平居中，**脚底/坐姿接触底线统一在 y=482（512−30）**，避免站立/思考/睡眠切换时上下跳动。
- 输出：
  - 语义帧：`frontend/src/assets/mascot/xiaoxi/{idle,walk1,walk2,thinking,happy,sleep}.png`（本目录同名文件为副本）
  - 运行时 pet 槽位（同内容、沿用既有文件名）：`frontend/public/static/assistant/pet/xiaoxi-pet-{idle,happy,remind,rest,walk-a,walk-b}.png` 及 `desktop/public/assistant/pet/` 同步副本
    - idle→idle · walk1→walk-a · walk2→walk-b · thinking→remind · happy→happy · sleep→rest
- 对照预览：`preview-dark.png` / `preview-light.png`（3×2 排列，深松绿底与浅底）。

## 与最终运行态的关系

- 之后并行会话继续接入更新的 12 帧素材并重建 3×4 CSS 雪碧图 `frontend/public/static/assistant/pet/xiaoxi-pet-sheet.png`（960×1280，`background-size: 300% 400%`）作为当前桌宠的单一渲染源；`XiaoXiPet.vue` 以 `background-position` 逐帧切换，覆盖 idle / walk1 / walk2 / run / chat_greet / ask_doubt / analyze(思考) / point_tip / hydrate / happy / exhausted / sleep，已包含本次 6 帧题图的全部 6 个状态语义。
- 本次 6 帧切片文件保留在 `src/assets/mascot/xiaoxi/` 与 `public/.../pet/xiaoxi-pet-*.png`，作为题图直出帧与 `ASSISTANT_PET_ASSETS`/`XiaoXiMascot variant="pet"` 路径的备用素材；当前收起态桌宠由 12 帧图集渲染。
- 校验数据：6 帧源 bbox 均不触边（无跨格串图）；放置尺寸 idle 282×452 / walk1 272×452 / walk2 271×452 / thinking 292×446 / happy 300×448 / sleep 287×419，底边全部 = 482。

## 边界

- 本目录仅记录 6 帧题图的切片处理；最终桌宠行为、12 帧图集、右键菜单、缩放、抽屉联动与 E2E/文档由并行会话 14:2x～15:1x 的收尾提交（工作区未提交）及其证据（`docs/evidence/xiaoxi-pet-*/`、`progress.md`、`test-record.md`）覆盖。
- 当前环境模型不能读图；以上以 alpha/bbox 数值与 Playwright 截图/断言校验，人工目视仍建议打开 `preview-*.png` 与 `docs/evidence/xiaoxi-pet-sprite-20261230/` 复核。
