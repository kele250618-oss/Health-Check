# FitInsight PC Web 各角色功能页截图集（2026-12-30）

> 采集时间：2026-12-30 12:13～12:20（Asia/Shanghai）  
> 对象：`frontend/`（Vue 3 + Element Plus）PC Web，真实运行中前端 `http://127.0.0.1:5173` + 后端 `http://127.0.0.1:18080`（开发库 `health_check`，虚构演示数据）  
> 方式：Edge headless（Playwright Core）1440×900，真实登录后逐页访问；未使用接口 mock。  
> 脚本：[role_pages_pc_gallery.mjs](../../../tests/e2e/role_pages_pc_gallery.mjs)；临时账号创建脚本：[create_temp_users.py](create_temp_users.py)；原始结果：[gallery-result.json](gallery-result.json)。

## 1. 各角色交付形态（PC Web vs uni-app）

| 角色 | 演示/测试账号 | PC Web 功能页 | uni-app（`mobile/`） |
| --- | --- | --- | --- |
| 学生 `STUDENT` | `student_a`（内置演示账号） | ✅ 完整（档案/历史/报告/综合提升/健康指导等） | ✅ 一期 8 页（见 `docs/evidence/app-01-mobile-gallery-20261230/`） |
| 教师 `TEACHER` | `teacher1`（内置，已授权 1 个班级）；`teacher2`（未授权对照） | ✅ 完整（成绩登记/批次工作台/分析/成长汇总/模板/周报复核/处方复核等） | ❌ 无小程序端（APP-01 一期不含） |
| 管理员 `ADMIN` | `admin`（内置） | ✅ 完整（系统治理/账号/班级/规则/统计/模型/审计/公告等） | ❌ 无小程序端（APP-01 一期不含） |
| 普通用户 `GENERAL_USER` | `gallery_general`（临时注册，截图后已删除） | ✅ 静态首页 + 个人中心 + 通知中心（仅本人账号与站内通知，不开放校内业务数据） | ❌ 无小程序端（APP-01 二期未实现） |
| 院系教务 `ACADEMIC_AFFAIRS` | `gallery_academic`（临时注册，截图后已删除） | ✅ 静态首页 + 个人中心 + 通知中心（不直接开放校内体测业务数据） | ❌ 无小程序端（APP-01 二期未实现） |

![五类角色功能页总览](00-role-hero-overview.png)

> 说明：uni-app 小程序端目前**只实现学生角色**；教师/管理员/普通用户/院系教务当前只有 PC Web。若需小程序支持其他角色，属 APP-01 范围外的新需求。

## 2. 角色功能页截图

### 学生（3 页）— [01-student-pc-pages.png](01-student-pc-pages.png)

| 页面 | 路由 | 截图 | 实测要点 |
| --- | --- | --- | --- |
| 我的体质档案 | `/student` | [student-01-home.png](student-01-home.png) | 标题“你好，学生甲”；当前发布成绩、下一节课次、历史与综合提升入口；真实数据（86 分 / DEMO） |
| 历史成绩与对比 | `/student/history` | [student-02-history.png](student-02-history.png) | 两条已发布记录可比性说明、基准/对比选择、历史趋势 |
| 综合提升工作台 | `/student/growth` | [student-03-growth.png](student-03-growth.png) | 授权状态、训练计划/画像/饮食/周报入口，最近发布成绩 86 分 |

### 教师（7 页，账号 `teacher1`）— [02-teacher-pc-pages.png](02-teacher-pc-pages.png)

| 页面 | 路由 | 截图 | 实测要点 |
| --- | --- | --- | --- |
| 学生体育测试成绩登记 | `/teacher` | [teacher-01-home.png](teacher-01-home.png) | 授权班级 1、负责批次 2、待复核/待发布计数、批次列表 |
| 批次工作台 | `/teacher/batches/1` | [teacher-02-batch.png](teacher-02-batch.png) | 2026 年秋季学期模拟体测（进行中 · 模拟数据 DEMO_2024 v1）；名单/录入/复核/发布等页签 |
| 班级 / 批次分析 | `/teacher/batches/1/analytics` | [teacher-03-analytics.png](teacher-03-analytics.png) | 仅列已授权批次；小样本隐藏/导出 CSV/打印/刷新 |
| 班级成长汇总 | `/teacher/growth/class` | [teacher-04-class.png](teacher-04-class.png) | 参与学生 1 人（<5）→ 隐私隐藏汇总数字，仅显示人数与提示 |
| 训练模板审核与下架 | `/teacher/growth/templates` | [teacher-05-templates.png](teacher-05-templates.png) | 待审核模板 SPRINT_REACTION（速度/50 米跑/12 分钟/强度 4–5），通过并启用/驳回 |
| 周报解释复核 | `/teacher/growth/reviews` | [teacher-06-reviews.png](teacher-06-reviews.png) | 当前待复核为空态（“没有符合条件的周报”） |
| 训练处方复核 | `/teacher/ext/prescriptions` | [teacher-07-prescriptions.png](teacher-07-prescriptions.png) | 当前待复核为空态（“当前筛选条件下没有处方”） |

