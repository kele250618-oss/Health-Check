# 同类系统调研、功能完善需求与实现提示词（EXAM-03 成绩确认、公示与申诉）

> 调研与编写日期：2026-12-28（Asia/Shanghai）  
> 适用项目：`Health Check / FitInsight`（Spring Boot 3 + Vue 3 + MySQL）  
> 文档性质：只读调研 + 需求设计 + 实现提示词；**本文档不修改业务代码、数据库或测试**。  
> 现状依据：`docs/需求实现文档.md`、`docs/未完成功能需求与实现路线.md`、`docs/功能检查与不足点清单.md` 与当前代码核对。

> **历史时点说明（2026-12-28 21:36 补）**：本文为 2026-12-28 编写时的调研/需求/实现提示词（EXAM-03 已实现，V18）；其后 **SEC-01c（管理员重置密码 + 强制首次改密）已于 2026-12-28 实现并实跑验证（V23；后端 24 类 215 项、前端 48 文件 316 项；见 `progress.md` §125、`test-record.md` §82、`api.md` §1.1/§2、`SEC-01c_..._需求分析与实现文档.md`）**。本文 SEC-01 行“无管理员重置/找回密码/首次改密”按编写时点阅读；当前仍无自助找回/短信邮箱/密码过期/MFA/登录限流。

---

## 1. 调研结论

### 1.1 同类系统与制度做法

1. **制度层面**
   - 教育部《学生体质健康监测评价办法》要求学校实行监测结果公示制度，但明确“公示体质健康信息时不得泄露学生个体的信息和侵犯其个人隐私”；同时要求制作《国家学生体质健康标准登记卡》，将体测情况作为评优评先、毕业考核等依据。[1]
   - 《中华人民共和国个人信息保护法》将医疗健康、行踪轨迹等列为敏感个人信息，处理需特定目的、充分必要性并取得单独同意；个人还享有查阅、复制、更正、删除、撤回同意、注销账号等权利。[2]

2. **高校体测管理**
   - 湖北汽车工业学院明确：学生对本人成绩有异议，应在成绩公布后 **3 个工作日内**提交书面复核申请，体质测试实验室在 **5 个工作日内**答复，逾期不予受理。[3]
   - 丽水学院通知明确：对成绩有异议需在测试结束后 **1 周内**向体质测试中心反馈；二级学院还会对体测成绩进行 **公示**，公示期内有异议向学院反馈，逾期不予受理。[4][5]
   - 遵义医药高等专科学校在官网公示年度体测成绩及免测、入伍、弃考名单，明确 **公示期** 与公示期内异议核查渠道。[6]
   - 多所高校的免测/缓测流程已线上化：通过 App 或平台提交申请、上传医院证明材料、多级审核、缓测/补测安排等。[7][8][9]

3. **商业化校园体育平台与智慧体测方案**
   - 步道乐跑/体适能类平台通常包含：体测成绩查询、免测申请、体测预约、补测查询、运动处方、在线申诉/客服等；其帮助文档和操作手册把“成绩查询—免测申请—预约—申诉”作为学生端标准能力。[7][10]
   - 智慧体测采购与建设方案通常覆盖：一生一档、成绩发布/查询/排名、成绩仲裁或溯源、补测/缓测/免测名单、国家平台格式导出、统计分析与大屏等；部分学校进一步把体测结果用于 **红橙黄三级预警**、个性化干预与毕业综合评定。[11][12][13]
   - 毕业综合成绩普遍按“毕业当年学年总分 50% + 其他学年总分平均 50%”核算，并通过“免测学年不计入平均”等规则处理例外。[14][15][16]

### 1.2 功能差距总表

| 编号 | 能力 | 同类系统证据 | 本系统现状 | 判定 | 优先级与建议 |
| --- | --- | --- | --- | --- | --- |
| EXAM-03 | 成绩确认、公示与申诉 | 多校设公示期/异议复核时限；平台有在线申诉[3][4][5][6][7][10] | 学生只能查看已发布成绩；教师可发起更正修订，但无学生确认、公示期、申诉/复核申请与处理留痕（`docs/需求实现文档.md` §4.2；`StudentHistory.vue`、`TestService.java` 核对无申诉逻辑） | **未实现** | **P1，本轮推荐补齐**；不依赖文件存储，可与现有发布/更正修订/通知/审计打通，预计 3–5 人天 |
| EXAM-02 | 缓测、免测材料、补测报名与次数 | 线上提交免测材料、缓测/免测审批、补测一次/取优等[7][8][9][14] | 已有免测文本申请与审批、教师创建补测；无缓测、无材料附件、无学生补测报名、无每学年次数限制 | **部分实现** | P1，建议下一轮专项；涉及文件存储、隐私材料与校方流程，不能顺手简化实现 |
| — | 毕业综合成绩与登记卡 | 毕业当年 50% + 其他学年平均 50%，免测学年处理、登记卡/毕业资格[14][15][16] | 无跨学年毕业综合成绩合成、免测学年剔除、毕业资格提示、登记卡导出 | **未实现** | P2，独立评估；需先确认学制、年级/学年映射、免测学年口径（记 60 分还是剔除）与登记卡模板 |
| — | 体测预警与精准干预闭环 | 一生一档、红橙黄三级预警、一人一策、跟踪落实[12][13] | 已有报告、趋势、成长计划/打卡/周报，但没有自动预警分级、预警名单与帮扶跟踪闭环 | **部分实现** | P2；可作为后续增强，先确认预警规则与隐私边界 |
| AI-04 / AI-05 / AI-06 | 隐私授权、敏感信息与账号权利 | 健康信息属敏感个人信息，需单独同意，支持撤回、删除、注销与便捷权利行使[2] | 已有 PROFILE / TRAINING / NUTRITION / LOCATION 四类授权；SCREENING / PSYCHOLOGY 未强制，缺个人信息导出/注销、隐私政策、TTL 等 | **部分实现** | P0（试点/生产前）；范围大，建议单独立项 |
| SEC-01 | 账号安全与自助找回 | 平台普遍有找回密码/管理员重置/首次改密等 | 已实现个人中心与自助改密；无管理员重置/找回密码/首次改密/登录限流/MFA | **部分实现** | P0（试点/生产前）；可单独作为安全专项 |
| FR-06 R04–R06 | 跨批次趋势、多班比较、性别维度、官方上报 | 智慧体测平台通常有统计分析与上报导出[11][13] | 统计基础与导出样例已有；R04–R06 等仍未完成 | **部分实现** | P2；按导师/校方确认范围排期 |
| — | 预约/检录/人脸识别/场馆/可穿戴/社区排行/多租户/SSO | 商业运营平台常见[10][11][12] | 项目已明确不做（`docs/需求实现文档.md` §2.7 与 `docs/功能检查与不足点清单.md` §3.4） | **明确不做** | 不计为缺陷，不在本需求中扩展 |

