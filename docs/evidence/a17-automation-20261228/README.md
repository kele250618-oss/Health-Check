# A17 自动化验收证据（2026-12-28）

> 工作目录：`C:\Users\ASUS\Desktop\Health Check`  
> 取证时点：2026-12-28 13:43–13:45（Asia/Shanghai）；另有一次 13:35 的 Chrome 中间运行因 18080 被并行会话重启而中断（见 §2）。  
> 任务基线：任务给定 `HEAD = 8e9c10e`，工作区含未提交改动（未提交、未 reset、未 clean）。  
> 运行环境：本机 Edge 159.0.4402.78 / Chrome 159.0.8154.113 无头 + `tests/e2e/node_modules/playwright-core` 1.66.1 + Node v24.21.0；前端 `http://127.0.0.1:5173`，后端 `http://127.0.0.1:18080`，MySQL 3307（开发库 `health_check`）。  
> 结论口径：**自动化可覆盖项 166 PASS / 0 FAIL；但 A17 不能写成“全部通过”**——有 3 个去重 GAP、真实读屏/物理打印/Firefox 等不可自动化项未验证，且最终运行使用的 18080 与 5173 源码状态受到并行会话变更影响（见 §2、§8）。

---

## 1. 结果摘要

最终两轮：

| 运行 | 浏览器 | 内容 | PASS | FAIL | GAP | INFO | UNVERIFIED | UNAVAILABLE |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `edge-full` | Edge 159.0.4402.78 | 键盘 + 弹窗 + 200% + PDF + 只读审计 | 88 | 0 | 3 | 12 | 5 | 5 |
| `chrome-minimal` | Chrome 159.0.8154.113 | 键盘 + 弹窗 + 200% + 只读审计（不重复 PDF） | 78 | 0 | 1 | 8 | 5 | 5 |
| 合计（含跨轮重复） | — | — | **166** | **0** | **4** | **20** | **10** | **10** |

去重后的 GAP（3 类）：

1. **管理员总览 →“导出 CSV”→ 国标上报样例导出弹窗**：Esc 关闭后焦点回到 `body`，没有回到触发按钮 `导出 CSV`（Edge/Chrome 均复现）。这是本次新发现且未修复的键盘焦点管理缺口。
2. **学生首页打印媒体**：仍可见 8 个 `main button`（无“打印”按钮）；没有 `.no-print` 隐藏操作区。PDF 已生成，但打印版面包含操作按钮。
3. **学生历史打印媒体**：仍可见 4 个 `main button`。属于同一类学生端打印样式问题。

**A17 自动化子集结论**：键盘焦点/无键盘陷阱/Shift+Tab/Esc/Enter、200% 等效布局、5 份 PDF、Edge + Chrome 的只读页面检查均完成，**0 个脚本断言失败**；不得据此声称真实读屏、物理打印、跨引擎浏览器或整项 A17 已验收。

---

## 2. 环境、服务与并发事件（重要）

### 2.1 初始环境

- 5173 Vite PID `7292`，2026-12-28 13:02:27 启动；18080 初始 PID `29076`，2026-12-28 13:02:32 启动（`backend/target/health-check-backend-1.0.0.jar`）；MySQL 3307 PID `25452`。
- 初始快照保存在 [`env-at-start.json`](env-at-start.json)；`env.json` 是取证结束时的快照（最终两轮运行后、13:46 后续重建前）。
- 最终探测：`GET /login` 200；`GET /api/v1/auth/demo-accounts` 200（[`env.json`](env.json)）。
- 本机浏览器：Edge、Chrome 已安装；Firefox、Brave、Opera 未安装；Safari 在 Windows 不可用。
- 真实读屏：NVDA/JAWS 未安装；`Narrator.exe` 存在但未启动/自动化。
- 打印机：仅虚拟打印机（WPS PDF、OneNote、Microsoft Print to PDF）；没有物理打印机。

### 2.2 并行会话造成的状态变化（必须随结果阅读）

