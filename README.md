# FitInsight · 基于大模型的学生身体素质综合提升平台

> **2026-12-29 20:50 登录首页与公开认证能力开放（V24，已实现，工作区未提交）** · 按用户确认开放登录/注册/忘记密码页与角色首页：新增 `V24__public_auth_and_roles.sql`（`users.email/phone` 唯一索引、`auth_verification_codes`、五角色 CHECK）、`GET /api/v1/auth/public-config`、`POST /api/v1/auth/register`、`POST /api/v1/auth/password-reset/request`、`POST /api/v1/auth/password-reset/confirm` 4 个匿名接口与 `VerificationCodeDeliveryService`（SMTP / 短信 HTTP 网关 / 演示日志三态）；公开注册允许学生、教师、院系教务（`ACADEMIC_AFFAIRS`）、普通用户（`GENERAL_USER`），禁止管理员，学生必填性别/年级，邮箱或手机至少一项且唯一；邮箱/短信 6 位验证码找回默认 10 分钟有效、60 秒冷却、最多 5 次尝试，重置成功递增 `credential_version` 并写 `PASSWORD_RESET_SELF` 审计。新角色 `/general`、`/academic-affairs` 仅开放首页、个人中心与通知；管理员重置密码与强制首次改密（SEC-01c）保持不变。**实跑**：`health_check_test` 迁移至 V24；与并行页面优化合并工作区后端 **29 类 225 项**、前端 **51 文件 360 项**全部通过，`typecheck`/`build` 通过；未联调真实 SMTP/短信网关，未做完整浏览器 E2E，未提交未推送。详见 [需求实现文档](docs/需求实现文档.md) 顶部条目、[API §1.2](docs/api.md)、[开发进度](docs/progress.md) 与 [测试记录](docs/test-record.md) 末节。

> **2026-12-29 19:43 · 场所分页去重与高德异常降级全量回归**　冻结基于 `72146ac` 加当前未提交工作区。Flyway V23，43 张业务表，GB_2014 v1 共 8 分组、1004 条规则。后端 25 类 216 项、前端 48 文件 325 项全部通过，类型检查和生产构建成功。 按 POI ID 去重后分页，高德异常时区分缓存可用和无匹配缓存。[测试记录](docs/test-record.md) · [证据清单](docs/evidence/freeze-boundary-1229/manifest.sha256)。下文旧数字按历史时点阅读。

> **2026-12-29 11:41 · 附近运动场所分页、滚动稳定性及登录页布局全量回归**　冻结基于 `72146ac` 加当前未提交工作区。Flyway V23，43 张业务表，GB_2014 v1 共 8 分组、1004 条规则。后端 25 类 216 项、前端 48 文件 324 项全部通过，类型检查和构建成功。 高德返回当页数量时按窗口分页，未确认的总数显示“至少”。[测试记录](docs/test-record.md) · [证据校验](docs/evidence/freeze-venue-1229/manifest.sha256)。下文旧基线按历史时点阅读。

> **2026-12-29 01:07 · FR-06 R02/A17 与 SEC-01c 全量回归冻结**　基于 `c1b0359` 加当前未提交工作区。Flyway V23，43 张业务表（不含迁移历史表），GB_2014 v1 共 8 分组、1004 条规则。后端 24 类 215 项通过，前端 48 文件 322 项通过，类型检查和构建成功。此前各节的数字保留为历史记录。 [回归记录](docs/test-record.md) · [证据清单](docs/evidence/freeze-20261229-0107/manifest.sha256)。本次沿用此前浏览器证据，未重跑性能基准。真实读屏、打印与真机仍待验证，RES-01/02 暂缓。

面向高校体育测试场景的前后端分离系统：让每一项体测得分都能查到依据，让学生读懂自己的体测报告，并在体测之后获得可执行、可解释、可回溯的体质提升支持。系统固定采用 **Spring Boot 3 + Vue 3 + MySQL 8**，覆盖角色权限、班级与规则治理、CSV 预检导入、可配置评分、报告生成与校验、复核发布、更正修订、免测审核、补测与班级统计；并通过默认关闭的 **综合提升平台（growth 模块）** 扩展多维度体质画像、目标成绩模拟、个性化训练计划、RPE 打卡与安全暂停、饮食营养参考（校内食堂 / 校外就餐 / 自由查询）、周报与复测对照。

> **待开发与未完成功能交接入口（2026-12-28 03:15 快照）**：见 [docs/待开发与未完成功能/README.md](docs/待开发与未完成功能/README.md)。该文件夹汇总全部待开发/未完成/待决策事项、下一步提示词、当前已完成基线、源码与证据索引。
>
> **最新需求分析交接入口（2026-12-28 03:27，commit `8e9c10e` 后）**：见 [docs/需求分析交接文档.md](docs/需求分析交接文档.md)。该文件汇总当前提交/工作区状态、需求分析结论、待签字决策、下一步建议与可直接复制的 AI 启动提示词；`8e9c10e` 已包含 V18～V21、EXAM-03、FR-07、FR-08 等，前文标注“未提交”的快照为当时时点。

> 所有姓名、账号、成绩、训练模板、菜品与 DEMO 规则均为虚构演示数据；DEMO 规则永久标记“模拟数据”，不能作为正式评分标准。系统仅用于体测反馈与一般性运动/饮食参考，不提供疾病诊断、医疗处方、极端减重或自动加量。
>
> **2026-12-27 23:03 工作区回归基线（Asia/Shanghai）** · 以 `af4d99a` 加未提交源码为准。Flyway V14、39 张业务表、GB_2014 v1 共 8 组 1004 条。后端 17 类 155 项、前端 35 文件 162 项全部通过，类型检查及生产构建通过。 [测试记录 §56](docs/test-record.md) · [开发进度 §79](docs/progress.md)
> 本轮修复跨标签页旧请求影响新登录和扩展报告冲突提示。登录后仅恢复角色主区域及公共通知页，管理员直接访问教学视角权限不变。H-04c 已提交，RES-01/02 已完成 v2 材料准备，人工验收暂缓。浏览器 E2E、性能及真实模型均未重跑。下文早期冻结数字和待办按各自记录时间理解。
> **2026-12-27 23:58 个人中心增量（初始验收，未提交）** · 新增 `/account` 个人中心与账户自助改密（显示名/密码，BCrypt + 审计，成功后退出重新登录）；初始验收时后端 18 类 166 项、前端 37 文件 180 项通过（含并行通知未提交接口/测试改动；详见[开发进度 §80](docs/progress.md)、[测试记录 §57](docs/test-record.md)）。**00:10 后并行增量**：V15 凭据版本使改密后其他旧会话下一次请求失效、V16 公告管理、账户下拉菜单/切换账号、班级成员导入等；账户定向复验 8/8 后端 + 5 文件 41 项前端通过；当前全量基线以最新完整运行为准。管理员重置密码、忘记密码、强制首次改密、MFA、登录限流/锁定仍待生产前补齐。
> **2026-12-28 00:25 回归快照（含并行增量）** · 班级成员名单 CSV 两阶段导入已实现（仅管理员、仅已有启用学生、≤500 行、逐行错误、`CLASS_MEMBER_IMPORT` 审计；见[开发进度「本会话任务记录」](docs/progress.md)、[测试记录「本会话任务记录」](docs/test-record.md)）；本快照后端 19 个测试类 170 项、前端 40 文件 196 项全部通过（00:22/00:25 本机实跑；后续 00:45 并行基线更新为 19 类 172 项/40 文件 197 项，仍非最终冻结基线）。任务包3 E2E 在等待并行占用后于 00:46 复跑 `fullchain_auth_flow` 61/61；并行 `lead-stageD-pages` 00:45 61/61 覆盖 GB 等入口。
> **2026-12-28 00:40 全链路验证快照（lead，非最终冻结）** · 隔离库/端口下核心 C 链通过：`browser_flow` 25/25、`growth_flow` 19/19、`aud_flow` 退出 0、`aud03_local` 4/4、`analytics_flow` 10/10；阶段 D `fullchain_auth_flow` 60 PASS/1 FAIL（Z-02 为并行改写 ui-audit 的假失败）、`full_chain_audit` 16 PASS/3 FAIL（P0-05/P1-03b/P1-06 待复核）。阶段 A 快照为后端 18 类 170 项、前端 40 文件 196 项；并行 V17/通知删除/公告后续项仍在进行，最新记录见[开发进度 §86](docs/progress.md) 及后续。证据与边界见[全链路快照报告](docs/evidence/full-chain-20261227/lead-fullchain-report.md)、[开发进度 §87](docs/progress.md)、[测试记录 §63](docs/test-record.md)。
> **2026-12-28 00:57 V17 工作区复跑（lead，非最终冻结）** · 并行提交 `ad278a5`/`53bf4d4`（V17 教师事件通知）后，在隔离库/端口复跑：后端 **19 类 172 项**、前端 **40 文件 197 项**全部通过（typecheck/build 通过）；核心 C 全通过：`browser_flow` 25/25、`growth_flow` 19/19、`aud_flow` 退出 0（25.172 s）、`aud03_local` 4/4（8.199 s）、`analytics_flow` 10/10；阶段 D 团队 `fullchain_auth_flow` 61/61、`fullchain_pages_flow` 61/61、角色全路由套件通过。仍有 P1-03b/P1-06 原脚本复核、真实模型/性能/打印/读屏/RES 人工/决策门控待办；`browser_flow.mjs` 审计页分页适配待审查。见[开发进度 §92](docs/progress.md)、[测试记录 §66](docs/test-record.md)、[全链路快照报告](docs/evidence/full-chain-20261227/lead-fullchain-report.md)。