### 1.3 为什么本轮先做 EXAM-03

- **与核心业务闭环直接相关**：现有链路已经包含“发布成绩 → 通知学生 → 更正修订 → 归档旧版”，但学生对成绩有异议只能线下找老师；补齐“确认 / 公示期 / 申诉 / 受理 / 更正办结”后，成绩发布后的争议处理才真正闭环。
- **改造成本低、复用度高**：`tests.published_at`、`testMapper.publish`、`createRevision`、`notifications`、`audit_logs`、`AccessService.requireStaffTestAccess`、`NotificationService` 全部已有；不需要文件存储、外部地图/模型调用或新角色。
- **合规边界可控**：只允许学生查看本人成绩；不做全班/全校成绩公开榜单；申诉理由限定文本且仅本人、授权教师和管理员可见，避免泄露健康信息。
- **仍有一个需要校方确认的外显口径**：公示期长度（本需求默认 7 天、可通过配置调整）；其他处置规则在本文中给出默认实现口径，避免实现歧义。

---

## 2. 需求文档：EXAM-03 成绩确认、公示与申诉

### 2.1 目标与范围

**目标**

1. 学生能够在规定**公示期**内查看本人当前已发布成绩，明确看到公示截止时间。
2. 学生可对本人当前已发布成绩进行“确认无异议”或“申请复核（申诉）”，并可撤回尚未处理的申诉。
3. 教师在批次工作台查看本班申诉，选择**驳回**（维持原成绩）或**受理并创建更正修订**；管理员可处理所有班级。
4. 更正修订发布后，原申诉自动办结并通知学生；所有操作写审计日志、写站内通知。

**本轮不做（非目标）**

- 不做申诉材料/图片附件上传（归 EXAM-02 文件存储与隐私材料治理）；
- 不做全班/全校成绩公示清单、导出公示表或公开排名（避免个信息泄露；教育部办法要求不泄露个体隐私）；
- 不做学生直接修改成绩，不做跳过教师评分/复核/发布状态机的“快捷改分”；
- 不做申诉时限的批量配置界面与按批次覆盖，仅做服务端配置项；
- 不对免测结果、未发布草稿、历史归档版本发起确认/申诉；
- 不改动 EXAM-02（缓测/补测/免测材料）、毕业综合成绩、隐私合规等范围。

### 2.2 关键口径与默认决策

| 口径 | 默认实现 | 说明 |
| --- | --- | --- |
| 公示期起止 | 自当前已发布记录的 `tests.published_at` 起，默认 **7 天**（`healthcheck.score-publicity.window-days: 7`，允许 1–30） | 多校实践有 3 天、3 个工作日、7 天、1 周等做法[3][4][5][6]；配置化，不在前端写死天数。截止时间 = `published_at + window-days`，按服务器本地时间（Asia/Shanghai）比较 |
| 公示期计算时机 | 每次请求动态计算，不依赖定时任务 | `publicityEndsAt = publishedAt.plusDays(windowDays)`；当前时间 `<= publicityEndsAt` 视为公示期内 |
| 当前有效成绩 | 沿用 `tests.is_current = 1 AND status = 'PUBLISHED'` 的当前发布版本 | 只允许对当前发布版本确认/申诉；旧归档版本不可操作 |
| 学生确认 | 在公示期内可确认“无异议”；重复确认幂等返回成功；确认不改变成绩，不阻止提交申诉 | 确认与申诉相互独立；确认后仍可在截止前申诉 |
| 申诉次数 | **同一成绩版本（test_id + student_id）终身仅可提交一次申诉**，撤回后不可再次提交 | 由唯一键保证；避免反复申诉与状态混乱。教师受理后若产生新修订并发布，新修订作为新成绩版本拥有自己的公示期 |
| 申诉理由 | 10–500 字，去首尾空白后校验，必填 | 不要求结构化项目字段（V1 简化）；界面提示写清“项目 + 原始成绩/疑问点” |
| 教师处理决定 | 驳回（`REJECTED`）或受理（`ACCEPTED`） | 两种决定均必填 2–500 字处理意见；受理时系统复用现有 `TestService.createRevision` 创建 DRAFT 更正修订，并让教师继续走原有录入/评分/复核/发布流程 |
| 受理后何时办结 | 关联的更正修订**发布**时，原申诉自动变为 `CORRECTED` | 仅“受理”不等于成绩已改；教师未发布更正修订前申诉保持 `ACCEPTED` |
| 申诉期间成绩效力 | 已发布成绩保持有效展示，不冻结成绩、不阻断后续流程 | 教师独立发起更正修订并发布时，该旧成绩上的 `PENDING`/`ACCEPTED` 申诉一并自动标记 `CORRECTED` 并通知学生 |
| 通知方式 | 仅站内通知（EXAM-04 现有机制），不接短信/微信/邮件 | 通知写失败不影响主业务（沿用 `NotificationService` 吞异常约定） |

### 2.3 角色与权限

| 操作 | 学生（本人） | 教师（已授权班级） | 管理员 | 未登录 / 越权 |
| --- | --- | --- | --- | --- |
| 查看本人当前发布成绩及确认/申诉状态 | 允许 | 不适用（教师走批次申诉列表） | 不适用 | 401 / 403 |
| 确认本人成绩 | 允许（公示期内，幂等） | 禁止 | 禁止 | 401 / 403 |
| 提交/撤回本人申诉 | 允许（提交需公示期内；撤回仅 PENDING） | 禁止 | 禁止 | 401 / 403 |
| 查看某批次申诉列表 | 禁止 | 仅 `AccessService.requireStaffBatchAccess(batchId)` 通过的班级 | 全部班级 | 403 `CLASS_FORBIDDEN` / 401 |
| 驳回申诉 | 禁止 | 仅对应成绩所属班级已授权教师 | 全部 | 403 / 401 |
| 受理并创建更正修订 | 禁止 | 同上 | 同上 | 403 / 401 |
| 查看他人成绩/他人申诉 | 404（不泄露存在性） | 非授权班级 403 | 允许全部 | 404 / 403 |

