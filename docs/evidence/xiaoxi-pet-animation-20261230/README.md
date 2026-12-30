# 小析桌宠全身立绘与行走动作验证证据

日期：2026-12-30　账号：`student_a`　环境：前端 5173 + 后端 18080　视口：1440×900 浅色

## 根因

收起态桌宠原先复用半身四态贴图，散步时只是整张图做 2.5px 上下浮动，因此看起来像“只有一个头在飘”。

## 截图

- `00-student-home-with-walking-pet-1440.png`：学生首页右下角全身小析在底部停靠栏行走。
- `01-walk-1440.png`、`02-walk-1440-next.png`：相隔 520ms 的两张桌宠特写，行走帧从一脚在前切到另一脚在前，身体重心与地面影子同步变化。
- `03-pat-happy-1440.png`：双击摸摸头后切换竖大拇指开心立绘 + 星光。
- `04-dragging-1440.png`：拖动时被拎起左右摇摆。
- `05-rest-outfit-1440.png`：休息装全身配饰与徽标“休”。

## 断言（result.json）

`fullBodyPetActive`、`idleIsFullBodyAsset`、`twoWalkFramesPresent`、`walkFramesAnimated`、`bodyAndShadowAnimated`、`imageLoaded`、`walkingMoves`、`facingLeftFlipped`、`patShowsHappyPose`、`dragShowsDanglingPose`、`dragReleased`、`noHorizontalOverflow` 均为 true；`consoleErrors=[]`。

脚本：`tests/e2e/xiaoxi_pet_animation_verify.mjs`（exit 0）。