> **2026-12-28 02:46 EXAM-03 成绩确认、公示与申诉（V18，未提交）** · 新增 `V18`（`score_confirmations`/`score_appeals` 两表与 4 类 `SCORE_APPEAL_*` 通知 CHECK）；学生 `GET /me/score-publicity`、确认、申诉、撤回；教师/管理员批次申诉列表、驳回、受理创建 DRAFT 更正修订；更正修订发布后旧成绩申诉自动 `CORRECTED`；公示期默认 7 天可配置（1～30）。当前后端 **20 类 185 项**、前端 **43 文件 242 项**全部通过，typecheck/build 通过；`ScoreAppealIntegrationTest` 13 项、EXAM-03 定向前端 4 文件 34 项；详见[开发进度 §99](docs/progress.md)、[测试记录 §70](docs/test-record.md)、[API §16](docs/api.md)、[需求实现文档](docs/需求实现文档.md)与 [EXAM-03 需求与实现提示词](docs/EXAM-03_成绩确认公示与申诉_需求与实现提示词.md)。未实现附件上传、公共公示榜/导出、缓测补测、毕业综合成绩；未运行完整浏览器 E2E/性能/真实模型。

> **2026-12-28 03:06 FR-08 体测组织进度与教师工作量（只读，未提交）** · 新增管理员 `GET /api/v1/analytics/admin/teacher-workload`（`TeacherWorkloadService`、`AdminTeacherWorkloadResponse`，复用 `BatchService.stats` 与 `AnalyticsResponse.Rate`）；`/admin/overview` 新增独立区块、学期筛选、教师工作量表及批次负责教师/进度列，保留既有 CSV 导出；`/admin/overview` 别名补充“进度、体测进度、教师工作量、工作量统计、教师统计”。当前后端 **23 类 198 项**、前端 **44 文件 253 项**全部通过，typecheck/build 通过；无头浏览器 1440/390 共 19 项通过（工作量/批次/免测接口为路由 mock）。未新增迁移/依赖，不做教师排名、学生个人明细或工作量导出。未运行完整浏览器 E2E、真实模型或 FR-08 独立性能基准。详见[开发进度 §103](docs/progress.md)、[测试记录 §73](docs/test-record.md)、[API §17](docs/api.md)。

> **2026-12-28 14:28 简洁留白风 UI 重构 + 侧边栏分组折叠 + 深浅色主题（未提交）** · 侧栏改为浅灰白 `#F8F9F9` + 1px 边框，菜单采用 `MenuSection[]` 分段（顶层入口 / 可折叠分组 / 子项竖线引导 / 激活整行胶囊），管理端 15、学生端 12、教师端 6 项菜单完整保留；分组首屏按路由展开、路由切换自动展开、收起态圆点、按角色 localStorage 持久化、桌面折叠为图标+tooltip、移动端抽屉同样生效。主题支持跟随系统/浅色/深色（`useTheme` + `hc.theme` + 首帧内联脚本 + 顶栏 32×32 切换按钮，位于铃铛左侧），`main.css` 的 `:root`/`html.dark` 统一令牌并同步 Element Plus 变量、`--chart-*` 图表主题、`AppLogo` 动态明暗；圆角分级 8/10/12/999px。验证：前端 **46 文件 273 项**、typecheck、build 全部通过；无头 Edge 14 张截图覆盖浅/深色、分组折叠、桌面折叠、移动端、刷新无闪烁、系统模式监听、深色表格/弹窗/通知/图表/图片占位与 0 硬编码颜色（2 个主题色常量除外）。详见[开发进度 §108](docs/progress.md)、[测试记录 §78](docs/test-record.md)、[UI 需求文档](docs/UI简洁风与深浅色主题需求文档.md)与[证据](docs/evidence/ui-theme-20261228/README.md)。未改路由/接口/业务逻辑/权限/校验，未提交、未推送。

> **2026-12-28 15:07 项目字典 UI 复查修复（未提交）** · `/admin/items`：搜索 placeholder 缩短并自适应宽度（原 20 字在 1440/390 均截断）；1440 表格 10 列收至 1118px 消除 2px 横向滚动与固定操作列 2px 重叠；1366/1280 收起「标准来源 / 说明」为 8 列并提示见详情，消除固定操作列遮挡；≤1180 改为完整字段卡片列表（390 下原表格 1120px 挤入 324px、操作列盖住项目名称）；卡片操作按钮 62×36px；单位徽章改胶囊。共享 `PageHeader` 的 `title-right` 移出 `<h1>`，项目字典/评分规则页 h1 仅标题文本、视觉不变。验证：前端 **46 文件 275 项**、typecheck、build 全部通过；无头 Edge 覆盖 1440/1366/1280/1180/1024/900/768/390、搜索、卡片详情/编辑、暗色与 `/admin/rules` 回归，0 溢出/0 白块/0 JS 异常。详见[开发进度 §109](docs/progress.md)、[测试记录 §79](docs/test-record.md)、[证据](docs/evidence/admin-items-ui-20261228/README.md)。未改接口/业务/路由/校验，未提交、未推送。

> **2026-12-28 15:40 项目字典表格横向滚动与完整字段展示（未提交，取代 15:07 的隐藏列方案）** · `/admin/items` 桌面端始终渲染全部 10 列（编码 150 / 名称 130 / 单位精度 112 / 方向 96 / 人群 140 / 分类 90 / 来源 240 / 说明 300 / 状态 96 / 操作 120，合计 1474px），长文本完整换行、不使用省略号或 tooltip 截断；`.table-shell` 作为横向滚动容器，提供 10px 原生滚动条（可拖动）、Shift+滚轮横移（普通纵向滚轮不拦截）、触控板横向滑动、容器聚焦后 ←/→ 横移 120px、`role=region`/`tabindex=0` 与 focus-ring；溢出时显示左右箭头提示，`ResizeObserver` + resize 动态检测；操作列 `fixed="right"` 相对外层吸右，surface 背景 + 1px 分隔线 + 轻阴影（末端/无溢出弱化），深色无白底；1920 下仅本页加宽至 1600 实现无溢出、无提示（其余页面仍 1280）；≤1180 保留卡片列表。验证：前端 **46 文件 294 项**、typecheck、build 全部通过；无头 Edge（关闭隐藏滚动条）覆盖 1920/1440/1366/1280/1181/1180/1024/768/390、拖动/Shift+滚轮/横向滚轮/方向键、固定列、溢出提示动态切换、深浅色滚动条（`#C9D2CF`/`#39413E`）、搜索/分页/新建/编辑/详情/口径弹窗与空态，0 页面横向溢出/0 JS 异常。详见[开发进度 §111](docs/progress.md)、[测试记录 §80](docs/test-record.md)、[需求文档](docs/项目字典表格横向滚动需求文档.md)与[证据](docs/evidence/admin-items-scroll-20261228/README.md)。未改后端/接口/路由/其他页面，未提交、未推送。

