# 小析对话：维度画像、优势/关注项与单项目情景模拟（2026-12-30）

> 时间：2026-12-30 01:16–01:45（Asia/Shanghai）
> 目标：让小析对话真正读取本人当前已发布体测成绩，按其 PROFILE（体质画像与目标模拟）授权说明生成维度画像、优势/关注项，并支持“只替换单项原始值”的情景模拟；明确不写回成绩。
> 范围：后端 `ExtAssistantService`、对应集成测试；前端对话快捷推荐问题 1 项；文档/测试记录。未改评分规则、Flyway 迁移、权限模型、模型路由/开关或管理端配置。

## 1. 实现

- **真实数据画像**：`chat` 复用 `GrowthProfileSupport.buildProfile`（与 `/api/v1/growth/me/profile` 同一套只读计算），读取本人**最新一次当前已发布成绩**的维度映射、已测/未测/未配置维度、身体形态（单列）、相对优势与可关注薄弱项目。`app.growth.enabled=false`、撤回 PROFILE 授权或无已发布成绩时分别返回明确提示，不返回/编造画像数据；教师/管理员等其他角色不进入该处理，不读取他人成绩。
- **单项情景模拟**：识别项目别名/编号及“如果/改成/变成/换成/调到/…值”等表达，一次只允许一个项目；调用 `GrowthProfileSupport.simulate`（同一个 `ScoringEngine`），仅替换该项目原始值后重算单项得分、总分与差额，并在回答中声明仅替换这一项、其他项目保持原值、不写回成绩、不预测训练效果。区间型（如 BMI）/派生指标、多项目、缺少数值、单位不一致（不做自动换算）等均给出澄清提示而不执行模拟；无法确定项目时会列出本次可模拟项目。
- **确定性回答**：画像/情景模拟路径不调用模型，返回 `source=RULE`、`aiGenerated=false`，`modelName` 为 `rule-profile-v1` / `rule-simulation-v1`，`fallbackReason` 为 `RULE_PROFILE` / `RULE_SIMULATION`；`usedFacts` 视实际可用性加入 `PROFILE` 与 `SIMULATION`。调用方原本把授权页/页面说明发给小析时，系统会读取真实成绩回答画像，并补充如何发起单项模拟，而不是复述说明文字。
- **模型边界**：非画像类问题仍可走模型；PROFILE 授权时模型事实新增只读 `profile`（维度、优势/关注项、已测原始值与得分），系统提示要求只用真实数据、不得编造；画像/模拟的确定性入口不改变模型路由。未实现对模型的任意工具调用。
- **前端**：`XiaoXiAssistant.vue` 的对话快捷推荐问题由“今天适合户外跑吗？”替换为“如果 50 米跑 7.99 秒会怎样？”（天气仍保留在顶部天气卡），保留其余三个；同步组件测试。

## 2. 验证（实跑）

| 项目 | 命令 | 结果 | 证据 |
| --- | --- | --- | --- |
| 后端定向 | `backend`：`.\mvnw.cmd -B "-Dtest=ExtAssistantIntegrationTest" test` | **9 项通过**（0 失败/0 错误，`BUILD SUCCESS`，01:39 最新复跑） | [backend-targeted-test.log](backend-targeted-test.log) |
| 前端定向 | `frontend`：`node node_modules/vitest/vitest.mjs run src/components/__tests__/XiaoXiAssistant.test.ts --maxWorkers=2` | **49 项通过**（01:42） | [frontend-targeted-test.log](frontend-targeted-test.log) |
| 前端类型检查 | `node node_modules/vue-tsc/bin/vue-tsc.js --noEmit` | 退出码 0（01:42） | [frontend-typecheck.log](frontend-typecheck.log) |

新增/扩展的集成测试 `chatProfileAndScenarioSimulation`（`ExtAssistantIntegrationTest` Order 9，使用独立学生丙夹具：DEMO 成绩 9101，run50 9.10 s = 70 分、jump 170 cm = 70 分、总分 70.0）覆盖：

1. 画像回答含五个维度、已测项目原始值/得分、优势/关注项、未测维度与“不写回成绩”，`usedFacts` 含 `PROFILE`。
2. 用户把 PROFILE 授权说明原句发来时，仍返回真实画像并补充单项模拟说明。
3. 50 米跑 7.99 秒模拟：`单项得分 70.0 → 90.0`、`总分 70.0 → 78.0（+8.0 分）`、`usedFacts` 含 `SIMULATION`；断言数据库 `tests.total`、`results.value`/行数均未变化。
4. 多项目模拟请求被拒绝并提示一次只模拟一个项目；立定跳远“2 米”提示按厘米填写、不做自动换算。
5. 撤回 PROFILE 后询问画像仅返回授权提示，不返回 `50 米跑/9.1 秒`，`usedFacts` 不含 `PROFILE`。
6. 非画像问题（“怎么提高 50 米跑？”）走模型；模型请求含 `dimensions`/`strengths`/`focusNote` 与项目名，不含学生姓名/账号。

## 3. 边界与未执行

- 最新 `backend/target` JAR 为 00:57 构建；本轮未重建/重启共享的 18080，因此通过页面查看新对话行为前需先用当前源码重建并重启后端。前端 5173 的快捷问题已即时生效（Vite dev）。
- 未运行完整后端全量（并行会话在改其他模块）；定向 `ExtAssistantIntegrationTest` 9/9 通过。额外观察：并行新增的 `ExtAssistantAdminIntegrationTest` 运行有 2 项 `moodTag` 422 失败，属该会话进行中的管理端助手测试，与本轮画像/模拟改动无关；本轮未修改该测试或 moodHint 实现。
- 未进行真实浏览器端到端（需重启后端后）；未调用真实外部模型/高德；未修改数据库业务数据（测试夹具由测试库 Flyway clean/migrate + 测试内插入并在测试类范围内使用）。
- 画像/模拟仅基于**最新一次**当前已发布成绩（对话中未提供历史批次选择）；一次只替换一个单项原始值；不改变成绩确认/申诉、报告或评分规则语义。