**对象级隔离要求**：所有 `/me/**` 接口只返回/修改当前登录学生本人数据；访问他人 `testId`、`appealId` 一律返回 `404`（`TEST_NOT_FOUND` / `APPEAL_NOT_FOUND`）；教师接口必须通过 `requireStaffBatchAccess` / `requireStaffTestAccess` 校验，不信任前端传入班级或学生身份。

### 2.4 状态机

**申诉状态（`score_appeals.status`）**

```
PENDING（待处理）
  ├─ 学生撤回（仅本人且仅 PENDING） ───────────────► WITHDRAWN（已撤回，终态）
  ├─ 教师/管理员驳回 + 意见 ──────────────────────► REJECTED（已驳回，维持原成绩，终态）
  └─ 教师/管理员受理 + 意见 ──► ACCEPTED（已受理，待更正修订发布）
                                  ├─ 更正修订发布 ─► CORRECTED（已更正并发布，终态）
                                  └─ 其他原因旧成绩被更正修订替换并发布 ─► CORRECTED（终态）
```

- 受理时若该生已存在 `DRAFT/SCORED/REVIEWED` 的进行中修订，返回现有 `409 ACTIVE_REVISION_EXISTS`，申诉保持 `PENDING`，提示教师先处理进行中的修订。
- 状态更新必须带当前状态条件（建议 `UPDATE ... WHERE id=? AND status=?`），并发下只允许一个处理者成功，失败返回 `409`。
- 申诉状态为 `ACCEPTED` 后不可再撤回（已进入更正流程）。

**确认（`score_confirmations`）**

- 每个 `(test_id, student_id)` 至多一条；重复确认幂等返回当前状态；确认记录不随申诉状态变化而删除（历史保留）。

### 2.5 功能需求

| 编号 | 需求 | 说明 |
| --- | --- | --- |
| FR-01 | 学生公示/确认/申诉列表 | `GET /api/v1/me/score-publicity` 返回当前学生全部当前已发布成绩及公示状态、确认状态、最近一条申诉记录、可用操作标记（`canConfirm` / `canAppeal` / `canWithdraw` / `inPublicityWindow`）。按 `publishedAt` 倒序。 |
| FR-02 | 学生确认成绩 | `POST /api/v1/me/tests/{id}/confirmation`：校验本人当前发布成绩；已确认直接返回当前状态；未在公示期返回 `409 PUBLICITY_WINDOW_CLOSED`；否则写 `score_confirmations`、审计 `SCORE_CONFIRMED`，返回更新后的公示视图。 |
| FR-03 | 学生提交申诉 | `POST /api/v1/me/tests/{id}/appeals`，body `{ "reason": "..." }`；校验本人、当前发布、公示期内、`reason` 10–500 字、同一成绩版本无既有申诉；写 `score_appeals`（`PENDING`）、审计 `SCORE_APPEAL_SUBMITTED`；通知该班启用教师 `SCORE_APPEAL_SUBMITTED`（链接 `/teacher/batches/{batchId}?tab=appeals`）；返回申诉视图。错误：非本人/非当前发布 404 或 409（不泄露他人记录）；超时 `409 PUBLICITY_WINDOW_CLOSED`；重复 `409 APPEAL_ALREADY_EXISTS`。 |
| FR-04 | 学生撤回申诉 | `POST /api/v1/me/score-appeals/{id}/withdraw`：仅本人且状态 `PENDING`；改为 `WITHDRAWN`，写 `resolved_by=null?` 可不填处理人，仅写审计 `SCORE_APPEAL_WITHDRAWN`；返回申诉视图；非 PENDING 返回 `409 APPEAL_NOT_PENDING`；非本人 404。 |
| FR-05 | 教师/管理员批次申诉列表 | `GET /api/v1/batches/{batchId}/score-appeals?status=&keyword=`：要求 `requireStaffBatchAccess`；`status` 可选枚举过滤，`keyword` 可按学生姓名/学号模糊过滤；返回学生姓名/学号、成绩批次/总分/等级/修订号、申诉理由、状态、提交时间、处理人/时间/意见、关联修订 id 与状态；按提交时间倒序。 |
| FR-06 | 教师/管理员驳回申诉 | `POST /api/v1/score-appeals/{id}/reject`，body `{ "note": "..." }`：校验 staff 对申诉对应成绩的班级访问权；仅 `PENDING`；`note` 2–500 字；更新为 `REJECTED` 并记录处理人/时间/意见；审计 `SCORE_APPEAL_REJECTED`；通知学生 `SCORE_APPEAL_REJECTED`（链接 `/student/history?tab=appeals`）；返回申诉视图。 |
| FR-07 | 教师/管理员受理并创建更正修订 | `POST /api/v1/score-appeals/{id}/accept`，body `{ "note": "..." }`：校验 staff 访问权；仅 `PENDING`；`note` 2–500 字；要求原成绩仍为当前发布版本；调用现有 `TestService.createRevision(testId, new RevisionRequest("成绩申诉受理：" + note 截断至 500 字))` 生成 DRAFT 更正修订；更新申诉为 `ACCEPTED`，记录 `revision_test_id`、处理人/时间/意见；审计 `SCORE_APPEAL_ACCEPTED`；通知学生 `SCORE_APPEAL_ACCEPTED`；返回 `{ "appeal": ..., "revisionTestId": ... }`。若存在进行中修订返回 `409 ACTIVE_REVISION_EXISTS`，申诉保持 `PENDING`。 |
| FR-08 | 更正修订发布后自动办结 | 在 `TestService.publish` 中发布替代旧版的更正修订后：查找旧版成绩 `oldId` 上状态为 `PENDING` 或 `ACCEPTED` 的申诉，更新为 `CORRECTED`、`revision_test_id = 新成绩 id`、补写 `resolved_at`（如为空）、`resolution_note`（如为空可写“更正成绩已发布”），审计 `SCORE_APPEAL_CORRECTED`；通知学生 `SCORE_APPEAL_CORRECTED`（链接 `/student/history?tab=appeals`）。通知异常不影响发布主流程。不得形成 Spring 循环依赖：`TestService` 只依赖 `ScoreAppealMapper`（或独立无环 helper），`ScoreAppealService` 可依赖 `TestService`。 |
| FR-09 | 站内通知类型扩展 | `NotificationService` 常量与 `ALLOWED_TYPES`、迁移 CHECK 约束、前端 `NOTIFICATION_TYPE_LABELS` 同步新增：`SCORE_APPEAL_SUBMITTED`（成绩申诉）、`SCORE_APPEAL_ACCEPTED`（申诉受理）、`SCORE_APPEAL_REJECTED`（申诉驳回）、`SCORE_APPEAL_CORRECTED`（成绩更正）。学生提交申诉只通知该班启用教师（复用 `notifyClassTeachers`）；处理结果通知学生本人。 |
| FR-10 | 审计日志 | 新增动作：`SCORE_CONFIRMED`、`SCORE_APPEAL_SUBMITTED`、`SCORE_APPEAL_WITHDRAWN`、`SCORE_APPEAL_ACCEPTED`、`SCORE_APPEAL_REJECTED`、`SCORE_APPEAL_CORRECTED`。目标类型使用 `TEST` / `SCORE_APPEAL`；`reason` 仅记录必要说明（处理意见、关联 test/revision 标识），不记录无关敏感信息；沿用 `AuditService.log`。 |
| FR-11 | 公示期配置 | 新增配置项 `healthcheck.score-publicity.window-days`，默认 7，范围 1–30；支持通过 `application.yml` 或测试属性覆盖；非法值启动时报错或校验失败，不静默取 0。建议用 `@ConfigurationProperties(prefix = "healthcheck.score-publicity")`。 |
| FR-12 | 学生端页面入口 | `frontend/src/views/student/StudentHistory.vue` 新增页签“成绩确认与申诉”（`name="appeals"`），支持路由查询 `?tab=appeals` 直达；通知链接指向该地址。 |
| FR-13 | 教师端页面入口 | `frontend/src/views/teacher/TeacherBatch.vue` 新增页签“成绩申诉”（`name="appeals"`），支持 `?tab=appeals`；`onTabChange` 白名单、`activeTab` 初始化、列表加载与筛选同步；通知链接指向 `/teacher/batches/{batchId}?tab=appeals`。 |

