# APP-01 一期移动端（mobile/）H5 真实后端端到端冒烟证据

> 执行：lead 收尾验证，2026-12-29 22:15～22:17（Asia/Shanghai）  
> 对象：`mobile/`（uni-app + Vue 3 + TypeScript，APP-01 一期校内学生小程序打卡 MVP）  
> 方式：H5 构建（`VITE_API_BASE_URL=http://127.0.0.1:18080`）静态托管于 `http://127.0.0.1:5180`，Edge headless 390×844（另查 1440×900 登录页）访问本机真实后端 `http://127.0.0.1:18080`（开发库 `health_check`，V26+，虚构演示账号 `student_a`）。  
> 脚本：[lead-mobile-e2e.cjs](lead-mobile-e2e.cjs)（可复现；仅使用演示账号，测试后清理写入数据）。

## 1. 结果摘要

| 步骤 | 结果 | 关键断言/证据 |
| --- | --- | --- |
| 登录页 | 通过 | 标题“校内学生登录”、仅限校内学生提示、无横向溢出；`01-login-390.png` |
| 登录 | 通过 | `student_a` 登录成功，进入 `#/pages/home/index`；`POST /app/auth/student/login` 200 |
| 首页 | 通过 | “你好，学生甲”、综合提升平台“已启用”、训练授权“已开启”、四个功能入口；`02-home-390.png` |
| 计划/日历 | 通过 | “我的计划与日历”、“执行中”、“今天有 1 节待打卡课次”、`去打卡`、打卡记录入口；`03-plan-390.png` |
| 打卡页 | 通过 | 表单加载、“打卡结果”与“提交打卡”；`04-checkin-390.png` |
| 提交打卡 | 通过 | 选择“已完成”、20 分钟、RPE 5 → “本次打卡已记录” + 系统反馈 + 参考负荷 + 安全提示；`05-checkin-result-390.png` |
| 打卡记录 | 通过 | 新记录出现（已完成/20 分钟/反馈）；`06-logs-390.png` |
| 我的 / 退出登录 | 通过 | 账号信息、修改密码、隐私说明；确认弹窗“取消/退出登录” → 回到登录页；`07-profile-390.png`、`08-after-logout-390.png` |
| 1440×900 登录页 | 通过 | 无横向溢出；`09-login-1440.png` |
| 390×844 各页 | 通过 | 每步 `document.documentElement.scrollWidth > innerWidth` 均为 false |

**真实接口调用（全部成功）**：`POST /api/v1/app/auth/student/login` 200、`GET /api/v1/app/me` 200、`GET /api/v1/app/student/growth/status` 200、`GET /api/v1/app/student/growth/plans/current` 200、`GET /api/v1/app/student/growth/plans/calendar` 200、`POST /api/v1/app/student/growth/sessions/1/log` 200、`GET /api/v1/app/student/growth/logs?limit=50` 200、`POST /api/v1/app/auth/logout` 204。  
**错误**：无 pageerror、无失败请求；控制台仅 1 条 favicon 404。

## 2. 构建与类型检查（lead，完整权限）

| 命令 | 结果 | 日志 |
| --- | --- | --- |
| `pnpm --dir mobile run typecheck` | 退出码 0 | `.runtime/lead-mobile-typecheck.log` |
| `pnpm --dir mobile run build:h5` | 退出码 0，`DONE Build complete.` | `.runtime/lead-mobile-build-h5.log` |
| `pnpm --dir mobile run build:mp-weixin` | 退出码 0，`DONE Build complete.` | `.runtime/lead-mobile-build-mp.log` |
| `VITE_API_BASE_URL=http://127.0.0.1:18080 pnpm --dir mobile run build:h5` | 退出码 0 | `.runtime/lead-mobile-build-h5-realbackend.log` |
| 默认配置重新构建 H5 | 退出码 0 | `.runtime/lead-mobile-build-h5-default.log` |

## 3. 数据清理

- 删除本次验证产生的：`session_logs` id=1（session 1、student_a、DONE/20 分钟/RPE 5）；`audit_logs` 3 条（`APP_STUDENT_LOGIN`、`GROWTH_LOG_SUBMIT`、`APP_STUDENT_LOGOUT`）；`app_refresh_tokens` 4 条（含 CLI 探测设备 `lead-check`/`lead-mobile-check`/`lead-mobile-check2` 与 H5 随机设备）。
- 另清理收尾探测产生的 3 条 `APP_STUDENT_LOGIN` 审计（id 2404/2412/2417，22:13～22:14，student_a，CLI/接口探测）；核对：`session_logs` 0 条、`app_refresh_tokens` 0 条、`audit_logs` 中 `APP_%` 0 条。
- `growth_plans`（id=1 ACTIVE，version 1）与 `plan_sessions`（2 条 SCHEDULED）`updated_at` 未变化；`notifications` 无新增。开发库恢复测试前状态。

## 5. 独立复核（隔离库/端口）

- 2026-12-29 23:2x，lead 在隔离库 `health_check_app01` 与临时后端 `18085`（同一构建的 JAR）上重新执行同一 H5 流程（390×844，Edge headless，脚本 `_work/app01_smoke_e2e.cjs`，结果 `_work/app01-e2e-smoke/results.json`）：登录页/登录/首页/计划/打卡提交/记录/退出 7 步全部 `ok:true`，`POST /api/v1/app/student/growth/sessions/1/log` 200 且 `session_logs` 落库（DONE、20 分钟、RPE 5），无失败请求、无 pageerror；验证后已停止 18085/5180 并删除 `health_check_app01`，未写入开发库。
- 独立复核与上表证据相互印证；未对 18080 演示库重复写入。

## 4. 未覆盖 / 边界

- 仅本机 Edge headless + 390×844 仿真与 1440×900 登录页；未做微信开发者工具/真机/HTTPS 合法域名验证。
- 仅覆盖主链路（登录 → 首页 → 计划 → 打卡 → 记录 → 退出）；强制改密、未授权/撤回、`GROWTH_DISABLED`、401 并发刷新、409 版本冲突、422 字段错误、弱网等分支由后端集成测试（`AppIntegrationTest`、`AppGrowthDisabledTest` 等）与 mock 契约自检覆盖，未在真实后端浏览器逐一触发。
- 未跑完整后端全量/前端全量（由其他记录覆盖）；未提交/推送。