> **2026-12-28 21:36 SEC-01c 管理员重置密码 + 强制首次改密（V23，未提交）** · 管理员在“账号管理”重置除自己外的启用账号，返回一次性 16 位强随机临时密码（仅存 BCrypt、不落审计/日志、不支持再次查询）；目标旧密码/旧会话立即失效，首次登录被 `PASSWORD_CHANGE_REQUIRED` 门禁限制为仅可访问 `GET /me`、`GET /auth/csrf`、`PUT /me/password`、`DELETE /sessions/current`，改密成功后退出重登并恢复业务访问；前端 `AdminUsers` 一次性临时密码弹窗（复制/关闭或卸载清空）、`LoginView`/路由守卫强制 `/account`（除 `/account` 外全部重定向）、`AccountCenter` 强制改密态（锁定账号安全）、`/forgot-password` 与 FAQ/安全提示更新为“联系登记核验 → 管理员重置发放临时密码 → 首次登录后须先修改密码”。**实跑**：后端定向 11/11、全量 **24 类 215 项**、`package` 成功；前端定向 66/66、全量 **48 文件 316 项**、typecheck/build 通过；V23 在独立 `health_check_test` clean+migrate 通过。未实现公开注册、短信/邮箱自助找回、密码过期、MFA、登录限流/锁定；未运行完整浏览器 E2E/真实模型/性能。详见[开发进度 §125](docs/progress.md)、[测试记录 §82](docs/test-record.md)、[API §1.1/§2](docs/api.md)、[SEC-01c 需求分析与实现文档](docs/SEC-01c_忘记密码与管理员重置密码闭环_需求分析与实现文档.md)。未提交、未推送。

## 功能概览

- **五类角色与权限边界**（V24 起）：学生仅见本人当前已发布数据；教师仅访问已授权班级；管理员维护账号、班级归属、教师授权、项目字典与评分规则版本；院系教务（`ACADEMIC_AFFAIRS`）与普通用户（`GENERAL_USER`）当前仅开放各自首页、个人中心与站内通知，不访问体测/班级/成绩/统计业务。账号列表支持服务端分页、五角色筛选与账号/姓名检索。登录页开放自助注册、邮箱/短信验证码找回入口；未登录 401、越权 403、版本冲突 409、字段/业务校验 422，错误体统一 `{code, message, fieldErrors}`。
- **个人中心与账户自助改密**：顶栏账户菜单（个人中心 / 切换账号 / 退出登录）进入 `/account`；可修改显示名（去首尾空格后 1～50 字符，保存后顶栏即时同步）与当前登录密码（8～72 位、两次确认、BCrypt 写库；成功后退出并重新登录）；改密通过 `V15` `credential_version` 使该账号其他旧会话在下一次请求失效（401 `SESSION_REVOKED`），当前会话走退出流程；写入 `USER_DISPLAY_NAME_UPDATE` / `USER_PASSWORD_CHANGE` 审计；**管理员重置密码与强制首次改密已于 2026-12-28 实现（SEC-01c，V23）**：管理员可在“账号管理”重置除自己外的启用账号，系统返回一次性 16 位临时密码，目标账号首次登录只可在 `/account` 改密后重新登录，旧密码/旧会话失效，写 `USER_PASSWORD_RESET` 审计（不发生站内通知）；**公开自助注册、邮箱/短信验证码自助找回与普通用户/院系教务角色已于 2026-12-29 实现（V24）**，公开注册账号自带邮箱或手机号可用于自助找回，管理员新建账号仍由管理员重置或线下核验；密码过期、MFA、登录限流/锁定仍未实现。详见 `docs/progress.md` §125 与末节、`docs/api.md` §1.1/§1.2/§2。
- **全局功能搜索（FR-07，Ctrl/Cmd+K）**：顶栏常驻“搜索功能”入口，所有已登录角色可用；`Ctrl+K` / `Cmd+K` 打开、`Esc` 关闭、方向键选择、`Enter` 跳转，打开后输入框自动聚焦；索引仅来自前端路由元数据与集中维护的中文别名，按当前角色 `meta.roles` 过滤，排除 public 与动态路由、保留通知中心/个人中心等静态公共页；仅搜索功能/页面，不查询学生、成绩、账号、日志或 AI 内容；390px 保留可点击入口且无横向溢出；不新增后端接口、数据表或权限模型。
- **成绩确认、公示与申诉（EXAM-03，V18）**：学生 `/student/history?tab=appeals` 查看本人当前发布成绩、公示截止与确认/申诉状态；公示期默认 7 天可配置，期内可确认（幂等、不改分）并提交一次 10～500 字申诉、PENDING 可撤回；教师/管理员在 `/teacher/batches/{id}?tab=appeals` 按状态/关键词查看申诉，驳回或受理（意见 2～500 字）；受理调用既有更正修订链生成 DRAFT 修订并跳转评分页，更正发布后旧成绩 PENDING/ACCEPTED 申诉自动 `CORRECTED`；写 6 类审计并发送 4 类站内通知。仅站内、仅本人/授权班级；不含附件上传、公共公示榜/导出、缓测补测、毕业综合成绩。
- **体测组织进度与教师工作量（FR-08，只读）**：管理员 `/admin/overview` 在免测总览之前查看按学期汇总的教师账号数、批次、覆盖班级、应测、已测（已发布）、待补测与完成率；教师工作量表展示负责批次、覆盖班级、人数与完成率、授权班级、停用状态；同一学期筛选同步过滤下方批次列表，并新增负责教师、应测、已测/已发布、待补测、完成率列。负责批次按 `batches.created_by` 归属，管理员创建的批次只计全校汇总；人数复用 `BatchService.stats`，按批次累计；`expectedCount=0` 显示“—”。仅聚合计数，不展示学生个人明细，不做教师排名/绩效结论，不提供工作量导出。
- **APP-01 一期 · 校内学生小程序打卡（`mobile/`，uni-app + Vue 3 + TypeScript + Pinia）**：提供学生登录（无注册入口）、强制改密、训练授权、当前计划/日历、打卡（DONE/PARTIAL/SKIPPED/ABORTED、时长/RPE/不适/原因、幂等与 409 版本冲突）、打卡记录、我的与退出；通过独立 `/api/v1/app/**` Bearer Token 链（V26 `app_refresh_tokens`）访问，复用既有训练计划/打卡服务，与 PC 端数据一致；H5 为 8 页面移动布局，另支持微信小程序构建。仅一期校内学生范围，普通用户二期、独立 `app_users`、教师/管理端小程序、微信/短信/邮箱验证码登录未实现。详见 `mobile/README.md`、`docs/api.md` §18 与 `docs/progress.md` APP-01 节。
- **体测主流程**：教师创建批次（锁定规则版本）→ 逐条录入或 CSV 预检/确认导入 → 评分 → 生成并预览报告 → 复核 → 发布 → 更正修订（新修订发布前学生仍看旧版，旧版归档可追溯）。
- **CSV 预检**：按物理行号列出错误；单位不符（如 `m` 代替 `cm`）禁止静默换算；同一学生同一项目重复时返回全部涉及行号；预检编号归属、文件 SHA-256 摘要校验、重复提交幂等。
- **可配置评分**：规则按分组/项目/区间（左闭右开 `[lower, upper)`，无上界为空）配置；DEMO 示例 `8.0 s + 205 cm = 86.0`、`7.9 s + 205 cm = 90.0`；缺项不得用 0 分代替；正式规则支持派生指标、加分、封顶与等级。
- **规则治理**：发布前校验区间连续性、重叠/空档、权重按项目去重求和为 `1.0000`、每段样例命中；启用后只读，修订必须复制为新版本。
- **报告与模型适配**：统一报告接口，支持固定模板与 OpenAI 兼容模型适配器；默认关闭外部调用（`MODEL_EXTERNAL_ENABLED=false`）；支持**模型路由**：主模型调用失败（余额不足 HTTP 402 / 超时 / 网络异常 / 空响应）时自动按序切换备用模型（默认智谱 `glm-5.3-flash`，密钥取自环境变量 `ZAI_API_KEY`），全部失败才回退模板并记录原因；支持**手动热切换**（管理端「模型接入与切换控制台」的成长模型路由可选择自动或已配置模型，仅管理员可切换、学生与教师只读，立即生效、无需重启；手动指定某模型时仅用该模型、不自动切换备用；状态仅存内存，重启恢复自动路由）。模型超时、非 JSON、未知事实、排序错误或摘要含数字时自动回退模板并记录原因。输入只含项目编码、得分、可比变化与已审核建议编号，不含姓名、学号、班级等实名信息。
- **学生报告与可视化**：单项原始值、规则区间、权重、贡献分、加权算式与总分；ECharts 单项得分图；历史对比与趋势仅纳入分组、项目定义、规则版本相同的可比记录。
- **统计分析与可视化（FR-06 阶段 0/1 + 阶段 2 核心）**：教师端新增班级/批次分析看板（`/teacher/batches/:id/analytics`），由服务端聚合当前发布版，展示应测/已测/免测/待补测、完成率、及格率/优秀率（仅规则配置等级时）、等级构成、总分数段、单项得分≥60 比例与数据质量；`validPublished<5` 时整块抑制，不返回个人排名/明细。学生端新增基于 `levelInfo` 的总分等级带、单项图原始值/权重/贡献/区间 tooltip、缺测不补 0、同版本趋势参考线；`EChart.vue` 支持短/长描述、可展开数据表回退与逐图 PNG 导出。管理员端新增 `/admin/analytics` 全局分析页（规则版本/学期/班级/维度筛选、KPI、等级构成、分数段、单项率、分组比较、规则版本覆盖、模型/数据质量、CSV 导出与浏览器打印）；教师分析页也支持 CSV 导出、PNG 与打印；管理员/教师统计访问写入审计日志。管理员聚合接口 `GET /analytics/admin/overview` 已提供。5,000 人/10,000 条性能基准：冻结提交 `bcbde21` 证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；未更新落盘报告），12-26 01:25 落盘报告最差 p95 329.9 ms 为历史值（目标 ≤1,000 ms，证据 `docs/evidence/fr06/analytics-perf-5000.{md,json}`）；post-freeze 02:21 重跑 469.009 ms 未提交、待 H-04c 复核，不属冻结基线。小样本审计规程的校方确认、A17 物理打印/真实读屏/灰度/键盘全程等仍未闭环，不宣称 A16/A17 全部完成。完整 `browser_flow.mjs` 25 步已于 2026-12-27 02:04 通过（仅传统主链路，未新增 V14/GB 新入口断言）；ECharts 已按 R10 按需引入。
- **综合提升平台（growth 模块，`GROWTH_ENABLED` 默认 `false`）**：分用途授权与撤回；五维体质画像（缺证据显示「未测」）与不写回成绩的目标模拟；受时间/场地/器材约束的训练计划预览与确认（模板需教师审核，同周唯一生效版本）；打卡与 RPE 决策（不适立即暂停、恢复需教师确认、不自动加量）；**饮食营养参考**（`/student/growth/meals`，不再只服务中心食堂）：营养数据三层取数——菜品档案（每份）→ 后台 `food_library` 食物营养库（每 100 克按份量折算）→ 大模型估算（仅未收录且外部模型启用时），代码内不写死食物表；页面按场景切换「**外出就餐（默认）** / 自由查询 / 食堂选餐（可选）」：外出就餐可从后台启用的食物库搜索/按类别筛选，点选校外餐馆、外卖、宿舍自选食物并按常见份量或自定义克数实时合计能量/蛋白质/脂肪/碳水/钠，勾选忌口过敏原仅做本地命中提醒，组合不保存；自由查询支持最多 8 项带份量输入并显示过敏原列；食堂选餐保留按预算与忌口筛选、锁定两道换一道；管理端「食物营养库」（`/admin/growth/foods`）支持手动新增/编辑/停用与**大模型检索营养草稿**（确认后入库、记录模型名，不自动入库；自 2026-12-26 起写/停用/`llm-lookup` 仅 ADMIN，教师/管理员仅可只读 GET，教师写/检索返回 403）；周报、复测对照与班级小样本抑制（<5 人隐藏），模型默认关闭并支持严格校验回退。详见 [docs/growth-baseline.md](docs/growth-baseline.md)、[docs/growth-delivery.md](docs/growth-delivery.md) 与 [docs/progress.md](docs/progress.md) 第 26～27、47 节。
- **扩展灰度开关与回退（管理端，AUD-05）**：`/admin/ext/model-console` 控制台新增「灰度开关与回退」面板：展示 `V2_REPORT_AI`（分层报告 AI 解读）、`V2_QUALITY_EVAL`（综合素质评价）、`V2_PRESCRIPTION`（FITT-VP 运动处方）、`V2_NUTRITION`（营养参考）、`V2_VENUE`（附近运动场所）5 个已知开关与「未配置（默认启用）」提示，并原样展示接口返回的全部配置行（含未知 flagKey）；支持 GLOBAL（scopeKey 固定 `*`）/CLASS（正整数班级 ID，优先于 GLOBAL）启停与说明（≤250 字），保存前二次确认、成功重载；停用 `enabled=false` 即回退纯规则、无删除接口；区分 403 权限不足、422 参数错误与网络失败重试。
- **项目字典宽表与横向滚动（`/admin/items`，UI-TABLE-SCROLL-01）**：桌面端（≥1181px）固定展示 10 列完整字段，不再按宽度隐藏列或省略长文本；标准来源、说明、适用人群等自然换行，操作列 `fixed="right"` 固定在右侧；`.table-shell` 支持拖动原生滚动条、Shift+滚轮、触控板横向滑动与 ←/→ 键，溢出时显示轻量操作提示；1920 下无溢出、无提示，≤1180 使用卡片列表；搜索、分页、新建、编辑、详情、口径弹窗与主题切换保持既有行为。
- **界面规范（简洁留白风 + 深浅色主题，2026-12-28 重构）**：浅色页面 `#F6F7F7`、白卡片、浅灰白侧栏 `#F8F9F9`、深松绿主色 `#0E5C4F`；深色页面 `#101211`、卡片 `#171A19`、侧栏 `#131615`、提亮主色 `#5FB7A5`；令牌集中在 `frontend/src/styles/main.css` 的 `:root`/`html.dark`（含 Element Plus、`--chart-*`、侧栏与菜单尺寸）；圆角按按钮/输入 8px、侧栏菜单 10px、卡片/弹窗/抽屉 12px、状态标签/徽章 999px；侧栏为分组折叠任务栏（顶层入口 + 分组 + 子项竖线引导 + 整行胶囊激活态），桌面可整体折叠为图标 + tooltip、移动端为抽屉；顶栏提供跟随系统/浅色/深色主题切换与首帧防闪脚本；图标统一 `@element-plus/icons-vue` 线性图标，无 emoji、无渐变装饰、无发光/玻璃拟态/重阴影；加载态为骨架屏；详见 [docs/UI简洁风与深浅色主题需求文档.md](docs/UI简洁风与深浅色主题需求文档.md) 与 [docs/frontend-redesign.md](docs/frontend-redesign.md)。
- **免测、补测与统计**：学生提交免测申请，教师审核，批准后计入免测人数并阻止录分/发布；关闭批次仍可创建补测；班级汇总列出应测、已测、免测、待补测人数。