### 2.6 数据模型

新增 Flyway 迁移：`backend/src/main/resources/db/migration/V18__score_publicity_appeals.sql`（当前最新为 V17）。

```sql
CREATE TABLE score_confirmations (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    confirmed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_score_confirmations_test_student (test_id, student_id),
    KEY idx_score_confirmations_student (student_id, test_id),
    CONSTRAINT fk_score_confirmations_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_confirmations_student FOREIGN KEY (student_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

CREATE TABLE score_appeals (
    id BIGINT NOT NULL AUTO_INCREMENT,
    test_id BIGINT NOT NULL,
    batch_id BIGINT NOT NULL,
    student_id BIGINT NOT NULL,
    reason VARCHAR(500) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    resolution_note VARCHAR(500) NULL,
    resolved_by BIGINT NULL,
    resolved_at DATETIME(3) NULL,
    revision_test_id BIGINT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_score_appeals_test_student (test_id, student_id),
    KEY idx_score_appeals_batch_status (batch_id, status, created_at),
    KEY idx_score_appeals_student (student_id, id),
    KEY idx_score_appeals_revision (revision_test_id),
    CONSTRAINT fk_score_appeals_test FOREIGN KEY (test_id) REFERENCES tests (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_appeals_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_appeals_student FOREIGN KEY (student_id) REFERENCES users (id) ON DELETE CASCADE,
    CONSTRAINT fk_score_appeals_resolved_by FOREIGN KEY (resolved_by) REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT fk_score_appeals_revision FOREIGN KEY (revision_test_id) REFERENCES tests (id) ON DELETE SET NULL,
    CONSTRAINT chk_score_appeals_status CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'CORRECTED'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

ALTER TABLE notifications DROP CHECK chk_notifications_type;
ALTER TABLE notifications ADD CONSTRAINT chk_notifications_type CHECK (
    type IN (
        'REPORT_PUBLISHED',
        'EXEMPTION_REVIEWED',
        'MAKEUP_CREATED',
        'SYSTEM',
        'EXEMPTION_SUBMITTED',
        'GROWTH_ADJUSTMENT_REQUESTED',
        'GROWTH_RESUME_REQUESTED',
        'SCORE_APPEAL_SUBMITTED',
        'SCORE_APPEAL_ACCEPTED',
        'SCORE_APPEAL_REJECTED',
        'SCORE_APPEAL_CORRECTED'
    )
);
```

说明：

- `score_appeals.batch_id` 冗余自 `tests.batch_id`，便于批次维度查询；写入时由服务端按 test 记录填充，不接受前端传入。
- 修改 `docs/database.md`（若维护表清单）与 `docs/api.md` 对应接口说明；不要在未验证前宣称已实现。
- 所有 DDL 使用 MySQL 8 语法并保持 Flyway 可重复迁移前向兼容。

### 2.7 API 设计

统一响应格式、错误格式、CSRF 与 Session 认证沿用项目现有约定；所有 POST 请求需要 `X-XSRF-TOKEN`。

**学生端**

| 方法 | 路径 | 说明 | 主要返回/错误 |
| --- | --- | --- | --- |
| GET | `/api/v1/me/score-publicity` | 当前学生已发布成绩公示/确认/申诉状态列表 | `ScorePublicityView[]`；仅本人 |
| POST | `/api/v1/me/tests/{id}/confirmation` | 确认本人当前发布成绩无异议 | 确认后的 `ScorePublicityView`；404 / 409 `PUBLICITY_WINDOW_CLOSED` |
| POST | `/api/v1/me/tests/{id}/appeals` | 提交成绩复核申诉，body `{reason}` | `ScoreAppealView`；400 校验 / 404 / 409 `PUBLICITY_WINDOW_CLOSED`、`APPEAL_ALREADY_EXISTS` |
| POST | `/api/v1/me/score-appeals/{id}/withdraw` | 撤回本人待处理申诉 | `ScoreAppealView`；404 / 409 `APPEAL_NOT_PENDING` |

**教师/管理员端**

