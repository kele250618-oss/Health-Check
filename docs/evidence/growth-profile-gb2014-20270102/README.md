# 学生端「体质画像与情景模拟」整页按国标 GB_2014 v1 评分 + 补全 student_a 测试项成绩（2027-01-02）

## 背景

- 用户要求：`/student/growth/profile`（`StudentGrowthProfile.vue`）「体质画像与情景模拟」整页按 **《国家学生体质健康标准（2014年修订）》大学组 · GB_2014 v1** 做数值评分，并「补全测试项成绩」。
- 澄清结论（用户确认）：给 `student_a` 补 `性别=男(MALE) / 年级=大一(UG1)` → 国标分组 **UG1_M**；画像页整页按国标口径。
- 系统 `rule_sets` 里已有 `GB_2014 v1`（V11 迁移写入，8 组 1004 条规则、is_demo=0）。缺的是：`student_a` 的性别年级、一份 GB 规则下的正式体测，以及 V31 后画像服务的多映射去重。

## 数据补全（全部走真实后端 API，无 SQL 直插、无迁移）

| 步骤 | 接口 | 结果 |
| --- | --- | --- |
| 维护 `student_a`（user id=4）性别/年级 | `PUT /api/v1/admin/users/4/profile {sex:MALE, grade:UG1}` | 名单自动分组为 `UG1_M` |
| teacher1 创建国标正式批次 | `POST /api/v1/classes/1/batches {name, term, ruleSetId:2}` | batch **9902**「2026 年秋季学期体质健康测试（国家学生体质健康标准）」，term「2026-2027 学年第一学期」，FORMAL OPEN |
| 建体测记录 | `POST /api/v1/batches/9902/tests {studentId:4}` | test **9903**，revision 1，分组 UG1_M，规则 GB_2014 v1 |
| 录入 8 个输入项 | `PUT /api/v1/tests/9903/results` | 见下表（含身高、体重，BMI 由服务端派生） |
| 评分 → 报告 → 复核 → 发布 | `POST /tests/9903/score` → `/reports` → `/review` → `/publish` | report id 5 COMPLETED；test 9903 **PUBLISHED**，总分 **74.2**，等级 **及格** |

### 录入值 → 国标评分（UG1_M，大学一年级男生）

| 项目 | 原始值 | 派生/命中评分区间 | 国标得分 | 权重 | 加权贡献 |
| --- | --- | --- | ---: | ---: | ---: |
| 身高 / 体重 | 175.0 cm / 68.0 kg | BMI 22.2（区间 17.9–24） | 100 | 0.15 | 15.0 |
| 肺活量 | 4100 mL | 4060–4180 mL | 76 | 0.15 | 11.4 |
| 50 米跑 | 8.0 s | 8.0–8.2 s | 70 | 0.20 | 14.0 |
| 坐位体前屈 | 15.2 cm | 14.9–16.3 cm | 76 | 0.10 | 7.6 |
| 立定跳远 | 205 cm | 203–208 cm | 50 | 0.10 | 5.0 |
| 引体向上 | 12 次 | 12–13 次 | 68 | 0.10 | 6.8 |
| 1000 米跑 | 240 s | 238–243 s | 72 | 0.20 | 14.4 |
| **合计** | — | 权重合计 1.00 | — | — | **74.2（及格，60–79.9）** |

- 50 米 8.0 秒、立定跳远 205 厘米沿用该学生旧模拟体测的原始值，其余项目按大学一年级男生常见水平补齐；不写死分数，得分全部来自 GB_2014 v1 规则表（每条证据带 `ruleId` 与命中区间，见 `profile-response.json`）。

## 画像页结果（student_a 默认最新已发布 = test 9903）

- 摘要行：`2026 年秋季学期体质健康测试（国家学生体质健康标准）` / `2026-2027 学年第一学期 · 分组 UG1_M · 修订 1 · 规则 GB_2014 v1` / 体测总分 **74.2 分**；`demo=false`，页面**无**「模拟数据」徽标。
- 五维**全部「已测」**（雷达为完整五角，无「未测」轴）：

| 维度 | 画像得分（该维度已测项目得分均值） | 证据 |
| --- | ---: | --- |
| 速度 SPEED | 70.0 | 50 米跑 8 s → 70.0 |
| 爆发力 EXPLOSIVE | 50.0 | 立定跳远 205 cm → 50.0 |
| 耐力 ENDURANCE | 74.0 | 1000 米跑 240 s → 72.0；肺活量 4100 mL → 76.0 |
| 柔韧性 FLEXIBILITY | 76.0 | 坐位体前屈 15.2 cm → 76.0 |
| 力量 STRENGTH | 68.0 | 引体向上 12 次 → 68.0 |
| 身体形态 BODY（单列） | 100.0 | BMI 22.2 kg/m² → 100.0 |

- 相对优势项目：肺活量（76.0）、坐位体前屈（76.0）；可关注薄弱项目：立定跳远（50.0）。
- 「与上一份可比成绩相比」：`baselineComparable=false`，显示空态「暂无可比的历史已发布成绩（需分组、项目定义与评分规则版本一致），不显示变化。」（旧 2 条 `DEMO_2024` 已发布成绩 86.0 / 80.0 与新国标成绩规则版本、分组、项目定义均不同，不做对比；仍可在「查看哪一次已发布成绩」下拉切回旧成绩回看，届时整页随所选成绩显示 DEMO 规则。）
- 情景模拟（真实接口）：50 米跑 8.0 → 7.9 秒：项目得分 70 → 72（命中 7.8–8.0 s 档），加权 +0.4 → 总分 74.2 → 74.6，`persisted=false`（不写回成绩与报告）。
- 页面实测：控制台 0 报错（仅过滤登录前 401），无页面异常。