## 技术栈

| 层 | 技术 |
| --- | --- |
| 后端 | Java 17、Spring Boot 3.3.5、Spring Web、Validation、Spring Security 6（会话 + HttpOnly Cookie + CSRF + BCrypt）、MyBatis 3.0.4、Flyway、MySQL 8.0、Apache Commons CSV、Maven Wrapper 3.9.9 |
| 前端 | Vue 3.5、Vite 6、TypeScript 5.6、Vue Router 4、Pinia、Axios、Element Plus、ECharts 5、Vitest + @vue/test-utils |
| 数据库 | MySQL 8.0（utf8mb4 / InnoDB），金额风格定点 `DECIMAL`，Java 计算使用 `BigDecimal` |
| 浏览器验证 | Playwright Core + 本机 Edge（无头模式） |

## 目录结构

```text
.
├── backend/                     # Spring Boot 独立 Maven 工程（含 mvnw / mvnw.cmd）
│   └── src/main/resources/db/migration/   # Flyway V1～V14：V1/V2 核心 + V3～V5 growth + V6～V10 ext/灰度/国标元数据 + V11 GB_2014 规则 + V12 菜品营养 + V13 食物营养库 + V14 站内通知
│       ├── src/main/java/com/healthcheck/growth/  # growth 模块（4 控制器、13 实体/Mapper、14 服务/纯函数）
│       └── src/main/java/com/healthcheck/ext/     # ext 模块（6 控制器：筛查/处方/分层报告与综评/营养/高德场所/模型控制台）
├── frontend/                    # Vue 3 + Vite + TS 独立工程（含 package-lock.json）
│   ├── public/examples/         # 可下载的有效/含错示例 CSV
│   └── src/views/{student,teacher,admin}/*Growth*.vue  # 综合提升 14 个页面（学生 6 / 教师 4 / 管理员 4）
├── data/demo/                   # 演示 CSV（人工演示/联调用；前端可下载示例见 frontend/public/examples/）
├── deploy/                      # Nginx 与 systemd 部署配置示例
├── docs/                        # 设计、接口、数据库、测试记录、进度、答辩步骤
│   ├── evidence/                # 浏览器验证截图（基础 28 张 + growth-*.png + analytics/ 与 fr06/ 证据与 README）
│   ├── evidence-before/         # 同一批 28 张截图的「去 AI 味」改造前存档（1440px）
│   ├── guides/                  # 原始任务资料（AI开发提示词、01/02 指导书 md+docx、build.ps1）
│   ├── 03_综合提升平台任务指导书.md / 04_综合提升平台AI提示词.md   # 增量任务依据
│   ├── 前端去AI味改造提示词.md   # 界面改造提示词与分阶段要求
│   ├── frontend-redesign.md     # 界面改造记录：令牌、六阶段结果、静态扫描、前后对照与取舍
│   ├── growth-baseline.md       # 综合提升 P0 基线核查（已有/缺失、权限矩阵、数据流、S 专项清单）
│   ├── growth-delivery.md       # 综合提升交付说明（功能/文件/表/接口/算法/启动/测试/操作/答辩/待确认）
│   ├── progress.md              # 分阶段开发记录（含实测命令与结果）
│   ├── api.md / database.md / architecture.md / deployment.md
│   ├── test-record.md / demo-script.md / report-comparison-plan.md
├── scripts/                     # 本地 MySQL、启动脚本、演示数据初始化脚本
├── tests/e2e/                   # 端到端脚本：aud_flow.mjs（5 项）、aud03_local.mjs（4 场景，本地合成模型）、analytics_flow.mjs（10 项，隔离测试库夹具）、growth_flow.mjs（13 步 19/19）、browser_flow.mjs（25 步，2026-12-27 02:04 通过）、ext_flow/ext_advanced_verify（历史）
├── .env.example                 # 环境变量声明（不含真实密钥）
└── AGENTS.md                    # 项目协作入口（原始资料位置与开发约定）
```