| 方法 | 路径 | 说明 | 主要返回/错误 |
| --- | --- | --- | --- |
| GET | `/api/v1/batches/{batchId}/score-appeals` | 批次申诉列表，可选 `status`、`keyword` | `ScoreAppealStaffView[]`；需批次访问权 |
| POST | `/api/v1/score-appeals/{id}/reject` | 驳回申诉，body `{note}` | `ScoreAppealView`；需成绩班级访问权；仅 PENDING |
| POST | `/api/v1/score-appeals/{id}/accept` | 受理并创建更正修订，body `{note}` | `{ appeal: ScoreAppealView, revisionTestId: number }`；409 `ACTIVE_REVISION_EXISTS` / `NOT_CURRENT_PUBLISHED` |

**关键 DTO 字段（建议）**

- `ScorePublicityView`：`testId, batchId, batchName, term, revision, attemptType, total, grade, publishedAt, publicityEndsAt, inPublicityWindow, confirmed, confirmedAt, appeal (ScoreAppealView | null), canConfirm, canAppeal, canWithdraw`
- `ScoreAppealView`：`id, testId, batchId, studentId, studentName, studentLogin, reason, status, resolutionNote, resolvedBy, resolvedByName, resolvedAt, revisionTestId, revisionTestRevision, revisionTestStatus, createdAt`
- `ScoreAppealStaffView` 可在 `ScoreAppealView` 基础上额外带 `batchName, total, grade, attemptType, testRevision`（若 `ScoreAppealView` 已包含上述成绩快照字段可复用）。
- `ScorePublicityView.publicityEndsAt` 与 `tests.published_at` 均使用 `LocalDateTime`（ISO-8601，无时区偏移，前端用现有 `formatDateTime` 展示）。

### 2.8 前端页面改造

#### 学生端 `StudentHistory.vue`

- 新增“成绩确认与申诉”页签：`<el-tab-pane label="成绩确认与申诉" name="appeals">`；
- 读取路由查询：`const route = useRoute()`，初始化时若 `route.query.tab === 'appeals'` 则 `activeTab = 'appeals'`（并确保不会因为记录少于 2 条而被重置；现有 `loadTests()` 中 `if (tests.length < 2) activeTab = 'records'` 逻辑需要按查询参数/已有页签修正）；`useRouter` mock 的现有 `StudentHistory.test.ts` 需同步补 `useRoute` mock。
- 页签内容：
  - 说明：成绩发布后 **7 天**（由后端返回 `publicityEndsAt`，前端不写死天数）内可确认或申请复核；确认不修改成绩；申请复核需填写 10–500 字理由；
  - 每个当前已发布记录一张紧凑卡片/表格行：批次名、总分/等级、发布与公示截止时间、状态标签（待确认/已确认/公示期已结束/申诉待处理/申诉已受理/申诉已驳回/申诉已撤回）；
  - 操作按钮：
    - “确认成绩”：仅 `canConfirm` 时可用；点击二次确认（“确认后表示你对本次已发布成绩无异议，不会修改成绩”）后调用确认接口；成功后更新本行状态并提示“已确认”；
    - “申请复核”：仅 `canAppeal` 时显示；打开弹窗，`textarea` 填写理由（10–500 字，显示计数），提交后关闭并刷新列表；错误提示后端 message；
    - “撤回申请”：仅 `canWithdraw` 时显示；二次确认后调用撤回接口；
    - `status === 'ACCEPTED'` 显示“已受理，等待教师更正并重新发布”；`status === 'REJECTED'` 显示处理意见；`status === 'CORRECTED'` 不在学生页展示（见 §2.12 裁决 A：更正发布后旧成绩归档，学生通过站内通知与“全部记录”中的新成绩查看，原申诉的“已更正”状态在教师/管理员申诉列表保留）；
  - 加载中/失败/空态使用现有 `StatePanel`；
  - 不改变既有对比、趋势、全部记录、详情抽屉逻辑；新增 API 封装放 `frontend/src/api/student.ts`，类型放 `frontend/src/api/types.ts`。
- 新增/更新测试 `frontend/src/views/__tests__/StudentHistory.test.ts`：模拟新 API，至少覆盖：默认不请求/不显示？——页签存在；查询 `?tab=appeals` 打开申诉页签；可确认/已确认状态按钮禁用；提交申诉成功后状态变为待处理；撤回按钮调用接口；错误信息展示。

#### 教师端 `TeacherBatch.vue`

- 新增页签 `<el-tab-pane label="成绩申诉" name="appeals">`，位置建议放在“免测审核”之后；
- `onTabChange` 白名单加入 `'appeals'`；从 `route.query.tab === 'appeals'` 进入时激活该页签并加载列表；
- 顶部筛选：状态下拉（全部/待处理/已受理/已驳回/已撤回/已更正）+ 关键词（学生姓名/学号）；调用 `GET /batches/{id}/score-appeals`；
- 表格列：学生（姓名 + 学号）、成绩（批次/总分/等级/修订号）、申诉理由（超长省略，点击行/查看抽屉显示完整）、状态、提交时间、处理人/处理时间/意见、操作；
- 操作：
  - `PENDING`：显示“受理更正”和“驳回”。点击“驳回”弹出处理意见输入框（2–500 字，必填），调用 `reject`；点击“受理更正”弹出确认框和意见输入框（2–500 字，必填），说明“将创建新的草稿更正修订并进入评分复核流程”，调用 `accept`，成功后路由到 `/teacher/tests/{revisionTestId}`；
  - `ACCEPTED`：显示“去处理修订”按钮，跳转 `/teacher/tests/{revisionTestId}`；
  - 其他状态：只读；
- 处理成功后刷新列表并提示；失败展示后端错误信息（如 409 “已有进行中的更正修订，请先完成或处理”）；
- 新 API 封装放 `frontend/src/api/teacher.ts`，类型放 `frontend/src/api/types.ts`；
- 新增/更新必要的前端测试（可新建 `frontend/src/views/__tests__/TeacherBatchAppeals.test.ts`，mock API 验证页签加载、状态筛选、驳回/受理调用与跳转；若测试环境成本过高，至少覆盖核心交互）。
- 视觉沿用现有 `hc-card`、`StatusTag`、`el-tag`、`el-dialog`、`el-table`、`PageHelpTip`；不加渐变/毛玻璃/emoji，不新增依赖。

### 2.9 通知与审计明细

