# FR-06 统计分析浏览器 E2E 证据（AUD-09 / R01、R03、R11）

- 采集时间：2026-12-26 21:52
- 脚本：`tests/e2e/analytics_flow.mjs`
- 结果：**10/10 项通过**；浏览器无未预期的控制台错误或页面异常。
- 环境：Edge 无头浏览器；`AnalyticsIntegrationTest` 13/13 通过后保留的隔离测试库 `health_check_test` 合成夹具（班级 1：批次 1/4 为 5 名有效样本、批次 3 为 4 名有效样本 + 1 名免测；班级 2 未授权给 teacher1）；隔离后端临时端口 18090（仅本次进程 `DB_URL` 指向测试库、`EXT_BOOTSTRAP_FROM_ENV=false`、`MODEL_EXTERNAL_ENABLED=false`）；构建产物在 5173 以 `VITE_PROXY_TARGET=http://127.0.0.1:18090` 临时预览。
- 未触碰开发库 `health_check`；未调用外部模型；未执行性能基准复测。

| 文件 | 内容 | 说明 |
| --- | --- | --- |
| `analytics-flow-latest.log` | 10 项通过日志 | 真实浏览器、真实接口与测试库夹具 |
| `fr06-teacher-batch-analytics.png` | 教师端 batch 1 非抑制态（5 名有效样本，DEMO 未配置等级） | 隐藏个人姓名/账号；数据质量单列未设置性别/年级 |
| `fr06-teacher-analytics.csv` | 教师端真实 CSV 下载 | 含导出时间、批次、小样本口径；无学生个人字段 |
| `fr06-teacher-chart.png` | 教师端图表真实 PNG 下载 | 28,636 字节，PNG 魔数校验通过 |
| `fr06-teacher-small-sample.png` | 教师端 batch 3 小样本抑制态（n=4 < 5） | KPI 与图表整块隐藏；CSV/PNG 导出禁用 |
| `fr06-teacher-analytics-390.png` | 教师端 390×844 视口 | `scrollWidth <= innerWidth`，无横向溢出 |
| `fr06-admin-analytics.png` | 管理员端全局分析非抑制态 | 含规则版本覆盖、模型与报告质量、数据质量；无个人明细 |
| `fr06-admin-analytics.csv` | 管理员端真实 CSV 下载 | 含导出时间、规则版本、小样本规则；无学生个人字段 |
| `fr06-admin-chart.png` | 管理员端图表真实 PNG 下载 | 28,636 字节，PNG 魔数校验通过 |
| `fr06-admin-analytics-390.png` | 管理员端 390×844 视口 | 无横向溢出 |

## 覆盖与边界

已验证（真实浏览器 + 隔离测试库真实响应）：
- 教师授权批次分析、KPI/数据质量、无个人姓名/账号；
- 教师小样本（n=4）抑制与导出禁用；未授权批次返回 403 并显示错误态；
- 管理员全局分析、治理信息、聚合维度切换触发重新汇总；
- 教师/管理员 CSV 与逐图 PNG 真实下载（文件名、内容、PNG 文件头）；
- 教师/管理员 390px 视口无横向溢出；浏览器控制台无未预期异常。

未在本轮验证（不得写成已测）：
- 物理打印/PDF、屏幕阅读器、灰度模拟、键盘全程、Firefox/Safari、真实手机；
- 完整 `browser_flow.mjs`（需“全新开发库 + `scripts/seed_demo_flow.py`”前置状态）；
- 5,000/10,000 性能基准在当前版本复测（`analytics-perf-5000.*` 仍为 01:25 历史值）；
- 跨批次/跨学期趋势（R04，尚未实现）。

复现提示：
1. 后端先执行 `.\mvnw.cmd -B "-Dtest=AnalyticsIntegrationTest" "-DargLine=-Djdk.attach.allowAttachSelf=true" test`（13/13，保留 `health_check_test` 夹具）。
2. 启动隔离后端（`DB_URL` 指 `health_check_test`，端口 18090，关闭外部模型与本轮 Bootstrap）。
3. 在 `frontend` 以 `VITE_PROXY_TARGET=http://127.0.0.1:18090` 预览构建产物于 5173（与后端 CORS 白名单 origin 一致；若 5173 被开发服务占用需临时切换）。
4. 根目录运行 `node tests/e2e/analytics_flow.mjs`。