## 快速开始

### 1. 环境要求

- JDK 17（`JAVA_HOME` 指向 JDK 17）
- Node.js 20+（验证使用 v22.23.4）与 npm
- MySQL 8.0；Maven 无需单独安装（使用 `backend/mvnw` / `mvnw.cmd`）

### 2. 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env`（只存在于本机，已在 `.gitignore` 中忽略）：

- `DB_URL`、`DB_USER`、`DB_PASSWORD`：MySQL 8 连接；数据库需已创建 `health_check`（utf8mb4）。
- `TEST_DB_URL`、`TEST_DB_USER`、`TEST_DB_PASSWORD`：**独立测试库**（如 `health_check_test`），自动化测试会对其执行 Flyway clean + migrate，禁止指向开发库/生产库。
- `MODEL_*`：默认 `MODEL_EXTERNAL_ENABLED=false`，不发起任何外部模型请求；若启用外部模型，需同时配置 `MODEL_BASE_URL`、`MODEL_NAME`、`MODEL_API_KEY` 与 `MODEL_TIMEOUT_SECONDS`（可选 `MODEL_PROVIDER` 用于界面展示，如 `deepseek`）。备用模型通过 `MODEL_FALLBACK_1_*` 配置（`ENABLED` / `PROVIDER` / `BASE_URL` / `NAME` / `API_KEY` / `TIMEOUT_SECONDS`，默认 `zhipu` + `https://open.bigmodel.cn/api/paas/v4` + `glm-5.3-flash`，未设 `MODEL_FALLBACK_1_API_KEY` 时回退读取系统环境变量 `ZAI_API_KEY`）。启用 growth 后管理员可在「模型接入与切换控制台」的成长模型路由中手动热切换模型（自动路由 / 主模型 / 备用模型），无需重启；切换仅保存在内存，重启后端恢复自动路由。
- `GROWTH_ENABLED`：综合提升平台开关，默认 `false`；演示与答辩设为 `true`，关闭时原体测流程完全不受影响。
- 生产环境设置 `APP_DEMO_ENABLED=false`（仅关闭演示账号列表接口与登录页演示卡片，**不会禁用演示账号或阻止其密码登录**；试点/生产前须停用或改密演示账号）、`APP_COOKIE_SECURE=true`（HTTPS）。

没有可用 MySQL 时，可在 Windows 上启动项目隔离的本地实例（端口 3307，不触碰已有 3306 服务）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev-mysql.ps1
# 该实例默认应用账号 health_app / HealthCheck@2026!，请把 .env 的 DB_URL 端口改为 3307 并同步密码
```

### 3. 启动后端（默认 8080）

```bash
cd backend
./mvnw -DskipTests package
java -jar target/health-check-backend-1.0.0.jar
# 或 Windows: powershell -ExecutionPolicy Bypass -File scripts\run-backend.ps1
```

启动时 Flyway 自动在空库执行 V1～V14 共 14 个迁移（V1/V2 体测核心、V3～V5 growth、V6～V10 ext 扩展与灰度/同意 purpose/国标项目元数据、V11 GB_2014 国标规则集、V12 菜品每份营养、V13 通用食物营养库、V14 站内通知），最终为 39 张业务表（不含 `flyway_schema_history`）。后端读取根目录 `.env`（`spring.config.import`），系统环境变量优先。

> 本地验证环境说明：本机 8080 端口被其他服务占用，因此当前工作区的 `.env` 将 `SERVER_PORT` 设为 `18080`，`frontend/.env.local` 将 `VITE_PROXY_TARGET` 指向 `http://127.0.0.1:18080`。按 `.env.example` 默认 8080 部署时无需这两项覆盖。

### 4. 启动前端（5173）

```bash
cd frontend
npm ci
npm run dev
# 浏览器访问 http://127.0.0.1:5173
```

Vite 将 `/api` 原样代理到 `VITE_PROXY_TARGET`（默认 `http://127.0.0.1:8080`）。

### 5. 演示账号（虚构）

开发环境 `APP_DEMO_ENABLED=true` 时，登录页会列出可点击填入的演示账号；也可通过 `GET /api/v1/auth/demo-accounts` 获取。

| 账号 | 密码 | 角色 | 说明 |
| --- | --- | --- | --- |
| `admin` | `Demo@1234` | 管理员 | 账号、班级、项目、规则治理与审计 |
| `teacher1` | `Demo@1234` | 教师 | 王老师，已授权演示班级 |
| `teacher2` | `Demo@1234` | 教师 | 未授权任何班级，用于验证 403 |
| `student_a` | `Demo@1234` | 学生 | 学生甲，主演示学生 |
| `student_b` | `Demo@1234` | 学生 | 学生乙，越权与对比演示 |
| `student_c` | `Demo@1234` | 学生 | 学生丙，免测与待审核演示 |

> 以上为迁移脚本内置账号。执行演示初始化脚本会额外创建虚构账号 `student_d`（学生丁，同密码）；旧文档中的 `student_e` 为历史浏览器验证产物，当前开发库与演示脚本均不依赖该账号。

### 6. 初始化演示业务数据（可选，仅全新开发库）

空库迁移后仅包含账号、班级、DEMO 规则与空演示批次。若希望直接看到已发布成绩、历史对比与待审免测，可在**全新开发库**上执行：

```bash
pip install requests
python scripts/seed_demo_flow.py --base http://127.0.0.1:8080   # 本机验证用 18080
```

脚本全部通过真实接口完成：创建历史对照批次并发布学生甲 80.0 分 → 演示批次 CSV 导入并发布学生甲 86.0 分、学生乙 84.0 分 → 学生丙提交免测申请。脚本拒绝在已初始化的库上重复执行。

> 综合提升平台的演示种子（维度映射、训练模板、菜品与供应）随 Flyway `V4__growth_seed.sql` 自动写入，无需额外初始化；将 `.env` 中 `GROWTH_ENABLED=true` 并重启后端后，学生端/教师端/管理端即出现综合提升菜单。端到端脚本见 `tests/e2e/growth_flow.mjs`，演示步骤见 `docs/demo-script.md` 第 9 节。

## 核心规则摘要

- **DEMO 评分**：`50 米跑` 权重 0.40（`<8.0→90`、`[8.0,9.0)→80`、`≥9.0→70`）；`立定跳远` 权重 0.60（`<180→70`、`[180,200)→80`、`≥200→90`）。逐项保留精度，汇总后 `HALF_UP` 保留一位小数。
- **状态机**：`DRAFT → SCORED → REVIEWED → PUBLISHED`，更正创建新修订草稿，发布时旧版置为 `ARCHIVED` 并保留修订链；同一学生同一批次最多一个当前发布版（数据库生成列唯一索引 + 行锁 + `lock_version`）。
- **报告绑定修订**：`reports.test_id` 绑定具体修订；重新评分或修改录入值时旧报告置 `SUPERSEDED`；新修订不复制旧报告。
- **发布并发**：发布事务锁定该生在本批次的全部记录并校验 `expectedVersion`；两次并发发布仅一次成功，另一次返回 `409 VERSION_CONFLICT`。

## 测试与验证（2026-12-27 02:18 冻结更新）