| 事件 | 通知接收人 | 通知类型 | 标题/内容要点 | 链接 |
| --- | --- | --- | --- | --- |
| 学生提交申诉 | 该批次班级启用教师（`notifyClassTeachers`） | `SCORE_APPEAL_SUBMITTED` | “有新的成绩申诉待处理”：学生姓名/学号 + 批次名 + 申诉理由摘要 | `/teacher/batches/{batchId}?tab=appeals` |
| 教师受理 | 学生本人 | `SCORE_APPEAL_ACCEPTED` | “成绩申诉已受理”：批次名 + 处理意见 + 等待更正修订发布 | `/student/history?tab=appeals` |
| 教师驳回 | 学生本人 | `SCORE_APPEAL_REJECTED` | “成绩申诉已驳回”：批次名 + 维持原成绩 + 处理意见 | `/student/history?tab=appeals` |
| 更正修订发布 | 学生本人 | `SCORE_APPEAL_CORRECTED` | “成绩更正已发布”：批次名 + 新修订成绩可查看 | `/student/history?tab=appeals` |

- 所有通知内容截断由 `NotificationService` 现有 `truncate` 处理；申诉理由不整段塞进通知内容，仅摘要或提示前往页面查看；
- 审计动作与 FR-10 一致；处理意见超过长度时由请求校验拦截，不截断后静默写入；
- 不发送短信/微信/邮件，不引入外部依赖。

### 2.10 验收标准

| 编号 | 验收场景 | 预期结果 |
| --- | --- | --- |
| AC-01 | 学生无当前发布成绩 | `GET /me/score-publicity` 返回空数组；学生页显示空态，不报错 |
| AC-02 | 成绩发布后在 7 天公示期内 | 列表返回 `inPublicityWindow=true`、`publicityEndsAt=publishedAt+7天`、`canConfirm=true`、`canAppeal=true`；未确认时其余标记正确 |
| AC-03 | 学生点击确认成绩 | `POST /me/tests/{id}/confirmation` 成功，写入确认记录与 `SCORE_CONFIRMED` 审计；重复调用幂等返回 200 且不产生重复记录 |
| AC-04 | 公示期已过 | `canConfirm=false`、`canAppeal=false`；直接调用确认/申诉返回 `409 PUBLICITY_WINDOW_CLOSED` |
| AC-05 | 已确认后提交申诉（仍在公示期内） | 允许提交，申诉创建成功，确认记录保留 |
| AC-06 | 申诉理由为空、少于 10 字或超过 500 字 | 400 校验失败，不落库、不写审计/通知 |
| AC-07 | 同一成绩版本重复提交申诉或撤回后再次提交 | 返回 `409 APPEAL_ALREADY_EXISTS`；唯一约束保证数据库仅一条 |
| AC-08 | 学生访问/操作他人成绩或申诉 | 返回 404，不泄露记录是否存在；不能查看他人申诉 |
| AC-09 | 学生撤回 PENDING 申诉 | 状态变为 `WITHDRAWN`，写审计；撤回后不能重复提交，不能再次撤回（409） |
| AC-10 | 教师在批次工作台查看申诉 | 仅返回有权限班级的申诉；可按状态、学生姓名/学号筛选；未授权教师访问他班批次返回 403 |
| AC-11 | 教师驳回申诉 | 需 2–500 字意见；状态变 `REJECTED`；学生收到 `SCORE_APPEAL_REJECTED` 通知；管理员也可操作 |
| AC-12 | 教师受理申诉 | 需 2–500 字意见；成功创建 DRAFT 更正修订并返回 `revisionTestId`；申诉变 `ACCEPTED`；学生收到 `SCORE_APPEAL_ACCEPTED` 通知；教师跳转评分页 |
| AC-13 | 已存在进行中的更正修订时受理 | 返回 `409 ACTIVE_REVISION_EXISTS`，申诉保持 `PENDING`，不重复建修订 |
| AC-14 | 更正修订完成评分、复核并发布 | 旧成绩归档、新修订成为当前发布；原 `ACCEPTED` 申诉自动变 `CORRECTED` 并记录 `revision_test_id`；学生收到 `SCORE_APPEAL_CORRECTED` 通知 |
| AC-15 | 教师独立创建修订并发布时旧成绩有 `PENDING` 申诉 | 同样自动转 `CORRECTED` 并通知学生，不遗留永久待处理记录 |
| AC-16 | 未登录/角色越权访问新接口 | 未登录 401；学生访问批次申诉列表/处理接口 403；教师访问非授权班级 403/404；CSRF 缺失按现有规则拦截 |
| AC-17 | 现有功能回归 | 原成绩发布/修订/归档、免测、补测、报告、通知中心分页筛选、学生历史对比/趋势、教师批次名单/录入/导入/免测均不受影响；全量后端测试通过 |
| AC-18 | 前端测试与构建 | 新增/更新后端 `ScoreAppealIntegrationTest` 覆盖上述主链路、越权、边界；前端 `pnpm test` 与 `pnpm build` 通过；新通知类型中文标签与链接正确 |

### 2.11 实现注意事项

1. **不改既有成绩版本状态机**：`tests` 的 DRAFT/SCORED/REVIEWED/PUBLISHED/ARCHIVED、`is_current`、`current_marker`、`base_test_id` 均不修改；申诉只通过调用既有 `TestService.createRevision` 进入更正流程。
2. **避免循环依赖**：`ScoreAppealService` 可以注入 `TestService` 调 `createRevision`；`TestService.publish` 内不要注入 `ScoreAppealService`，改为直接注入 `ScoreAppealMapper`（与已有 `NotificationService`/`AuditService`）完成发布后的申诉办结。或在独立无环 helper 中实现，Spring Boot 3 默认禁止循环依赖。
3. **事务与并发**：提交申诉、撤回、驳回、受理均为 `@Transactional`；申诉状态更新用条件更新 `WHERE status = 'PENDING'`，受影响行数 0 时返回 409；确认接口用唯一键 + 捕获 `DuplicateKeyException` 或先查后插并幂等返回；所有资源归属校验放在服务层而非仅前端。
4. **时间口径**：沿用项目 `LocalDateTime.now()` 与服务器时区；公示期截止时间由后端计算返回，前端不得自行按浏览器时钟重新计算或写死 7 天；测试通过 JDBC 修改 `tests.published_at` 模拟过期，避免修改系统时间。
5. **通知纪律**：所有新通知调用 `NotificationService.notify/notifyClassTeachers`，保持“通知失败不影响主业务”；不要绕开 `ALLOWED_TYPES` 直接插库。
6. **DTO 范围**：只新增本需求需要的 DTO 与字段，不改动既有 `MyTestSummary`、`StudentTestDetailResponse`、`TestDetailResponse` 等既有接口返回结构，避免破坏现有前端/测试；学生公示数据走新增接口 `GET /me/score-publicity`。
7. **不要修改范围外内容**：`开题材料/`、`开题报告/`、`开题答辩PPT/` 及隐私文件禁止触碰；不覆盖并行未提交改动；不改 `VenueImage`/场馆等其他页面；不执行 `git push`/`git commit`（除非用户明确要求）。
8. **文档同步**：实现并验证后，在 `docs/api.md` 补充新接口；在 `docs/需求实现文档.md` 将 EXAM-03 状态更新为已实现并写入测试结果/已知边界；不要提前改状态。