1. **18080 被替换**：13:37:49，18080 监听进程从 PID `29076`（主 `backend/target` jar）变为 PID `24816`，命令行为
   `java -jar .runtime/notify-hardening-build-20261228/backend/target/health-check-backend-1.0.0.jar`。
   5173 PID `7292` 未变。初始快照见 `env-at-start.json`，最终快照见 `env.json`。
2. **前端 AppLayout 被修改**：`frontend/src/layouts/AppLayout.vue` 在 13:40:45 被并行会话修改（哈希由 `21A04473…` 变为 `3C13BD7A…`）。最终 Edge/Chrome 两轮均在 13:43 之后开始，使用修改后的布局；`env-at-start.json` 保留修改前哈希。
3. 因此：**最终结果反映“当前 18080（替换后的 jar）+ 当前 5173 源码（AppLayout 已变更）”**。若验收必须严格绑定最初的 V21 主 target jar 或某个冻结 commit，请在无并行会话时复跑。本目录不能证明最初 13:02 的 18080 进程。
4. 13:35:30 的首个 Chrome 中间运行在 13:37:49 后端替换后出现会话失效（通知中心及后续 200% 页面等待 `main` 超时）；该次结果保留为
   [`incident-1337-chrome-minimal-interrupted.json`](incident-1337-chrome-minimal-interrupted.json)，**不计入最终结果**。最终两轮已在新会话中重跑。
5. 期间 `baseline-runner` 仍在并行执行后端测试/前端构建；A17 没有运行 Maven、Vitest 或 Vite build，只使用常驻 5173/18080 做只读浏览器验收。
6. **最终取证之后服务又变了（不在结果内）**：13:46:38 `backend/target` 主 jar 被重新构建为 33,839,661 字节的 fat jar，13:46:46 18080 又切换为 PID `46532` 的主 target jar。13:47:34 起另有并发无头 Edge 会话在运行。A17 没有加入或终止这些并发行程。
7. 本次 **最终结果对应的是 13:43–13:45 的运行环境**（18080 PID `24816`、最终 `env.json` 的快照）；[`env-post-evidence.json`](env-post-evidence.json) 记录了取证后的再次变更。若要把结果绑定到 13:46 之后的主 target jar，请在该环境静默后用同一脚本复跑。

---

## 3. 方法与命令

### 3.1 可复现命令

```powershell
$node = 'C:\Users\ASUS\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe'
# 仓库根目录；需常驻 5173 / 18080；不要与 Maven/Vitest/Vite build 并发
& $node 'docs/evidence/a17-automation-20261228/scripts/a17_automation.mjs' --browser=edge   --mode=full    *> 'docs/evidence/a17-automation-20261228/logs/edge-full.log'
& $node 'docs/evidence/a17-automation-20261228/scripts/a17_automation.mjs' --browser=chrome --mode=minimal *> 'docs/evidence/a17-automation-20261228/logs/chrome-minimal.log'
```

- 脚本：`scripts/a17_automation.mjs`。只读，不启动/停止服务；登录使用 README 演示账号（`student_a`、`teacher1`、`admin`；口令不写入证据）。
- 只读数据库行数探针：`scripts/DbCounts.java`（只执行 `COUNT(*)`；通过 `.env` 的 `DB_URL/DB_USER/DB_PASSWORD` 读取，不修改表）。
- 浏览器驱动：`tests/e2e/node_modules/playwright-core` 1.66.1；浏览器为系统安装的 Edge/Chrome，无头运行。
- 没有运行后端单测、前端单测、Vite build、性能基准或写库 E2E。

### 3.2 键盘检查

- 每个页面从 `document.activeElement`/body 开始，连续真实按 **Tab** 直到回到首个焦点（最多 140 次），逐次记录焦点元素的 tag/role/name/rect/`focus-visible`/outline/box-shadow/inner wrapper 状态。
- 另做 **Shift+Tab**：前进 4 个焦点后反向回退 4 步，核对顺序反转。
- 每个页面保存逐步 JSON：`keyboard/<browser>&<page>&tab.json`；登录表单步骤：`keyboard/<browser>&login-<role>.json`。
- 弹窗/抽屉：继续用 **Tab** 找到只读入口，按 **Enter** 打开；在模态内再按 Tab 10 步检查焦点收束；按 **Esc** 关闭；核对关闭后焦点是否回到触发器。
- 焦点“可见”由真实键盘操作后的 `:focus-visible` + 计算样式（outline ≥ 1px / box-shadow / Element Plus 输入 wrapper 焦点环）自动判断；另保存焦点截图，视觉显著性最终仍需人工目视（本会话模型不能读取图片，见 §7）。

