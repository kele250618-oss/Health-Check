# APP-01 一期 uni-app（H5）角色功能页截图集（2026-12-30）

> 采集时间：2026-12-29 23:25～2026-12-30 01:20（Asia/Shanghai）  
> 对象：`mobile/`（uni-app + Vue 3 + TypeScript + Pinia，APP-01 一期「校内学生小程序打卡 MVP」）  
> 方式：H5 构建（`VITE_API_BASE_URL=http://127.0.0.1:18080`）静态托管于 `http://127.0.0.1:5180`，Edge headless 390×844（另附 1440×900 登录页），真实登录 `student_a`，除 `/api/v1/ext/assistant/chat` 外未使用任何 mock；本集不涉及聊天接口。  
> 脚本：[app01_role_gallery.mjs](../../../tests/e2e/app01_role_gallery.mjs)、[app01_role_gallery_forced.mjs](../../../tests/e2e/app01_role_gallery_forced.mjs)。  
> 数据：[gallery-result.json](gallery-result.json)、[force-password-result.json](force-password-result.json)。

## 1. 角色实现现状（重要）

| 角色 | uni-app 小程序端 | 说明 |
| --- | --- | --- |
| 学生 `STUDENT` | **已实现（一期，8 个页面）** | 登录 / 修改密码（含强制首次改密）/ 首页 / 训练授权 / 计划与日历 / 训练打卡 / 打卡记录 / 我的。本目录 11 张截图即学生角色。 |
| 教师 `TEACHER` | **无小程序端** | 教学、批次、录入、复核与周报在 PC Web（`/teacher/**`）。APP-01 一期明确不做教师端小程序。 |
| 管理员 `ADMIN` | **无小程序端** | 账号、班级、规则、模型渠道、统计、审计在 PC Web（`/admin/**`）。APP-01 一期明确不做管理端小程序。 |
| 普通用户 `GENERAL_USER` / 院系教务 `ACADEMIC_AFFAIRS` | **无小程序端** | 仅 PC Web 静态首页、个人中心与站内通知；普通用户开放属 APP-01 二期（独立 `app_users`、微信/短信/邮箱登录等），当前未实现。 |

> 依据：`docs/APP-01_普通用户开放与uni-app小程序_需求文档.md` §1.1、§8.1、§10、§11；`mobile/README.md` §1。  
> 汇总图：[00-role-coverage.png](00-role-coverage.png)；学生 10 页一览：[00-overview-student-390.png](00-overview-student-390.png)。

## 2. 学生角色功能页清单

| # | 页面 | 截图 | 说明 / 关键内容 |
| --- | --- | --- | --- |
| 01 | 学生登录 | [01-login-390.png](01-login-390.png) | 仅学生账号密码；无注册入口；提示“仅限校内学生账号登录，不提供自助注册”；忘记密码/账号停用提示 |
| 02 | 首页 | [02-home-390.png](02-home-390.png) | “你好，学生甲”；综合提升平台已启用；训练计划与打卡授权已开启；功能入口（训练授权/我的计划·日历/打卡记录/修改密码/我的） |
| 03 | 训练授权 | [03-consent-390.png](03-consent-390.png) | 4 类授权（体质画像、训练计划与打卡、饮食营养、附近运动场所）状态与说明；授予/撤回入口；TRAINING 已授权可查看计划与打卡 |
| 04 | 我的计划 / 日历 | [04-plan-390.png](04-plan-390.png) | 当前计划“执行中”、关注项目、计划周起始、课次 2 节、课次列表与“去打卡”；可上一周/本周/下一周 |
| 05 | 训练打卡 | [05-checkin-390.png](05-checkin-390.png) | 课次信息与安全提示；结果选项（已完成/部分完成/已跳过/中途停止）；时长/RPE/身体不适/原因；固定输入与提交 |
| 06 | 打卡结果与反馈 | [06-checkin-result-390.png](06-checkin-result-390.png) | “本次打卡已记录”；系统反馈、参考负荷、本周累计参考负荷、安全提示 |
| 07 | 打卡记录 | [07-logs-390.png](07-logs-390.png) | 最近打卡记录（已完成 / 20 分钟 / RPE 5 / 无不适 / 系统反馈）；只读，刷新与失败重试 |
| 08 | 我的 | [08-profile-390.png](08-profile-390.png) | 账号信息、身份、综合提升平台开关、密码状态、训练授权/计划/记录快捷入口、修改密码、退出登录、隐私说明 |
| 09 | 修改密码（非强制） | [09-password-390.png](09-password-390.png) | 当前账号、原密码/新密码/确认新密码、8～72 位规则、密码安全提示 |
| 10 | 强制首次改密（`mustChangePassword=true`） | [11-force-password-390.png](11-force-password-390.png) | 标题“修改初始密码”；提示“当前账号使用临时密码或首次登录，请先修改密码后再使用训练计划与打卡”；原密码（临时密码）；强制期间不可进入计划/打卡 |
| 11 | 登录页（1440×900 桌面 H5） | [10-login-1440.png](10-login-1440.png) | 桌面浏览器打开 H5 的登录页基线 |

## 3. 实测结果

- 截图 11 张全部生成，各页 `document.documentElement.scrollWidth > innerWidth` 均为 `false`（无横向溢出），`pageerror` 0；控制台仅 1 条 favicon 404。
- 真实接口调用（均 200/204）：`POST /app/auth/student/login`、`GET /app/me`、`GET /app/student/growth/status`、`GET .../consents`、`GET .../plans/current`、`GET .../plans/calendar?from=2026-12-28&to=2027-01-17`、`POST .../sessions/1/log`、`GET .../logs?limit=50`。
- 强制改密截图：临时将 `users.must_change_password`（student_a）置 1 → 新会话登录被重定向到 `#/pages/password/index?forced=1` → 截图后恢复为 0（`credential_version` 仍为 0，未改密码）。
- 数据清理：本次产生的 `session_logs`（1 条 DONE/20/RPE 5）、`app_refresh_tokens`（2 条，均 student_a）、`APP_STUDENT_LOGIN`/`GROWTH_LOG_SUBMIT` 审计 3 条已删除；核对 `session_logs=0`、`app_refresh_tokens=0`、`APP_%` 审计 0；`growth_plans`（id=1 ACTIVE）与 `plan_sessions`（2 条 SCHEDULED）未变。开发库恢复采集前状态。

## 4. 边界 / 未验证

- 仅 H5 构建 + 本机 Edge headless（390×844 与 1440×900）；**未做微信开发者工具导入、真机预览、HTTPS 合法域名与微信登录**；`mobile/dist/build/mp-weixin` 已构建通过（8 页面产物齐全），但未在微信开发者工具中实机运行。
- 教师/管理员/普通用户/院系教务**没有**小程序端功能页，故本目录不包含这些角色的“小程序页面”（它们使用 PC Web，不在 APP-01 一期范围）。
- 强制改密只截取了登录后的强制改密落地页，未在本次截图流程中真正完成一次改密（改密成功闭环由 `AppIntegrationTest#a8` 与 `mobile` 单测/mock 契约覆盖）。
- 截图由自动化脚本采集，当前环境模型不支持读取图片，未做逐像素人工目视复核；截图文件可直接打开查看。