### 2.12 2026-12-28 02:57 裁决记录（学生页“已更正”口径 A）

- **裁决**：`GET /api/v1/me/score-publicity` 保持**只读当前已发布版本**；更正修订发布后旧成绩归档，原申诉转为 `CORRECTED` 并保留在教师/管理员申诉列表与审计/通知中，学生通过 `SCORE_APPEAL_CORRECTED` 通知和“全部记录”中的新成绩查看结果。
- **实现处理**：学生端 `StudentHistory.vue` 不再渲染“已更正”申诉状态分支，也不承诺“发布后本页状态自动更新为已更正”；页面说明改为“新成绩会出现在‘全部记录’，并通过站内通知告知”。`score-appeals` 的 `CORRECTED` 状态、教师端“已更正/查看更正成绩”、通知与审计逻辑保持不变。
- **验收边界**：AC-14/AC-15 的“自动 `CORRECTED`、通知学生、新成绩成为当前发布”仍成立；**学生页展示原申诉 CORRECTED 状态**不属本轮通过范围，登记为已知口径边界。该决定不改变接口、数据库或既有状态机。

---

## 3. 实现提示词（可直接复制给执行 AI）

```text
请实现学生体测系统的 EXAM-03「成绩确认、公示与申诉」垂直功能，目标、范围、接口与验收标准以 docs/EXAM-03_成绩确认公示与申诉_需求与实现提示词.md 为准。请先阅读该文档、项目 AGENTS.md 及 docs/guides/ 下开发提示词/任务指导书/实现文件，按项目既有风格实现并验证。

一、实现范围
1. 数据库：新增 backend/src/main/resources/db/migration/V18__score_publicity_appeals.sql，创建 score_confirmations、score_appeals 两张表，并扩展 notifications 的 chk_notifications_type CHECK 约束（加入 SCORE_APPEAL_SUBMITTED、SCORE_APPEAL_ACCEPTED、SCORE_APPEAL_REJECTED、SCORE_APPEAL_CORRECTED）。不修改 V1~V17 历史迁移，不破坏现有数据。
2. 后端：
   - 新增 ScoreConfirmation、ScoreAppeal 领域对象与 MyBatis Mapper（按现有 Mapper 风格），新增 DTO：ScorePublicityView、ScoreAppealView、ScoreAppealStaffView、ScoreAppealCreateRequest、ScoreAppealResolveRequest 等。
   - 新增 ScorePublicityService / ScoreAppealService；配置项 healthcheck.score-publicity.window-days 默认 7（1~30 校验）。
   - 学生接口放在 @RequestMapping("/api/v1/me") 且仅 STUDENT：
     GET /score-publicity
     POST /tests/{id}/confirmation
     POST /tests/{id}/appeals（body {reason}，10~500 字）
     POST /score-appeals/{id}/withdraw
   - 教师/管理员接口放在 @RequestMapping("/api/v1") 且 TEACHER/ADMIN：
     GET /batches/{batchId}/score-appeals?status=&keyword=
     POST /score-appeals/{id}/reject（body {note}，2~500 字）
     POST /score-appeals/{id}/accept（body {note}，2~500 字）
   - 权限：学生只能访问本人数据，越权/他人资源返回 404；教师/管理员通过 AccessService.requireStaffBatchAccess/requireStaffTestAccess 校验班级归属，未授权 403；沿用 Session + CSRF 和现有异常处理风格。
   - 业务规则：
     * 仅当前发布版本（is_current=1 且 status='PUBLISHED'）可确认/申诉；公示期从 tests.published_at 起算 window-days 天，动态计算 publicityEndsAt；过期返回 409 PUBLICITY_WINDOW_CLOSED。
     * 同一 (test_id, student_id) 仅允许一条确认（重复确认幂等）和一条申诉（重复/撤回后再提交返回 409 APPEAL_ALREADY_EXISTS）。
     * 确认不改成绩，不阻止公示期内申诉；申诉理由 10~500 字。
     * 仅 PENDING 可撤回或由教师处理；撤回 -> WITHDRAWN；驳回 -> REJECTED；受理 -> ACCEPTED，并调用现有 TestService.createRevision(testId, new RevisionRequest("成绩申诉受理：" + note 截断至 500 字)) 创建 DRAFT 更正修订，记录 revision_test_id；若已有进行中修订则返回 409 ACTIVE_REVISION_EXISTS 且申诉保持 PENDING。
     * 在 TestService.publish 发布替代旧版(oldId)的更正修订后，把旧成绩上 PENDING/ACCEPTED 的申诉更新为 CORRECTED、revision_test_id=新成绩 id、补写 resolved_at 和空 resolution_note；通过 ScoreAppealMapper + NotificationService + AuditService 实现，不要在 TestService 注入 ScoreAppealService，避免循环依赖。
     * 通知类型：学生提交 -> notifyClassTeachers(SCORE_APPEAL_SUBMITTED, 链接 /teacher/batches/{batchId}?tab=appeals)；受理 -> 学生 SCORE_APPEAL_ACCEPTED；驳回 -> 学生 SCORE_APPEAL_REJECTED；更正发布 -> 学生 SCORE_APPEAL_CORRECTED；学生端通知链接统一 /student/history?tab=appeals。同步更新 NotificationService 常量和 ALLOWED_TYPES。
     * 审计动作：SCORE_CONFIRMED、SCORE_APPEAL_SUBMITTED、SCORE_APPEAL_WITHDRAWN、SCORE_APPEAL_ACCEPTED、SCORE_APPEAL_REJECTED、SCORE_APPEAL_CORRECTED，沿用 AuditService.log。
   - 不改既有 TestDetailResponse、StudentTestDetailResponse、MyTestSummary 等既有接口字段结构；不绕过既有成绩发布/更正修订状态机。
3. 前端：
   - 更新 frontend/src/api/notification.ts：NotificationItem.type 联合类型与 NOTIFICATION_TYPE_LABELS 增加四个新类型中文名（成绩申诉/申诉受理/申诉驳回/成绩更正）。
   - frontend/src/api/student.ts 增加 listMyScorePublicity、confirmMyScore、submitScoreAppeal、withdrawScoreAppeal；frontend/src/api/teacher.ts 增加 listBatchScoreAppeals、rejectScoreAppeal、acceptScoreAppeal；类型加在 frontend/src/api/types.ts。
   - frontend/src/views/student/StudentHistory.vue 新增页签“成绩确认与申诉”（name="appeals"），支持 ?tab=appeals 直达；展示本人当前发布成绩、公示截止时间、状态、确认/申请复核/撤回操作；申请复核弹窗 textarea 10~500 字带计数；确认与撤回二次确认；不改变现有成绩对比/趋势/全部记录/详情抽屉逻辑。
   - frontend/src/views/teacher/TeacherBatch.vue 新增页签“成绩申诉”（name="appeals"），支持 ?tab=appeals，更新 activeTab 初始化与 onTabChange 白名单；支持状态/关键词筛选；表格展示学生、成绩、理由、状态、时间、处理意见；PENDING 行提供“驳回”和“受理更正”弹窗（意见 2~500 字必填；受理成功跳 /teacher/tests/{revisionTestId}），ACCEPTED 行提供“去处理修订”，其他只读。
   - 视觉使用现有 CSS 令牌、hc-card、StatusTag、Element Plus，不新增依赖，不用渐变/毛玻璃/emoji，窄屏不溢出。
4. 测试与验证：
   - 后端新增 backend/src/test/java/com/healthcheck/ScoreAppealIntegrationTest.java（参考 NotificationImportExportIntegrationTest 的 @SpringBootTest + MockMvc + CSRF + Flyway 清理迁移模式），覆盖 AC-01~AC-16：确认幂等、公示期过期（用 JdbcTemplate 修改 tests.published_at 模拟）、申诉字数校验、重复申诉/撤回、越权 404/403、教师列表、驳回、受理创建修订并跳转、已有修订冲突 409、发布更正后自动 CORRECTED、通知类型与链接、审计动作。
   - 前端更新/新增测试：StudentHistory.test.ts 补 useRoute mock 与新页签交互；新增或更新 TeacherBatch 申诉页签测试；更新通知类型标签相关测试。
   - 运行后端 mvn test 与前端 pnpm test、pnpm build（按项目实际脚本/工作目录），确保全部通过且无回归。若测试需要外部 MySQL/环境不可用，明确说明并只完成可运行部分的验证，不伪造通过结果。

二、严格边界
- 不改后端既有 API 路径/返回结构、既有状态机、既有通知读取逻辑与其他页面。
- 不实现附件上传、公共成绩公示榜/导出、缓测补测、毕业综合成绩、隐私合规等非本轮功能。
- 不修改开题材料/开题报告/开题答辩PPT 与本地隐私文件，不覆盖并行未提交改动，不执行 git commit/push，除非用户明确要求。
- 不新增依赖，不重构无关代码；完成后仅按上面注意项同步 docs/api.md 与 docs/需求实现文档.md 的 EXAM-03 状态，并给出变更清单与测试结果。
```