## 代码改动

| 文件 | 改动 |
| --- | --- |
| `backend/src/main/java/com/healthcheck/growth/service/GrowthProfileService.java`（`buildProfile`） | 新增 `Set<String> builtDimensionCodes` 去重：V31 的 UG 专属映射里同一维度可能对应多条映射（男 ENDURANCE = 1000 米跑 + 肺活量 两条），原循环对同维度重复 `buildDimension` 并把证据重复塞进 `allEvidence`，导致「相对优势项目」肺活量出现两次（如 `vital_capacity, vital_capacity, sit_reach`）。现在同一维度只构建一次，维度内多个证据仍全部保留、顺序不变。 |

- 前端、评分引擎、规则表、Flyway 迁移（V1–V31）、权限均**未改**；数据库侧只新增上述业务数据（users.id=4 的 sex/grade、batch 9902、test 9903、report 5）。
- 后端 jar 已于 00:40:31 由并行会话重打包并重启（PID 46832，18080），运行中的 jar 已包含该修复（本目录 `profile-response.json` 来自重启后的接口）。

## 验证

- 后端：并行会话于 00:41:54–00:42:41 用当前源码（含上述去重修复）运行 `-Dtest=GrowthDimensionMappingIntegrationTest,GrowthIntegrationTest test` → `GrowthDimensionMappingIntegrationTest` **3/3**、`GrowthIntegrationTest` **20/20**，0 失败 0 错误（`backend/target/surefire-reports`）。其中 `GrowthDimensionMappingIntegrationTest` 断言 `strengthItems containsExactly("vital_capacity","pullup").doesNotHaveDuplicates()`、`focusCandidates containsExactly("run1000")`，正好覆盖这次去重修复。
- 真实 API 核对：`node docs/evidence/growth-profile-gb2014-20270102/verify.mjs` → **ALL_OK 24/24**（只读画像 + 只读情景模拟，含权重合计=1.00、Σ加权贡献=总分 74.2、五维 MEASURED、各项目得分、优势/薄弱去重、模拟不写回等断言；结果见 `report.json`）。
- 页面实机：`node docs/evidence/growth-profile-gb2014-20270102/shot.mjs`（Edge headless 1440×1000，真实前端 5173 + 后端 18080，`student_a` 登录）→ `consoleErrors=[]`，页面文本断言：五维均「已测」、雷达描述「速度 70.0 分、爆发力 50.0 分、耐力 74.0 分、柔韧性 76.0 分、力量 68.0 分」、总分 74.2、`rule=GB_2014`、`demo=false`。

## 产物

| 文件 | 说明 |
| --- | --- |
| `verify.mjs` | 只读验收脚本（真实登录 + 真实接口，24 项断言） |
| `report.json` | 最近一次 verify 结果（`ok=true`，24/24） |
| `shot.mjs` | Edge headless 实机截图脚本（写出下面 3 张 PNG 与 `profile-response.json`） |
| `seed-gb-test.mjs` | 补数脚本归档副本（会写开发库；幂等，已在 `.runtime/gb-profile/seed.mjs` 跑通一次） |
| `profile-response.json` | `GET /growth/me/profile` 原始响应（test 9903，供核对每条证据的 ruleId / 区间 / 权重 / 贡献） |
| `simulate-run50-7.9.json` | `POST /growth/me/profile/simulate {itemCode:"run50", value:7.9}` 原始响应 |
| `profile-gb-full.png` | 整页截图：五维雷达（70/50/74/76/68 满分五角）、总分 74.2、规则 GB_2014 v1、维度卡全「已测」、优势/薄弱、身体形态、对比空态、情景模拟区 |
| `profile-gb-radar-card.png` | 「素质分布画像 · 五维素质分布雷达画像」卡片元素截图 |
| `profile-gb-data-table.png` | 「查看数据表」抽屉：五维状态/得分/项目得分明细 |

## 边界与说明

- 其他学生账号（`student_b`～`student_e`）未维护性别/年级、也没有新的 GB 测试，仍显示各自原有已发布成绩的 DEMO 口径画像；DEMO 规则集、旧批次（batch 1/2）、旧测试（test 1/2/5）均未改动。
- 缺测不补 0 的既有口径未变；旧 `DEMO_2024` 成绩仍可在「查看哪一次已发布成绩」下拉里切换回看。
- 上一轮证据 `docs/evidence/growth-profile-radar-20270101/` 是 2027-01-01 当天数据状态（student_a 只有 2/5 维已测、DEMO 86.0）的存档，不代表最新数据；其 `verify.mjs` 的真实数据断言基于旧数据，数据补全后不再是当前状态。
- 情景模拟提示里「欲跨过 8.00 秒档需填 7.99 秒」的示例文案是既有实现（与 50 米 0.1 秒向上进位规则不一致），不在本次范围，未改。
- 并行会话在验证期间临时插入过批次 9901 及测试 9901/9902；本次验收时已不在库中（非本目录脚本删除），当前 `id >= 9900` 的批次只有本次新建的 9902。
- 未提交、未推送。
