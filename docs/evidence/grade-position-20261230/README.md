# 学生总分等级定位（演示等级带）验证证据

日期：2026-12-30　账号：`student_a`（DEMO_2024，总分 86.0）　环境：前端 5173 + 后端 18080（V28）

## 截图

- `student-home-1440-light.png`：学生首页 1440 浅色，主卡显示“等级定位 / 模拟数据 / 86.0 / 100 分 / 良好（演示） / 距「优秀」还差 4.0 分”。
- `grade-band-1440-light.png`：成绩下钻等级带卡片，刻度 0/60/80/90/100，当前等级“良好（演示）”与演示等级说明。
- `student-home-390-light.png`、`grade-band-390-light.png`：390 宽度移动端对应页面，无横向溢出。

## 脚本与断言

脚本：`tests/e2e/grade_position_verify.mjs`（`node grade_position_verify.mjs`，exit 0）。

`result.json` 记录：`heroHasGrade`、`heroHasGap`、`heroHasDemoBadge`、`noUnconfigured`、`hasPolicy`、`policyMentionsDemo`、`noHorizontalOverflow` 均为 true；`consoleErrors=[]`（登录前匿名 401 已按既有约定过滤）。

## 关联测试

- 后端：`RuleLevelServiceTest` 4/4；`AnalyticsIntegrationTest` 13/13（统计口径 DEMO 仍无等级）。
- 前端：`GradeScaleBand.test.ts` 9/9；`StudentHome.test.ts` 6/6；`vue-tsc --noEmit` exit 0。
- 迁移：`V28__student_grade_positioning.sql` 已在开发库 `health_check` 应用（V27 → V28）。