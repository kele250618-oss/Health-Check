# FR-06 统计分析与可视化证据说明

> 汇总时间：2026-12-26；范围：阶段 0/1（W1～W3）+ 阶段 2（W4-A/B/C）。所有数据为合成夹具或公开演示账号的虚构数据。

| 文件 | 来源/说明 | 是否真实后端 |
| --- | --- | --- |
| `teacher-batch4-analytics.json` | 开发库 `health_check`，teacher1 查询 batch 4；当前样本 1 人，`suppressed=true` | 是 |
| `student-detail-levelinfo.json` | 开发库，student_a 最近一次测试详情；`levelInfo.levelsEnabled=false`（DEMO） | 是 |
| `admin-overview.json` | 开发库，admin 调用 `/analytics/admin/overview`；当前 `suppressed=true` | 是 |
| `teacher-analytics-1280.png`、`teacher-analytics-390.png` | 无头 Edge 打开教师分析页；小样本抑制态；1280/390 无横向溢出 | 是 |
| `student-home-1280.png` | 无头 Edge 打开学生首页；DEMO 显示“该规则版本未配置等级” | 是 |
| `admin-analytics-1280.png` | 无头 Edge + **路由拦截的 6 人 GB_2014 合成响应**（开发库当前不足 5 人）；用于验证非抑制态图表、PNG/CSV 导出与无个人列；不代表开发库实时数据 | 否（mock 响应） |
| `a16-governance.md` | `AnalyticsIntegrationTest` 的 A16 模型质量/规则版本覆盖/无隐私泄露证据（测试库合成夹具） | 测试库 |
| `admin-small-sample-audit.md/.json` | `AnalyticsIntegrationTest` 运行后从 `health_check_test.audit_logs` 导出的 41 条 ANALYTICS_* 审计（含 12 条 `ANALYTICS_SMALL_SAMPLE_VIEW`） | 测试库 |
| `analytics-perf-5000.md/.json` | 独立基准 `AnalyticsPerformanceBenchmark`：5,000 学生/10,000 条当前发布成绩；最差 p95 329.9 ms | 测试库 |
| `../analytics/` | 2026-12-26 21:52 `analytics_flow.mjs` 在隔离测试库夹具（`AnalyticsIntegrationTest` 重建的 `health_check_test`）上的真实浏览器验收：教师 5 人可导出、4 人小样本抑制、未授权批次 403、管理员筛选重载与 CSV/PNG 下载、390px 无溢出；共 10 项通过。详见 [analytics/README.md](../analytics/README.md) | 隔离测试库（非 mock） |

说明：

- 开发库 `health_check` 的演示班级均不足 5 人，因此教师/管理员页在真实开发库上呈小样本抑制态；非抑制态图表与导出已由 2026-12-26 的 `analytics_flow.mjs` 在隔离测试库（5 人合成夹具）真实浏览器验证，历史 mock smoke 仅保留作过程证据；开发库仍保持小样本抑制，不写入合成样本。
- 性能与审计证据仅使用 `health_check_test`，不触碰开发库；性能基准类名不以 `Test` 结尾，默认 `mvn test` 不执行。
- 完整 `browser_flow.mjs` 需要“全新开发库 + `scripts/seed_demo_flow.py`”前置状态，本轮未执行；未做物理打印/PDF、屏幕阅读器、灰度、Firefox/Safari 或真实手机验证。