**冻结时点（commit `bcbde21`，2026-12-27 02:18:06，Asia/Shanghai；非最终工作区冻结，post-freeze 并行改动待 H-04c）**：V14 / 39 张业务表，后端 17 类 155 项（H-01 01:25:21；H-04b 冻结前 02:14:03，46.876 s，`taskH-backend-full.log`）、前端 29 文件 124 项（H-04b 冻结前 typecheck 24.9 s / Vitest 31.4 s / build 17.0 s，`docs/regression/20261227-0214/results.txt`）全通过。完整 `browser_flow.mjs` 25/25 于 2026-12-27 02:04 通过（退出码 0；日志 `docs/evidence/browser-flow-latest.log`，已入库；仅传统主链路，未新增 V14/GB 新入口断言）。后端默认测试会重建 `health_check_test`（冻结前 H-04b 使用隔离库 `health_check_test_h01`），须先备份证据，禁止与 E2E 或性能基准并行。H-04b 未重跑外部模型、性能基准或 browser_flow；性能冻结证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；未更新落盘报告），12-26 01:25 落盘报告 329.9 ms 为历史值；post-freeze 02:21 报告 469.009 ms（含并行负载）未提交、待 H-04c 复核，不属冻结基线。**H-04c 审计（integrator，02:36）**：post-freeze 工作区前端 32 文件 138 项、typecheck/build 通过；品牌 FitInsight；新增公告弹层/约束说明弹窗；H-02 的 30 张截图与 `browser-flow-latest.log` 为更名前旧品牌、尚未重跑；性能 469.009 ms（含并行负载）待 H-04c 最终冻结，不得写成最终基线。

[测试记录](docs/test-record.md)（§43 全量回归、§46 H-02、§47 H-03 文档冻结）· [01:27 回归摘要](docs/regression/20261227-0122/results.txt) · [冻结前核对结果](docs/regression/20261227-0214/results.txt) · [五项 AUD 截图](docs/evidence/aud-e2e/README.md) · [AUD-03 本地模型审计](docs/evidence/aud03-local/README.md)

| 检查项 | 命令 | 实测结果 |
| --- | --- | --- |
| 后端全量 | `.\mvnw.cmd -B "-DargLine=-Djdk.attach.allowAttachSelf=true" test` | 17 类 155 项，0 失败、0 错误、0 跳过；H-01 01:25:21（42.921 s，`docs/regression/20261227-0122/results.txt`）；H-04b 冻结前 02:14:03（46.876 s，`taskH-backend-full.log`，隔离库 `health_check_test_h01`） |
| FR-06 性能基准（不进入默认 `mvn test`） | `cd backend && .\mvnw.cmd -B "-Dtest=AnalyticsPerformanceBenchmark" "-DargLine=-Djdk.attach.allowAttachSelf=true" "-Dperf.report=../docs/evidence/fr06/analytics-perf-5000.json" test` | 5,000 学生 / 10,000 条当前发布成绩 / 20,000 results。**冻结基线（`bcbde21`）证据：00:53 独立基准日志 worst p95 398.5 ms**（`taskF-backend-test2.log`，已入库；未更新落盘报告；`GB:GRADE` 398.5、`GB:CLASS` 364.5、教师 1,000 人大班 79.4）；**12-26 01:25 落盘报告最差 p95 329.9 ms 为历史值**（教师 1,000 人大班 115.4 ms）；目标 ≤1,000 ms 达标，未新增索引/缓存；冻结提交内历史证据 `docs/evidence/fr06/analytics-perf-5000.{md,json}`（329.9 ms）；**post-freeze 02:21 报告 worst p95 469.009 ms（含并行负载；工作区 `analytics-perf-5000.{json,md}` 已同步 469.0 ms，未提交、待 H-04c 复核），不属冻结基线、不写成最终最新实测** |
| 前端类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 退出码 0；H-01 批次 8.84 s，H-04b 冻结前 24.9 s（`docs/regression/20261227-0214/results.txt`） |
| 前端单测 | `node node_modules/vitest/vitest.mjs run` | 29 文件 124 项，0 失败；H-01 批次 10.63 s，H-04b 冻结前 31.4 s |
| 前端生产构建 | `node node_modules/vite/bin/vite.js build` | 退出码 0；H-01 批次 10.27 s，H-04b 冻结前 17.0 s（独立 outDir，未动 dist） |
| FR-06 接口实测（2026-12-26） | teacher1/admin/student_a 会话 | 教师 `/analytics/teacher/batches/4` 返回 200（**batch 4 为 GB_2014 国标演示批次**，4 名在册、1 人有效，`suppressed=true`、`levelInfo.levelsEnabled=true`）；学生详情返回 `levelInfo`；管理员 `/analytics/admin/overview` 返回 200；teacher2 访问未授权批次 403；证据 `docs/evidence/fr06/`（batch 4 响应见 `teacher-batch4-analytics.json`） |
| FR-06 浏览器定向 smoke（2026-12-26） | 无头 Edge；教师分析页/学生首页/管理员分析页 | 真实开发库：教师页小样本隐藏、无实际排名、1280/390px 无横向溢出；学生首页 DEMO 显示未配置等级；管理员页抑制态治理区/CSV 入口可见。管理员非抑制态用 6 人 GB_2014 路由拦截响应核查：5 个 PNG 按钮均下载、CSV 下载成功、数据表无姓名/学号/排名列；1280/390px 无横向溢出、无控制台错误；截图 `docs/evidence/fr06/`（`admin-analytics-1280.png` 为 mock 响应）。完整 `browser_flow.mjs` 25 步已于 2026-12-27 02:04 通过（§46） |
| 营养接口实测（2026-12-25） | 学生 `student_a` + `verify-v14.ps1` | 启用食物库 52 条；`foodText=螺蛳粉一碗、米饭一碗、番茄炒蛋 200 克` 合计 974.4 千卡 / 蛋白 29.4 g，过敏原“花生、大豆（信息不完整）/蛋类”正确返回；学生访问 `/growth/admin/foods` 403 |
| 审计修复定向 E2E（2026-12-26 20:23） | `cd tests/e2e && node aud_flow.mjs`（需前后端已启动） | **5 项全部通过**（20.9 s，15 张截图，见 `docs/test-record.md` §40）；覆盖 V2.2 录入、国标精度、模型路由只读、冲突提示、未知 API 404 |
| 本地合成模型 E2E（2026-12-26 20:31） | `cd tests/e2e && node aud03_local.mjs`（需前后端已启动） | **4 个场景全部通过**（8.5 s，4 条输出/6 条审计，模型为本机 OpenAI 兼容 Mock，未调用外部模型），见 `docs/test-record.md` §41、`docs/evidence/aud03-local/` |
| 浏览器端到端（体测，2026-12-27 02:04） | 重建 `health_check` → JDK 17 后端 Flyway → `python scripts/seed_demo_flow.py` → `cd tests/e2e && node browser_flow.mjs` | **25 个步骤全部通过**，退出码 0，无未预期控制台/页面错误；日志 `docs/evidence/browser-flow-latest.log`，截图 30 张（25 更新/2 新增/3 不变；**H-02 截图/日志为更名前旧品牌，post-freeze 未重跑，待 H-04c**），详见 `docs/test-record.md` §46 |
| FR-06 浏览器真实 E2E（2026-12-26 21:52） | 先跑 `AnalyticsIntegrationTest` 生成 `health_check_test` 夹具；隔离后端 18090 + 5173 preview（proxy 18090，CORS 只允许 5173）；`cd tests/e2e && node analytics_flow.mjs` | **10/10 全部通过**：教师 5 人可看可导出／4 人小样本抑制且导出禁用／未授权 403 错误态；管理员按班级/专业重载、CSV/PNG 真实下载；教师与管理员 390px 无横向溢出、控制台无异常；证据 `docs/evidence/analytics/`（1959 B 日志 + 9 份截图/CSV/PNG 与 `README.md`），详见 `docs/test-record.md` §42 |
| 浏览器端到端（综合提升，2026-12-26 21:55） | `cd tests/e2e && node growth_flow.mjs`（dev 后端 18080 + dev server 5173，`GROWTH_ENABLED=true`） | **13 步 19/19 项全部通过**：步骤 1/2 幂等兼容；步骤 6 覆盖外出就餐（默认，食物库检索与本地过敏原提示）、自由查询（模型路由只读、无下拉框、不保存说明）、食堂选餐（管理员先重新确认当日午餐供应，再验证锁定换一道）；截图 `docs/evidence/growth-*.png`，日志 `docs/evidence/growth-flow-latest.log` |
| 历史空库迁移到浏览器流程 | 重建 `health_check` → 启动后端 → 初始化脚本 → 浏览器流程 | 当时开发库升级至 V13（V12 菜品每份营养、V13 `food_library`）；历史空库流程见 `docs/progress.md` |
| 关闭扩展回退 | `GROWTH_ENABLED=false` 下 `ApiIntegrationTest` + `GrowthDisabledTest` | 全部通过，原 T01～T06 不受影响 |