---

## 4. 参考资料

1. 教育部《学生体质健康监测评价办法》（山东财经大学体育学院转载）：https://sports.sdufe.edu.cn/info/1102/3875.htm
2. 《中华人民共和国个人信息保护法》（中国人大网）：http://www.npc.gov.cn/c2/c30834/202108/t20210820_313088.html
3. 湖北汽车工业学院《体质健康测试工作答疑手册（学院版）》：https://jxxy.huat.edu.cn/info/1107/5689.htm
4. 丽水学院 2025-2026 学年第一学期学生体质健康测试通知：https://tougao.lsu.edu.cn/2025/0925/c106a358700/page.htm
5. 丽水学院中国青瓷学院 2025-2026 学年体测成绩公示：https://qcxy.lsu.edu.cn/2026/0922/c1587a371456/page.htm
6. 遵义医药高等专科学校《关于公示 2026 年度学生身体健康测试成绩的通知》：https://jwc.zunyiyizhuan.cn/info/1018/1861.htm
7. 步道乐跑操作手册（常州大学体育学院）：https://pe.cczu.edu.cn/_upload/article/files/60/a0/88a995c84e1cbd7ab7d14191d9b4/81b51ece-e9de-4e22-b71c-ff8722f0e7ef.pdf
8. 皖西学院《关于开展 2026 年秋学期大学生体质健康测试工作的通知》：https://www.wxc.edu.cn/2026/0920/c6a216590/page.htm
9. 太原理工大学《国家学生体质健康标准》测试问答（2026）：https://tyxy.tyut.edu.cn/info/1333/15354.htm
10. 张家口学院《乐跑 APP 操作手册学生端》：https://tyxy.zjku.edu.cn/col/1614001377001/2021/02/22/1614002976579.html
11. 山东城市建设职业学院智能学生体质健康测试系统采购需求（山东省政府采购信息公开平台）：http://sdgp.sdcz.gov.cn/sdgp2017/upload/attach/20250801143808_2000096683.pdf
12. 山东城市建设职业学院大学生体质健康提升专项行动方案：https://www.sduc.edu.cn/info/1061/14203.htm
13. 山东城市建设职业学院基础教学部专项行动方案：https://jcjx.sduc.edu.cn/info/1062/1403.htm
14. 中国矿业大学 2026-2027 年度大学生体质健康测试工作通知：https://sport.cumt.edu.cn/a2/50/c10782a696912/page.htm
15. 浙江大学学生体质健康测试常见问题与解答：http://www.tyys.zju.edu.cn/english/redir.php?catalog_id=172630&object_id=209366
16. 五邑大学 2026 年大三学生体质健康测试通知：https://www.wyu.edu.cn/tyb/info/1208/9244.htm
17. 《网络数据安全管理条例》（中国政府网）：https://www.gov.cn/gongbao/2024/issue_11646/202410/content_6980863.html