### 管理员（8 页，账号 `admin`）— [03-admin-pc-pages.png](03-admin-pc-pages.png)

| 页面 | 路由 | 截图 | 实测要点 |
| --- | --- | --- | --- |
| 系统治理台 | `/admin` | [admin-01-home.png](admin-01-home.png) | 治理入口与演示规则提示（2 个 DEMO 规则版本） |
| 账号与角色 | `/admin/users` | [admin-02-users.png](admin-02-users.png) | 共 15 个账号（含临时账号，截图时点）；角色说明、筛选、导入/新建、重置密码等操作列 |
| 班级归属与教师授权 | `/admin/classes` | [admin-03-classes.png](admin-03-classes.png) | 1 个班级 4 人、分组 DEMO、1 名授权教师 |
| 评分规则与版本治理 | `/admin/rules` | [admin-04-rules.png](admin-04-rules.png) | 3 个版本（1 草稿 / 2 已启用只读），结构、来源与适用范围 |
| 统计分析与可视化 | `/admin/analytics` | [admin-05-analytics.png](admin-05-analytics.png) | 规则版本筛选、全体/班级统计、小样本提示；图表加载完成 |
| 模型接入与切换控制台 | `/admin/ext/model-console` | [admin-06-model.png](admin-06-model.png) | 模型渠道/默认模型/路由与职责区分说明 |
| 免测与批次总览 | `/admin/overview` | [admin-07-overview.png](admin-07-overview.png) | 体测组织进度与教师工作量、免测状态筛选、汇总卡片 |
| 操作审计与追溯 | `/admin/audit` | [admin-08-audit.png](admin-08-audit.png) | 默认筛选最近 300 条，时间/操作人/动作/对象/说明 |

### 普通用户（3 页，临时账号 `gallery_general`）— [04-general-pc-pages.png](04-general-pc-pages.png)

| 页面 | 路由 | 截图 | 实测要点 |
| --- | --- | --- | --- |
| 普通用户首页 | `/general` | [general-01-home.png](general-01-home.png) | 欢迎语、角色边界说明（不开放校内体测/班级/健康档案）、个人中心/通知入口 |
| 个人中心 | `/account` | [general-02-account.png](general-02-account.png) | 账号信息、角色说明、资料/安全/消息偏好/数据/隐私页签 |
| 通知中心 | `/notifications` | [general-03-notifications.png](general-03-notifications.png) | 空态“暂无通知”、筛选与归档 |

### 院系教务（3 页，临时账号 `gallery_academic`）— [05-academic-pc-pages.png](05-academic-pc-pages.png)

| 页面 | 路由 | 截图 | 实测要点 |
| --- | --- | --- | --- |
| 院系教务首页 | `/academic-affairs` | [academic-01-home.png](academic-01-home.png) | 欢迎语、角色边界说明（不直接开放校内体测业务数据）、个人中心/通知入口 |
| 个人中心 | `/account` | [academic-02-account.png](academic-02-account.png) | 账号信息与角色说明 |
| 通知中心 | `/notifications` | [academic-03-notifications.png](academic-03-notifications.png) | 空态“暂无通知” |

## 3. 实测与清理

- 共 **24 个页面**（学生 3、教师 7、管理员 8、普通用户 3、院系教务 3），全部 `loading=false`、`skeleton=0`、无横向溢出（`scrollWidth <= innerWidth`）、无 `pageerror`；登录后所有 `/api/v1/**` 请求无 4xx/5xx（控制台仅登录前 `/me` 探测的预期 401）。
- 临时账号 `gallery_general`（id 27）、`gallery_academic`（id 28）通过公开注册接口 `POST /api/v1/auth/register` 创建（`create_temp_users.py`，密码 `Gallery@1234`），截图后已删除其用户、`audit_logs`、`notifications`、`notification_preferences`、`app_refresh_tokens` 相关行；`gallery_%` 用户残留 0。
- 演示账号的 `LOGIN` 与管理员/教师查看统计产生的审计行按真实操作保留，未删除；未改动业务数据（学生/教师/管理员账号未改）。
- 24 张原图 + 6 张拼图：`00-role-hero-overview.png`、`01-student-pc-pages.png`、`02-teacher-pc-pages.png`、`03-admin-pc-pages.png`、`04-general-pc-pages.png`、`05-academic-pc-pages.png`。

## 4. 边界 / 未验证

- 仅 Edge headless 1440×900、浅色主题；未做 390px 移动端 PC 页、深色主题、Firefox/Safari 或人工逐像素目视（当前环境模型不支持读图，截图可人工打开复核）。
- 教师周报复核/处方复核当前为真实空态；未构造复核演示数据。教师班级成长汇总因参与学生 1 人（<5）按隐私策略隐藏数字。
- 普通用户/院系教务账号仅用于本截图验证，截图后已删除；不改变 V24 角色能力边界。
- 未重新跑完整前端/后端测试（本轮为只读截图与页面加载验证）；未执行 `git commit/push`。