详细实测记录、T01–T06 / A1–A12 对照、FR-06 A13–A17 状态与未验证项见 [docs/test-record.md](docs/test-record.md) 与 [docs/progress.md](docs/progress.md)（§42～§45 为功能检查、开题口径、代码影响面与第三轮文档优化记录；§47/§48 为 AUD-06 与 AUD-09 第六/七轮收口记录；§49～§51 为 2026-12-26 22:17 第八～十轮纯文档迭代，仅同步旧数字/旧 E2E 描述/交接提示词，未改代码、测试或运行态；§52 为 22:25 纯文档一致性终检，未运行任何验证；§53 为 22:39 AUD-05 管理端灰度开关入口与后端/前端复跑实测；§63 为 H-01 全量回归，§64～§65 为 RES-01/RES-02 准备，§66 为 H-02 完整浏览器回归，§67 为品牌更名 FitInsight，§68 为 H-03 文档数字/证据时点冻结）。完整 `browser_flow.mjs` 25 步已于 2026-12-27 02:04 通过（仅传统主链路，未新增 V14 通知/导入/导出/GB_2014 新入口断言）；A17 仍未做物理打印/PDF、真实屏幕阅读器、灰度、键盘全程、200%、跨浏览器与当前版本性能复测，不宣称 A17 全部验收；RES-01/RES-02 人工未完成。

### 2026-12-28 FR-08 实测增量（非历史冻结基线）

- 后端定向：`.\mvnw.cmd -q "-Dtest=TeacherWorkloadIntegrationTest" test`，**7 项通过**；后端全量：`.\mvnw.cmd -q test`，**23 个测试类、198 项，0 失败/0 错误/0 跳过**（隔离库 `health_check_test`，含既有性能基准；首次全量受并行清理目标类影响后已重跑）。
- 前端：当前环境无 npm CLI，使用项目脚本对应的 Node 入口执行 `vue-tsc --noEmit`（退出 0）、Vitest（**44 文件 253 项**通过）与 Vite build（成功）；定向覆盖 `AdminOpsOverview` 10 项、`FeatureSearch` 17 项、`analyticsApi` 4 项。
- 浏览器：无头 Edge，登录/壳层使用运行态，工作量/批次/免测接口为路由 mock；1440/390 共 **19 项通过**，390 页面/body 无横向溢出，三张表仅在 `.table-scroll` 容器内横向滚动。
- 证据：[开发进度 §103](docs/progress.md)、[测试记录 §73](docs/test-record.md)、`.runtime/fr08-backend-test.log`、`.runtime/fr08-backend-full.log`、`.runtime/fr08-verify/`。
- 未运行：完整浏览器 E2E、真实模型/外部调用、FR-08 独立性能基准、工作量 CSV/Excel 导出；未提交、未推送。

## 文档索引

- [docs/需求分析交接文档.md](docs/需求分析交接文档.md)：**AI 接续入口**：当前提交/工作区状态、已完成与未完成需求、待确认决策、下一步建议、启动提示词与文件导航（2026-12-28 03:27 快照）
- [docs/progress.md](docs/progress.md)：分阶段开发进度、实际运行命令、通过与失败项、未验证项与下一步
- [docs/fr06_execution_plan.md](docs/fr06_execution_plan.md)：FR-06 统计分析与可视化的执行计划、工作量分配、接口契约与验收映射
- [docs/需求实现文档.md](docs/需求实现文档.md)：项目级需求实现总入口（冻结时点基线、需求状态总表、AUD 新增项、待确认决策、第三轮文档优化登记与下一次接手提示词）
- [docs/功能检查与不足点清单.md](docs/功能检查与不足点清单.md)：2026-12-26 20:33 独立功能复核（逐项需求检查表、不足点、文档旧口径、待确认项）
- [docs/开题口径与剩余缺口深度调研分析.md](docs/开题口径与剩余缺口深度调研分析.md)：开题报告/PPT 与当前系统逐项口径对照、D1～D12 建议、论文/答辩统一表述、导师确认文案与第三轮文档优化落盘清单
- [docs/剩余缺口落地影响面与RES-01用例计划.md](docs/剩余缺口落地影响面与RES-01用例计划.md)：AI-04/AI-05/AUD-06/AUD-09 文件与测试改动点、V2.1 任务书依据、EXAM-01/AI-01 成本、32 例 GB_2014 用例 + 3 例补测（工作簿 35 例；人工签核 0 例，未填人工结果）
- [docs/未完成功能需求与实现路线.md](docs/未完成功能需求与实现路线.md)：整合协作团队产出的未完成功能详细验收、实现路线、优先级、旧差距校正与待确认问题（AI 接手版；旧测试数字为历史）
- [docs/FR-06_未完成功能需求与验收.md](docs/FR-06_未完成功能需求与验收.md)：FR-06 尚未完成的功能、验收与待确认事项（AI 接手版，含可复制提示词）
- [docs/FR-08_体测组织进度与教师工作量统计_需求与实现提示词.md](docs/FR-08_体测组织进度与教师工作量统计_需求与实现提示词.md)：FR-08 只读聚合的调研、接口契约、权限/口径与验收记录（2026-12-28 已实现）
- [docs/论文图形集.md](docs/论文图形集.md) / [docs/evidence/fr06/README.md](docs/evidence/fr06/README.md)：W5 论文图形清单与 FR-06 证据索引（区分真实开发库/测试库/mock）
- [docs/audit/2026-12-26-project-gaps.md](docs/audit/2026-12-26-project-gaps.md) / [docs/audit/2026-12-26-fr06-docs.md](docs/audit/2026-12-26-fr06-docs.md)：团队审计：G1–G20 现状校正与文档一致性核查
- [docs/功能实现调研与需求分析及图形可视化优化研究.md](docs/功能实现调研与需求分析及图形可视化优化研究.md) / [docs/可行性研究与同类系统功能差距分析.md](docs/可行性研究与同类系统功能差距分析.md)：历史研究报告与可行性/差距分析（旧数字与旧缺口，以本文/总览为准）
- [docs/architecture.md](docs/architecture.md)：架构、用例、权限矩阵、评分与报告流程
- [docs/database.md](docs/database.md)：数据库 ER 图与表说明
- [docs/api.md](docs/api.md)：REST 接口说明、错误码与请求示例（含 growth、FR-06 与第 14 节 ext 27 条路径速查）
- [docs/deployment.md](docs/deployment.md)：环境变量加载、本地与生产部署、Nginx/systemd 示例、模型路由与热切换边界
- [docs/test-record.md](docs/test-record.md)：T01–T06 与自动化/浏览器测试记录、FR-06 A13～A17 对照（§42）、全量回归（§43）、H-02 完整浏览器回归（§46，2026-12-27 02:04）、H-03 文档冻结记录（§47）、`analytics_flow`/`growth_flow` 证据与未验证边界
- [docs/demo-script.md](docs/demo-script.md)：答辩演示步骤（错误导入、边界评分、复核、学生查询、模型断开模板报告、更正冲突、免测、GB_2014 与饮食营养参考）
- [docs/report-comparison-plan.md](docs/report-comparison-plan.md)：模板报告 vs 模型报告人工双评方案（已更新模型状态与评阅对象，**尚未实测**）
- [docs/frontend-redesign.md](docs/frontend-redesign.md)：前端「去 AI 味 + 图标标准化」改造记录（设计令牌、阶段执行、验收清单、前后截图对照）
- [docs/前端去AI味改造提示词.md](docs/前端去AI味改造提示词.md)：界面改造的原始提示词（总控 + 阶段 1–6 + 验收清单）
- [docs/03_综合提升平台任务指导书.md](docs/03_综合提升平台任务指导书.md) / [docs/04_综合提升平台AI提示词.md](docs/04_综合提升平台AI提示词.md)：综合提升平台 P0～P7 增量任务依据（含 2026-12-25 的 P4+ 饮食营养参考与外出就餐现行口径、A11～A12、换模型接手专用提示词）
- [docs/growth-baseline.md](docs/growth-baseline.md)：综合提升 P0 基线核查（复用点、缺口、权限矩阵、数据流、演示库隔离、S 专项待确认清单）
- [docs/growth-delivery.md](docs/growth-delivery.md)：综合提升平台交付说明（已实现功能、文件清单、新增表与字段、接口、算法与创新点、启动、测试、操作、答辩流程、待人工确认事项）

## 已知边界与未验证项