### 3.3 200% 缩放/等效验证

- 方法：新建 Chromium context，`viewport = 720×450`、`deviceScaleFactor = 2`。这是 1440×900 窗口在浏览器 200% 页面缩放下的 **CSS 布局等效**（主题样式以 CSS px 布局；未实际按 Ctrl+加号）。
- 覆盖：登录页 + 学生首页/历史、教师批次、管理员总览/分析/规则/公告、通知中心；并在 720 下重新打开 5 个只读弹窗/抽屉。
- 每个页面/状态检查：`scrollWidth` 与 `innerWidth`（720）、横向溢出元素（排除固定定位与内部滚动容器）、交互控件横向裁切/零尺寸、内部表格滚动；弹窗/抽屉检查几何边界、内部横向溢出、按钮是否被裁切。逐页 JSON 在 `zoom/`，截图也在 `zoom/`。

### 3.4 PDF

- 用 Edge `page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: false, margin: 10/10/9/9mm })` 生成，保存原文件。
- 另以 `emulateMedia({ media: 'print' })` + 794×1123 视口检查打印媒体下的侧栏/顶栏/.no-print，并保存打印媒体截图。
- 页数解析自 PDF 内部 `/Type /Pages ... /Count`；文件大小取实际字节数。没有打开 Edge/Chrome 的“另存为 PDF”对话框，也没有送物理打印机。**PDF 导出 ≠ 物理打印**。
- 覆盖 5 页：学生首页、学生历史、教师批次（batch 1）、管理员总览、管理员分析。

### 3.5 跨浏览器

- 先检查本机可执行文件，再启动 Edge/Chrome；Chrome 运行与 Edge 相同的键盘/弹窗/200% 最小集，不重复 PDF（PDF 由 Edge full 覆盖）。Firefox/Brave/Opera 未安装，Safari 不在 Windows 可用范围；未运行。

---

## 4. 实际结果

### 4.1 键盘：登录页 + 8 个业务页面

最终 Edge full 结果（Chrome 最小集结论相同，关键差异见 `results-chrome-minimal.json`）：

| 页面 | 可聚焦位置 | Tab 循环 | 焦点可见 | Shift+Tab | 备注 |
| --- | ---: | ---: | --- | --- | --- |
| 登录页 | 10 | 11 | PASS | PASS | 无 `<main>` 地标（INFO，不阻断）；账号→密码→Shift+Tab→按钮→Enter 登录成功 |
| 学生首页 | 24 | 25 | PASS | PASS | 无可用免测入口（INFO）；只读抽屉由学生历史页覆盖 |
| 学生历史 | 21 | 22 | PASS | PASS | 真实键盘 Tab 到页签、ArrowRight×2 切到“全部记录”后打开详情抽屉 |
| 教师批次（batch 1） | 30 | 31 | PASS | PASS | 页面仅含写操作审核弹窗，按只读约束未打开 |
| 管理员总览 | 20 | 21 | PASS | PASS | 打开“导出 CSV”导出预览弹窗；焦点返回有 GAP |
| 管理员分析 | 23 | 24 | PASS | PASS | 页面无语义弹窗/抽屉；当前为样本不足抑制态 |
| 管理员规则 | 23 | 24 | PASS | PASS | 打开“校验与约束”弹窗 |
| 管理员公告 | 15 | 16 | PASS | PASS | 当前空态；打开“新建公告”弹窗但不保存 |
| 通知中心 | 17 | 18 | PASS | PASS | 当前空态；打开“通知偏好”弹窗但不保存 |

