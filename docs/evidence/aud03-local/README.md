# AUD-03 本地模型验收证据（2026-12-26）

最终一轮 8.541 s，4 个场景全部通过。Edge 点击生成 → Spring Boot 脱敏快照 → 本机 OpenAI 兼容 Mock → 真实冲突检测 → MySQL 输出及审计 → 页面展示、刷新回读。仅模型为合成响应，未拦截浏览器请求。无冲突各写 1 条 LLM_CALL，有冲突各另写 1 条 CONFLICT_DETECTED，合计 4 条输出和 6 条审计。

| 场景 | 验证结果 | 输出 ID | 调用审计 ID | 冲突审计 ID | 截图 |
| --- | --- | ---: | ---: | ---: | --- |
| 分层报告 · 一致 | SUCCESS | 5 | 7 | 无 | [报告](success-report.png) |
| 综合素质评价 · 一致 | SUCCESS | 6 | 8 | 无 | [综评](success-quality.png) |
| 分层报告 · 单项声明 81，规则 80 | CONFLICT / ITEM_MISMATCH | 7 | 9 | 10 | [报告](conflict-report.png) |
| 综合素质评价 · 总分声明 87，规则 86 | CONFLICT / TOTAL_MISMATCH | 8 | 11 | 12 | [综评](conflict-quality.png) |

[审计摘要](audit.json) · [测试记录 §41](../../test-record.md)

截图来自虚构演示记录。编号仅对应本轮隔离库，重新运行会产生新编号。
