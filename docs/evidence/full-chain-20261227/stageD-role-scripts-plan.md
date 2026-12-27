# 阶段 D 角色全路由脚本准备说明

> 时点：2026-12-28 00:28 起草；**2026-12-28 00:47–00:56 实际执行**（Asia/Shanghai）  
> 状态：四份角色脚本与串行套件已实际运行，**全部 exit 0**；结果与跳过项见 [team/D-role-suite-results.md](team/D-role-suite-results.md) 与 [最终日志](stageD-role-suite-final-20261228-0103.log)。本文件保留覆盖范围、前置条件、写入开关与已知缺口，供复核与下一轮补测。  
> 依据：[全系统链路跑通执行文件](../../全系统链路跑通执行文件.md)、[runbook.md](runbook.md)、[README.md](README.md)

## 1. 产物

| 文件 | 行数（约） | 定位 | 本轮状态 |
| --- | ---: | --- | --- |
| [full_chain_auth.mjs](../../../tests/e2e/full_chain_auth.mjs) | 806 | 未登录/登录退出、redirect 回跳、三角色边界、会话失效、个人中心校验 | **已运行**：72 项通过，exit 0 |
| [full_chain_admin.mjs](../../../tests/e2e/full_chain_admin.mjs) | 950 | 管理员菜单/路由、用户与 CSV 预检、班级、项目、规则/GB、审计、总览导出、成长数据、模型控制台、分析、通知只读 | **已运行**：19 通过、2 门控跳过，exit 0 |
| [full_chain_teacher.mjs](../../../tests/e2e/full_chain_teacher.mjs) | 706 | 教师工作台、批次工作台、成绩详情、分析/小样本、成长治理、处方、通知、对象级权限 | **已运行**：21 通过、2 条件跳过，exit 0 |
| [full_chain_student.mjs](../../../tests/e2e/full_chain_student.mjs) | 1214 | 学生首页/历史、综合提升各页、扩展各页、公告弹层与通知中心、V14 已读状态 | **已运行**：16 通过、9 条件跳过，exit 0；通知已读关闭 |
| [full_chain_d_suite.mjs](../../../tests/e2e/full_chain_d_suite.mjs) | 57 | 按认证 → 管理员 → 教师 → 学生顺序串行运行上述四个脚本，失败即停 | **已运行整包**：全部通过，exit 0 |

另有并行会话产出的 [full_chain_audit.mjs](../../../tests/e2e/full_chain_audit.mjs) 与 [audit-script-plan.md](audit-script-plan.md)，侧重账号 CSV、个人中心、通知分页、GB 成绩、模板/调整审核等新增功能深测；本说明的四份脚本侧重**角色全路由冒烟与页面/接口可用性**，两者互补，不要同时运行。

## 2. 覆盖矩阵

| 脚本 | 主要路由/能力 |
| --- | --- |
| 认证 | 匿名访问保护路由 → `/login?redirect`；admin/teacher/student 登录退出与落地；角色越权 403；清 Cookie/焦点/跨标签页会话失效；`/account` 展示与输入校验 |
| 管理员 | `/admin`、`/admin/analytics`、`/admin/users`、`/admin/classes`、`/admin/items`、`/admin/rules`、`/admin/rules/new`、`/admin/rules/:id`、`/admin/audit`、`/admin/overview`、`/admin/growth/templates|canteen|foods`、`/admin/ext/model-console` |
| 教师 | `/teacher`、`/teacher/batches/:id`、`/teacher/tests/:id`、`/teacher/batches/:id/analytics`、`/teacher/growth/templates|adjustments|reviews|class`、`/teacher/ext/prescriptions`；`teacher2` 未授权批次对象级 403 |
| 学生 | `/student`、`/student/history`、`/student/growth` 及 consents/profile/plan/meals/reviews、`/student/ext/report|training|nutrition|venues`、顶栏铃铛/公告弹层/详情、`/notifications` |
| 共享 | 认证角色 `/notifications`、`/account`、`/forbidden` 与 404；角色脚本按各自职责覆盖，不重复角色级越权 |

## 3. 运行前置与方法