- 所有页面的焦点路径均匹配 `:focus-visible`，且检测到可见焦点指示；未发现停在不可见元素；均能在最多 140 次 Tab 内回到起点，无页面级键盘陷阱。
- 登录页步骤：Tab 到账号 → 输入账号 → Tab 到密码 → 输入密码 → Shift+Tab 回账号 → Tab 回密码 → Tab 到“登录系统” → Enter；`student_a`、`teacher1`、`admin` 均成功进入对应首页。
- 逐步事件：`keyboard/` 下 34 个 JSON 文件；页面级摘要见 `results-edge-full.json` / `results-chrome-minimal.json`。

### 4.2 弹窗/抽屉（真实键盘 Enter 打开、Esc 关闭）

| 页面 | 弹窗/抽屉 | 打开方式 | Esc 关闭 | 模态内焦点收束 | 关闭后焦点回触发器 |
| --- | --- | --- | --- | --- | --- |
| 学生历史 | 成绩详情抽屉 | Tab 到“查看拆解与报告” + Enter（先 ArrowRight×2 切“全部记录”） | PASS | 10 步未逃出 | PASS |
| 管理员总览 | 国标上报样例导出 | Tab 到“导出 CSV” + Enter（GET 预览；未点下载） | PASS | 10 步未逃出 | **GAP：回到 body** |
| 管理员规则 | 评分规则校验与版本约束 | Tab 到“查看评分规则校验与版本约束” + Enter | PASS | 10 步未逃出 | PASS |
| 管理员公告 | 新建系统公告 | Tab 到“新建公告” + Enter | PASS | 10 步未逃出 | PASS |
| 通知中心 | 通知偏好 | Tab 到“通知偏好” + Enter | PASS | 10 步未逃出 | PASS |
| 学生首页 | 免测申请 | 当前无该只读入口，未打开 | — | — | — |
| 教师批次 | 免测审核/申诉受理 | 仅写操作流程，按只读约束未打开 | — | — | — |

### 4.3 200% 等效布局

Edge full 与 Chrome minimal 均通过；Edge 结果：

- 登录页、学生首页、学生历史、教师批次、管理员总览、管理员分析、管理员规则、管理员公告、通知中心：`scrollWidth = 720 = innerWidth`，横向溢出元素 0，交互控件横向裁切 0、零尺寸 0。
- 720 下弹窗/抽屉：学生历史抽屉宽 560；管理员总览导出弹窗宽 560；管理员规则弹窗宽 560；管理员公告弹窗宽 620；通知偏好弹窗宽 560；均 `fitsViewport=true`，内部横向溢出 false，按钮横向裁切 0，关闭按钮可见。
- 学生首页免测弹窗在 200% 下同样因当前无入口未打开（INFO）；教师批次无只读弹窗；管理员分析无弹窗。
- 逐页测量与截图为 `zoom/`。**限制**：这是 720×450 + DPR=2 的等效布局，不是真实 Ctrl+加号/系统文本缩放；后者列为未验证（§7）。

### 4.4 PDF 实际产物（Edge page.pdf）

| 文件 | 字节 | 页数 | 打印媒体检查 |
| --- | ---: | ---: | --- |
| [`print/edge-student-home.pdf`](print/edge-student-home.pdf) | 304,751 | 4 | 侧栏/顶栏隐藏；`.no-print` 可见 0；仍有 8 个 main button（学生端打印 GAP） |
| [`print/edge-student-history.pdf`](print/edge-student-history.pdf) | 114,131 | 1 | 侧栏/顶栏隐藏；仍有 4 个 main button（学生端打印 GAP） |
| [`print/edge-teacher-batch.pdf`](print/edge-teacher-batch.pdf) | 147,904 | 1 | 侧栏/顶栏隐藏；主内容文本 630 字符 |
| [`print/edge-admin-overview.pdf`](print/edge-admin-overview.pdf) | 156,494 | 2 | 侧栏/顶栏隐藏；主内容文本 1026 字符 |
| [`print/edge-admin-analytics.pdf`](print/edge-admin-analytics.pdf) | 198,152 | 2 | 侧栏/顶栏隐藏；当前为小样本抑制态，主内容文本 911 字符 |

