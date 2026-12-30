# 阶段 D 角色全路由套件执行结果

> 执行时间：2026-12-28 00:47–00:56（Asia/Shanghai）  
> 代码基线：工作区 `53bf4d4` 加当时未提交证据/并行会话改动；外部并行会话同期在隔离环境进行 V17 验证，本套件只使用 dev 后端 `18080`、前端 `5173`（Vite 代理 `18080`）、MySQL `3307`。  
> 前序：阶段 C 五链已有通过证据（[task20-verification.md](../task20-verification.md)、[lead-fullchain-report.md](../lead-fullchain-report.md)）；外部团队 D1/D2 见 [D-results-final.md](D-results-final.md)。  
> 结论：**四份角色脚本全部 exit 0**；本结果只表示角色全路由冒烟与只读交互在当前 dev 演示环境通过，不代表最终代码冻结或所有写路径均已验证。

## 1. 运行命令与结果

在 `tests/e2e` 下以 DSH Node 执行（Windows PowerShell）：

```powershell
$env:HC_FRONTEND = 'http://127.0.0.1:5173'
$env:HC_NOTIFICATION_READ = '0'   # 保留通知未读状态，通知写测试由外部 D1 覆盖
node full_chain_d_suite.mjs
```

| 顺序 | 脚本 | 结果 | 退出码 | 耗时 |
| ---: | --- | --- | ---: | ---: |
| 1 | `full_chain_auth.mjs` | 通过检查 **72** 项，失败 0，资料写请求 0 次 | 0 | 51.4 s |
| 2 | `full_chain_admin.mjs` | 21 个步骤：通过 **19**、跳过 **2**（门控写操作）、条件提示 3 | 0 | 48.9 s |
| 3 | `full_chain_teacher.mjs` | 通过 **21**，条件跳过 **2** | 0 | 27.9 s |
| 4 | `full_chain_student.mjs` | 通过检查 **16**，条件缺口/跳过 **9**，失败 **0** | 0 | 34.4 s |
| - | 串行套件汇总 | **全部通过** | **0** | 约 2 分 43 秒 |

最终日志：[../stageD-role-suite-final-20261228-0103.log](../stageD-role-suite-final-20261228-0103.log)

## 2. 本次执行中的测试脚本适配

均为 E2E 脚本适配，未修改业务源码、迁移或数据库：

1. `full_chain_admin.mjs` 规则详情只读提示：由旧可见文案 `已启用版本只读` 改为当前页面可见的 `只读：已启用版本不可编辑`（PageHeader 说明已移入 `aria-label` 提示）。
2. `full_chain_admin.mjs` 审计页搜索框：用 `input[placeholder="搜索操作人、动作或说明"]` 定位，不再要求 placeholder 出现在 `body.innerText`。
3. `full_chain_admin.mjs` 小样本图表检查：按 `导出 PNG` 文本筛选 `.echart__toggle`，避免把治理图的「查看数据表」等价开关误判为图表导出入口。
4. `full_chain_student.mjs` 训练计划预览态：「预览训练安排（先看再确认）」标题在 `.preview-form` 外的 section head，改从 `body` 文本断言。
5. `full_chain_student.mjs` 每周复盘：`该周没有训练计划，暂无周报数据` 是当前 API/页面的合法业务空态，加入条件缺口识别，不再当作加载失败。

## 3. 跳过与条件缺口（未写成通过）

- 管理员脚本：`FULL_CHAIN_MUTATIONS` 未开启，新建唯一临时账号、账号 CSV 确认导入两步按门控跳过；账号 CSV 预检、取消新建对话框与只读页面已覆盖。
- 教师脚本：周报解释复核当前无待复核/已通过记录（仅核对空态）；当前种子与 B/C 不创建 GB_2014 批次，GB 录入精度/评分详情条件跳过。
- 学生脚本：当前无本周训练计划、无周报、无训练计划（周报接口显示无计划业务态）、无 AI 参考解读正文、无营养记录；高德 Web Key 在当前 dev 后端未配置（附近场所显示清晰降级/空态）；`student_a` 通知全部已读，且 `HC_NOTIFICATION_READ=0` 关闭了单条/全部标记已读动作；`student_a` 有 2 条通知，网站内链接点击已验证。
- 管理员分析有效样本 n=2（<5），小样本抑制：KPI、汇总图表、CSV/PNG 导出未触发；规则版本覆盖治理图与打印调用已验证。
- 当前工作区新增的 `/admin/announcements` 本套件尚未覆盖（见 [../stageD-role-scripts-plan.md](../stageD-role-scripts-plan.md) 已知缺口）；外部 `/admin/announcements` UI 路由巡检另有覆盖。
- 未验证：真实外部模型、高德实时数据、物理打印/PDF、读屏、灰度/200%/跨浏览器/真机、RES-01/RES-02 人工双评、决策门控项。

## 4. 与外部阶段 D 结果的关系

- 外部 `fullchain_auth_flow.mjs`（61/61）、`fullchain_pages_flow.mjs`（61/61）的最终覆盖率与写入路径见 [D-results-final.md](D-results-final.md)；本角色套件是其补充的角色路由/只读冒烟，不是替代。
- 外部 `full_chain_audit.mjs` 的 16 PASS / 3 FAIL 是另一套深测脚本结果（P0-05 通知弹层数量、P1-03b 模板状态筛选 422、P1-06 innerText 参数），不以本套件结果掩盖。

## 5. 运行观察

- 当前 dev 后端通过 `/api/v1/ext/admin/console` 返回 2 个模型渠道（DeepSeek / 智谱 GLM），但 `amapConfigured=false`、`defaultProviderId` 为空；高德/默认模型需要按带 `GAODE_API_KEY` 的启动方式（以及管理端探测/设默认）恢复，不是本套件造成的写入。
- 本套件期间只产生登录、分析/导出工作台等既有审计与截图证据，未创建业务数据；通知未读状态由于 `HC_NOTIFICATION_READ=0` 未变更。
- 证据截图：`full-chain-20261227/admin/`、根目录 `auth-*.png` / `stageD-teacher-*.png`、`team/phase-d-student/screenshots/`（运行时生成，本文件不逐一列出）。
