# 处方草案联动周计划：390px 布局检查（2026-12-29）

脚本：[`tests/e2e/prescription_plan_prefill_390.mjs`](../../../tests/e2e/prescription_plan_prefill_390.mjs)

## 方式

- 浏览器：本机 Edge（Playwright Core，headless），390×844。
- 前端：`http://127.0.0.1:5173`；使用 `student_a` 真实登录，保留现有会话、路由守卫与布局。
- 数据：`/api/v1/growth/**` 与学生处方接口使用 `page.route` 夹具（APPROVED/LOW 处方、无计划或 ACTIVE 计划、PENDING_REVIEW 处方），不写入开发库；不是真实审批链路的端到端验收。
- 每个场景等待页面加载后检查是否自动出现预览结果、表单预填值、顶部提示文字，并计算
  `document.documentElement.scrollWidth - innerWidth` 与 `document.body.scrollWidth - clientWidth`。

## 结果（2026-12-29 22:30 最终复跑）

| 场景 | 结果 |
| --- | --- |
| 已审核处方预填 | 顶部提示含约定全文；预填 `45` 分钟 / `3` 次；未自动出现预览结果；页面与 body 横向溢出均为 0 |
| 本周已有 ACTIVE 计划 | 显示“本周已有生效中的训练计划（ACTIVE）…建议切换至下周生成预览…409 冲突”提示条；不自动展示预览表单；横向溢出 0 |
| 未通过复核处方拦截 | 显示“该处方当前为「待教师复核」，尚未通过教师复核，不能用于预填本周计划。”；不显示预填提示条；横向溢出 0 |

- 页面脚本异常：0。
- 结果文件：[results.json](results.json)；截图：[plan-prefill-390.png](plan-prefill-390.png)、[plan-active-plan-390.png](plan-active-plan-390.png)、[plan-invalid-prescription-390.png](plan-invalid-prescription-390.png)。