- 所有 PDF 均以 `%PDF-` 魔数校验、文件 >1000 字节，页数来自 PDF 结构。可复现参数见 §3.4。
- 对应的打印媒体截图为 `print/edge-*-print.png`，逐场景状态为 `print/edge-*.json`。
- 管理员分析当前为“有效样本不足，已隐藏汇总指标与图表”的抑制态；PDF 内容反映该真实状态，不代表非抑制态版面。
- **未验证**：逐页人工目视/黑白打印可读性、物理打印机输出、浏览器原生“另存为 PDF”对话框。

### 4.5 跨浏览器

| 浏览器 | 本机 | 本轮行为 | 结果 |
| --- | --- | --- | --- |
| Edge 159.0.4402.78 | 已安装 | full：键盘/弹窗/200%/PDF/只读审计 | 完成，0 FAIL |
| Chrome 159.0.8154.113 | 已安装 | minimal：键盘/弹窗/200%/只读审计 | 完成，0 FAIL |
| Firefox | 未安装 | 未运行 | UNAVAILABLE |
| Brave / Opera | 未安装 | 未运行 | UNAVAILABLE |
| Safari | Windows 不可用 | 未运行 | UNAVAILABLE |

Edge 与 Chrome 都是 Chromium 159 内核；这**不构成 Firefox/WebKit 等非同源引擎的跨浏览器覆盖**。

### 4.6 只读与网络审计

- Edge full / Chrome minimal 各记录到的非 GET `/api` 请求均为 **3 个 `POST /api/v1/sessions`**（登录），没有其他写接口。
- 未点击：公告发布/撤回/恢复/删除、免测批准/驳回、偏好保存、申诉受理/驳回、批次状态变更、成绩发布/更正、规则启用/复制等写操作。
- 未访问 `/student/growth/meals` 等可能触发写或外部调用的页面；未调用真实模型/高德。
- 开发库 `health_check` 只读行数：业务表前后不变（users 12、classes 1、members 5、batches 2、tests 4、results 8、reports 4、exemptions 1、score_appeals 0、notifications 5、notification_preferences 0、表数量 44）；`audit_logs` 1291→1459（登录/读取审计由后端写入，且期间有并行会话）。
- 没有修改业务代码、迁移、测试、数据库；只新增本证据目录。`DB` 行数探针见 `db-counts-before.json` / `db-counts-after.json`。

---

## 5. 证据文件索引

| 文件/目录 | 内容 |
| --- | --- |
| [`results-edge-full.json`](results-edge-full.json)、[`results-chrome-minimal.json`](results-chrome-minimal.json) | 两轮逐条结果（含 detail/evidence） |
| [`results.json`](results.json)、[`summary.json`](summary.json) | 合并结果与摘要（含重复统计说明） |
| [`diagnostics-edge-full.json`](diagnostics-edge-full.json)、[`diagnostics-chrome-minimal.json`](diagnostics-chrome-minimal.json) | 页面异常、控制台、请求失败、非 GET 请求、页面元数据 |
| [`env.json`](env.json)、[`env-at-start.json`](env-at-start.json)、[`env-post-evidence.json`](env-post-evidence.json) | 最终运行/初始/取证后环境快照、哈希、浏览器/读屏/打印机/服务 |
| [`db-counts-before.json`](db-counts-before.json)、[`db-counts-after.json`](db-counts-after.json) | 开发库只读行数 |
| [`incident-1337-chrome-minimal-interrupted.json`](incident-1337-chrome-minimal-interrupted.json) | 13:37 后端被替换时中断的 Chrome 中间运行，**非最终结果** |
| `keyboard/` | 每页逐步 Tab 顺序、Shift+Tab、弹窗焦点轨迹 |
| `zoom/` | 200% 等效逐页 JSON 与截图 |
| `print/` | 5 份 PDF、打印媒体截图与 print state JSON |
| `screenshots/` | 登录/页面/焦点/弹窗截图 |
| `logs/` | 两轮完整运行日志 |
| [`scripts/a17_automation.mjs`](scripts/a17_automation.mjs)、[`scripts/DbCounts.java`](scripts/DbCounts.java) | 复现脚本与只读 DB 探针 |