1. 阶段 B/C 完成，`health_check` 为 `seed_demo_flow.py` + `browser_flow` + `growth_flow` 后的演示状态；后端 `18080`、前端 `5173`（或 `HC_FRONTEND` 指定）可用，前端 `/api` 代理指向该后端。若复用本轮隔离链路（后端 `18081` / `health_check_chain_20261227`），需确认 5173 代理到 18081 且前置数据一致。
2. 需要 `GROWTH_ENABLED=true`、`EXT_V2_ENABLED=true`、`APP_DEMO_ENABLED=true`；演示账号密码见 README，可用 `HC_DEMO_PASSWORD` / `HC_STUDENT_PASSWORD` 覆盖。脚本不打印口令。
3. **串行独占**：阶段 D 四个脚本与 `full_chain_audit.mjs`、后端测试、Vitest、其它 E2E、性能基准不得并行；建议在 C 全部完成、源码静默后运行。
4. 命令（在 `tests/e2e`）：

```powershell
node full_chain_d_suite.mjs *> ..\..\docs\evidence\full-chain-20261227\stageD-suite.log
```

单独运行某角色脚本时，默认 `HC_FRONTEND=http://127.0.0.1:5173`；脚本不启动/停止服务、不重置数据库、不执行 SQL、不安装依赖、不调用真实外部模型/高德。

## 4. 写入副作用与开关

- 默认模式：登录/退出、访问分析/导出/页面会按现有实现写入审计；这是当前只读检查的已有副作用。
- `full_chain_auth.mjs`：默认不修改任何账号。`FULL_CHAIN_MUTATIONS=1` 才会临时改 `teacher2` 显示名并恢复；成功改密还需 `FULL_CHAIN_PASSWORD_MUTATION=1`，风险最高，**未获确认不要开启**。
- `full_chain_admin.mjs`：默认不创建账号；仅 `FULL_CHAIN_MUTATIONS=1` 时新建/确认导入唯一临时账号，账号无删除接口，需停用或清理。
- `full_chain_student.mjs`：默认会把 `student_a` 的通知标为已读且不还原；若后续还要运行依赖未读通知的审计，请先运行审计，或设置 `HC_NOTIFICATION_READ=0`。
- `full_chain_teacher.mjs`：无业务写步骤。

## 5. 已知条件缺口 / 观察点

1. **DEMO 规则没有等级阈值**：`student_a` 的 DEMO_2024 成绩会显示“该规则版本未配置等级”；要演示真实等级带需另备 GB_2014 已发布成绩。脚本按“等级或未配置说明”通过，不把等级缺失判成前端故障。
2. **全新种子没有 GB_2014 批次**：教师/学生脚本遇到 GB 批次缺失时会条件跳过或走现有数据；`full_chain_audit.mjs` 可在获准后创建 GB 批次，但会留下数据。
3. **教师/管理员通知较少**：通知已读/未读的交互主要由 `student_a` 的通知覆盖；若前置 C 后没有未读通知，学生脚本按条件跳过，不伪造。
4. **阶段 C 尚未全过**：browser_flow/growth_flow 已有并行链路通过记录；aud_flow/aud03_local/analytics_flow 仍未完成或未执行。阶段 D 必须等 C 完成。
5. **认证观察项（未修改）**：从匿名 `/teacher` 登录管理员会回落 `/admin`；会话失效提示/`redirect` 有两条路径；退出接口失败时前端仍提示已退出；改密不撤销其他会话；会话失效检测仅依赖焦点/可见性事件。
6. **管理员国标 CSV 下载**：当前实现使用未挂载 anchor + 立即 `revokeObjectURL`；若下一轮无头浏览器未触发 download 事件，应优先排查实现，不要仅改断言。
7. **外部依赖**：学生营养页进入时会做一次纯计算类推荐请求；附近场所页会自动请求一次高德查询（仅在 LOCATION 已授权且 Key 有效时）。脚本只捕获自动结果、不主动点击，不把外部降级判为系统失败。
8. **新增路由差异**：当前工作区已出现 `/admin/announcements`（「系统公告」菜单，`AdminAnnouncements.vue`）等本套件起草后的路由；外部 UI 路由巡检已覆盖其加载。四份角色脚本的既有清单尚未包含该页，若外部 stageD 结束后该功能仍保留，执行前建议补一条只读/权限检查，避免把“全路由”误写成已覆盖。

## 6. 下一轮建议顺序

1. 按 `runbook.md` 完成阶段 C 剩余链路（aud_flow/aud03_local/analytics_flow），恢复开发服务。
2. 保持独占窗口，先运行 `full_chain_audit.mjs`（新增功能深测）或先以 `HC_NOTIFICATION_READ=0` 跑本套件；**不要并发**。
3. 运行 `full_chain_d_suite.mjs`（默认通知已读；如已先跑深测且无需保留未读，可直接运行）。
4. 归档实际日志/截图/退出码，更新 `test-record.md`、`progress.md`、`README` 与交接表；本文件中的脚本均需以实际运行结果替换“未运行”。