- **外部大模型实测（2026-12-25 更新）**：DeepSeek `deepseek-flash` 账户余额不足仍返回 HTTP 402，自动切换智谱备用 `glm-5.3-flash`（密钥取系统环境变量 `ZAI_API_KEY`）；营养查询未收录食物、管理员「食物营养库」大模型检索均走该备用模型。AI 检索实测约 20～23 秒，偶发超时，前端单请求超时已放宽至 60 秒；模型对食物返回的过敏原完整性有时为 false，界面按“信息不完整”如实展示。2026-12-25 的饮食营养参考/外出就餐改造（历史时点）由当时后端 134 项、前端 32 项测试与营养接口实测验证；账号管理分页另新增前端 2 项并完成浏览器核查；**冻结基线为后端 17 类 155 项、前端 29 文件/124 项（`bcbde21`）**，旧数字仅作历史记录。内置浏览器本轮视口异常（0x0）未做营养页面浏览器实测，下次会话可重启内置浏览器补测。仍未对真实模型做报告/周报对比评阅（20 份虚构档案、双评阅者 1–5 分），真实模型对中文食物份量的估算准确性也未做人工评阅；给 DeepSeek 充值后主模型路径尚待复测。
- **正式评分标准未确认**：系统内置依据公开附表生成的 `GB_2014` 规则集（8 个分组、1004 条规则，含等级/加分/封顶，**已启用**）供规则校验与演示，同时保留 `DEMO_2024` 模拟规则；**校方正式采用、版本、适用范围与等级名称仍待确认**，内置启用不等于校方正式发布。正式规则引擎（派生指标、加分、封顶、等级）已实现并经单元测试；综合提升的目标模拟目前基于 DEMO 规则，S 专项待确认清单见 `docs/growth-baseline.md` 第 7 节。
- **综合提升内容需专业审核**：12 个训练模板、16 道菜品与过敏原/交叉接触信息、食物营养库预置 50 条（15 条菜品换算 + 35 条校外日常食物）及 AI 检索入库条目均为演示/参考数据，需体育教师与后勤（营养）审核后替换；`<5` 人隐藏汇总、暂停/恢复条件等阈值与流程需学校确认。开发库 `food_library` 另残留一条停用的测试记录「测试校外餐品175231」（`enabled=false`，不影响学生端），可在管理端清理。
- **饮食营养边界**：外出就餐组合与自由查询输入仅用于页面内参考计算，不落库、不写日志；未实现保存校外就餐记录/历史统计。V24 已在 `users` 表提供 Web 普通用户角色 `GENERAL_USER`（仅首页/个人中心/通知），但未将其接入饮食营养等业务；APP-01 一期校内学生 uni-app 小程序已实现（见 `mobile/README.md` 与 `docs/api.md` §18），独立 `app_users`、普通市民移动端注册登录与二期业务仍未实现；食物营养库与营养接口已不依赖食堂、班级或学生身份。
- **FR-06 统计可视化阶段边界**：阶段 0/1 已实现教师班级/批次分析看板、学生等级带/缺测语义、ECharts 短/长描述与数据表、后端聚合与 `validPublished<5` 抑制；管理员 `/admin/analytics` 分析页、`/analytics/admin/overview` 聚合接口、CSV/PNG/浏览器打印、教师分析页 CSV/PNG/打印与管理员/教师统计访问审计已落地，管理员小样本审计字段与组件测试已覆盖。**尚未完成**：小样本审计规程的校方确认、全站键盘全程/真实屏幕阅读器/灰度/200% 文本缩放/物理打印实测；完整 `browser_flow.mjs` 25 步已于 2026-12-27 02:04 通过（仅传统主链路，未新增 V14 通知/导入/导出/GB_2014 新入口断言）；ECharts 已按 FR-06 R10 改为按需引入。5,000 人/10,000 条性能基准：冻结基线（`bcbde21`）证据为 00:53 独立日志 worst p95 398.5 ms（`taskF-backend-test2.log`，已入库；未更新落盘报告），12-26 01:25 落盘报告 329.9 ms 为历史值；教师 1,000 人大班 115.4 ms（目标 ≤1,000 ms）；post-freeze 02:21 报告 469.009 ms（含并行负载）未提交、待 H-04c 复核，不作冻结基线；**H-04c 审计**：post-freeze 工作区前端 32/138、品牌 FitInsight、H-02 证据为更名前旧品牌截图/日志，均待 H-04c 最终冻结，不作基线。A16 当前范围已验收（趋势子项待 R04）；A17 部分验证（PNG/CSV/浏览器打印、数据表、定向 390px 已验证；物理打印/PDF、真实读屏、灰度、键盘全程、200%、跨浏览器未验证，不宣称 A17 全部完成）。
- **项目级未完成功能与口径说明（第三轮文档同步）**：FR-06 剩余验收/功能见 `docs/FR-06_未完成功能需求与验收.md`；`需求分析` 中的“提交最终日期/落库封存/纠错申请审批”与“教师教案→管理员审核”已按 2026-12-26 调研在文首第三轮说明中标为**后续规划/待导师确认**（代码未实现、本轮不纳入验收）；训练模板现行 V2.2 为“管理员录入提交→教师审核/下架”；扩展分层报告/综评复核门控、AI-04 分用途授权与 AI-05 自由文本最小化列为低成本代码包/后续。完整清单、证据与建议顺序见 `docs/需求实现文档.md`、`docs/开题口径与剩余缺口深度调研分析.md` 与 `docs/剩余缺口落地影响面与RES-01用例计划.md`。
- **浏览器兼容性**：端到端验证使用无头 Edge（Chromium 内核）与 390×844 视口，未逐一验证 Firefox/Safari 与真实手机设备。
- **生产基础设施**：`deploy/` 为配置示例，未在真实服务器上执行 Nginx/systemd 部署；默认使用本地隔离 MySQL 8 实例完成全流程验证。
- 系统仅用于体测反馈与一般性运动/饮食参考，不提供疾病诊断、医疗处方或自动加量。

## 2026-12-26 审计修复

- AUD-02（2026-12-26）MeasurementPrecision 统一逐条、CSV 预检与提交、评分及模拟。GB_2014 的 50 米向上进位，整数截断，其他小数按字典四舍五入。DEMO 保留两位。

- AUD-01（2026-12-26）名单及逐条录入共用 EntryActions，因故与缺测保留草稿且不单存原因。免测由授权教职工代申请。项目按学生分组展示并注明字典来源。

- AUD-03（2026-12-26）分层报告和质量评价展示冲突状态及明细，保留 AI 原文，以规则层为准。AI-01 复核门控未实施。

- AUD-04（2026-12-26）启用 growth 后 GET /growth/ai/model 需登录，POST 仅 ADMIN 并写审计。管理员在 /admin/ext/model-console 切换，学生饮食页只读。

- AUD-07（2026-12-26）GlobalExceptionHandler 对 NoHandlerFoundException 和 NoResourceFoundException 返回统一 NOT_FOUND。匿名请求仍受认证保护，已验证 404 响应的 nosniff、DENY 和 no-store。

- AUD-06（2026-12-26 21:58）食物营养库写权限收敛：`GrowthAccessService.requireAdmin()`；`GET /growth/admin/foods` 保留教师/管理员只读，`POST /foods`、`PUT /foods/{id}`、`POST /foods/llm-lookup` 仅 ADMIN（教师 403 `FORBIDDEN`）。`GrowthIntegrationTest#a11_foodLibrary` 补教师 GET 200/写 403/检索 403，后端全量 151/151；22:02 已重新打包并重启 18080。剩余免测代审与审计载荷边界仍待 D7 拍板。

- AUD-05（2026-12-26 22:39）管理端「灰度开关与回退」入口：`api/ext.ts` 新增 `getExtFeatureFlags`/`updateExtFeatureFlag`；新增 `AdminExtFeatureFlags.vue` 挂载于 `AdminExtModelConsole.vue`（既有 `/admin/ext/model-console` 管理员路由，无新增路由），5 个已知开关中文名与未配置默认启用、全部 API 行含未知 flagKey 原样展示、CLASS 优先提示、GLOBAL `*` 固定 / CLASS 正整数校验、说明 ≤250 字、保存前二次确认与成功重载、停用 `enabled=false` 即回退纯规则（无删除接口）、区分 403/422/网络失败重试；新增 `AdminExtModelConsoleFlags.test.ts` 9 项。后端/迁移/权限门禁未改；实测后端 151/151、前端 typecheck/Vitest 25 文件 103 项/build 通过，未运行 E2E/性能/真实模型（`progress` §53）。

- AUD-09（2026-12-26 21:57）`tests/e2e/growth_flow.mjs` 更新为 13 步 19/19（兼容已完成/已授权幂等；饮食营养三场景；管理员重新确认当日供应后验证食堂组合）；新增 `tests/e2e/analytics_flow.mjs` 10/10（隔离测试库夹具 + 18090 后端 + 5173 preview）；`docs/test-record.md` §42 与 `docs/evidence/analytics/README.md` 补齐 FR-06 A13～A17 证据与未测边界。