---

## 6. 未验证 / 不可自动化 / 需人工或授权

以下均**不得写成通过**：

1. **真实屏幕阅读器**：NVDA/JAWS 未安装；Narrator 存在但未启动；没有做逐行读表、焦点播报、加载/筛选播报。仅做真实键盘 + 可访问名称/焦点样式检查。
2. **物理打印**：仅有虚拟打印机；没有连接打印机、盖章/纸质页面、黑白打印验证。PDF 是 `page.pdf()` 导出，不是物理打印。
3. **真实 Ctrl+加号/系统文本缩放**：使用 720×450 + DPR=2 等效；没有实际操作浏览器缩放或 OS 文本缩放。
4. **灰度/功能开关写入与回退**：按只读约束未做灰度发布、开关写入、回退；未验证真实模型/高德。
5. **真实模型/高德**：未调用；只验证只读页面和本地接口。
6. **`.growth/meals` 等**：可能触发写或外部调用，未纳入。
7. **教师批次页写操作弹窗**：只读约束下未打开“批准/驳回/受理更正”等审核对话框；教师批次页本身键盘可达性已覆盖。
8. **学生首页免测申请弹窗**：当前 `student_a` 页面没有可用“申请免测”入口；该弹窗未打开。学生只读抽屉由学生历史页覆盖。
9. **跨引擎浏览器**：Firefox/Brave/Opera/Safari 未运行；Edge/Chrome 均为 Chromium 159。
10. **截图/PDF 版面的人工目视**：本会话模型无法读取图片；焦点环、灰度、A4 分页/截断、黑白可读性需要人工目视确认。

---

## 7. 风险与需要 lead 决定的事项

1. **基线漂移**：最终运行的后端是 `.runtime/notify-hardening-build-20261228` 的 PID 24816，且 `AppLayout.vue` 在 13:40:45 被并行修改；最终取证后 13:46:38 主 target jar 又重建、13:46:46 18080 切到 PID 46532（[`env-post-evidence.json`](env-post-evidence.json)）。若 A17 验收要绑定当前主 target jar/冻结提交，需要在环境静默后复跑（同一脚本）。
2. **管理员总览导出弹窗焦点返回**：Esc 后焦点回 body。可能与导出按钮异步重渲染导致触发元素被替换有关；修复前不得写“所有弹窗焦点返回通过”。
3. **学生端打印**：学生首页/历史打印媒体仍显示操作按钮（8/4 个），没有 `.no-print`；打印/PDF 可生成，但版面含操作区。属既有打印样式缺口。
4. **GAP 的定位**：3 类 GAP 均未被本次只读验收修复；只记录。是否接受、是否在本轮修复需 lead 决定。
5. **登录页无 `<main>` 地标**：INFO（不阻断本轮）；如需严格地标语义可另开修复。
6. 该目录只是 A17 自动化证据，不能替代真实读屏/物理打印/人工双评/真实模型/性能基准或最终冻结结论。

---

## 8. 边界说明

- 本轮是 **A17 中可自动化部分**，不是 A17 全部验收，也不是最终冻结。
- 只使用常驻 5173/18080/3307 做只读浏览器验收；没有运行后端/前端测试套件或构建。
- 没有修改业务代码、迁移、测试、数据库或旧证据目录；只新增 `docs/evidence/a17-automation-20261228/`。
- 文档中的测试账号、页面数据均为项目演示/虚构数据。
- 结果中的 PASS/GAP/INFO/UNVERIFIED/UNAVAILABLE 含义：PASS=自动化断言通过；FAIL=脚本断言失败（本轮 0）；GAP=已观察到的缺口/需处理但未阻断本轮；INFO=说明/未适用；UNVERIFIED=未验证；UNAVAILABLE=本机不可用/未运行。
