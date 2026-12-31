# 小析「运动休闲 / 休息睡觉」资源帧与「安静陪伴」大小、风格一致性检查（2027-01-01）

## 结论

**一致，无需改动资源或绘制比例。** 以休息装（rest）的「安静陪伴」`idle_1` 为基准（200×200 格、baselineY=189、`visualSize=128` 下内容高 176×128/200 = **112.64px**）：

- 睡觉 8 帧（`assets/sleep/xiaoxi_sleep_sheet.png`，336×378 格、baselineY=370）第 0 帧站立内容高 **112.62px（Δ −0.02px）**；
- 运动休闲 8 帧关键帧（`assets/relax/xiaoxi_relax_sheet.png`）与运行时 40 帧补间图（`assets/relax/xiaoxi_relax_anim_sheet.webp`，8×5 格）第 0 帧站立内容高均为 **112.43px（Δ −0.21px）**；
- 实机 Edge headless Canvas 像素（DPR=1，1280×720）复测：calm 62×112（叠加 ±1.2% 呼吸，7 次采样 112–114px）、relax 首帧 60×113、sleep 首帧 57×112，顶/底边差 ≤1px，绘制矩形水平中心差 0.5px；
- 风格同源：同为休息装（薄荷绿卫衣/短裤、发带/新芽/耳饰、粗描边 Q 版大眼），rest idle_1 对 sleep_0 / relax_0 归一化剪影 IoU 0.81 / 0.86、调色板直方图交集 0.78 / 0.78（高于其它穿搭待机与 rest 待机的 0.64–0.76）。

## 检查口径（与 `XiaoXiRigCanvas.vue` 现有实现一致）

| 资源 | 格尺寸 | 格数 | baselineY | 绘制高（visualSize=128） | 第 0 帧站立内容高 |
| --- | --- | --- | --- | --- | --- |
| 安静陪伴（rest `idle_1`，含眨眼 `idle_3`） | 200×200 | 1600×800 图集 8×4 | 189 | 128×128 | 112.64px（176/200） |
| 休息/睡觉（`xiaoxi_sleep_sheet.png`） | 336×378 | 4×2，8 帧 | 370 | 103×116（`(176/200)×(378/367)`） | 112.62px（内容高 367） |
| 运动休闲关键帧（`xiaoxi_relax_sheet.png`） | 336×378 | 4×2，8 帧 | 370 | 111×125（`(176/200)×(378/340)`） | 112.43px（内容高 340） |
| 运动休闲运行时（`xiaoxi_relax_anim_sheet.webp`，manifest 2.0.0） | 336×378 | 8×5，40 帧 | 370 | 111×125（同一比例） | 112.43px（首格 bbox 与 `relax_0` 一致） |

说明：固定睡觉雪碧图是休息装专属素材（`resolveXiaoXiFixedActionSource('rest','sleep')` 才返回 `fixedSheet`）；其它穿搭的休息/睡眠由当前穿搭图集程序化姿态绘制，与各自的安静陪伴同服装同尺寸。运动休闲 40 帧动画自 2027-01-01 起由所有穿搭共用同一套休息装素材（工作区同期改动），播完自动退出并恢复当前穿搭；非休息装触发时与当前穿搭的安静陪伴服装不同，属已记录的素材取舍。

## 检查结果

### 1. 资源帧完整性（`compare_calm_sleep_relax.py` → `metrics.json`）

- sleep / relax 8 帧单帧 PNG 与雪碧图切格 **逐像素一致**；雪碧图 1344×756、336×378 RGBA、8 格；
- 8 帧均无内容触碰单元格左/右/上/下边（无裁边）；内容底行全部为 y=370 基线；
- 运动休闲 40 帧补间图 40 格全部非空，内容高 338–346px，最宽 230px；`stretch-lean` 第 23–26、28–31 帧因绕脚底 ±8° 侧倾，鞋底有 2–5 行（画布约 0.7–1.7px）低于基线 370，距单元格底边仍有 2 行，无裁切。

### 2. 大小对齐（visualSize=128，静止标称，不含呼吸）

| 指标 | sleep 第 0 帧 | relax 第 0 帧（关键帧/补间首格） |
| --- | --- | --- |
| 渲染内容高差（相对 calm 112.64px） | −0.02px | −0.21px |
| 渲染内容宽差（相对 calm 62.72px） | −5.70px（抱被姿势收窄） | −2.26px（双手持瓶） |
| 顶边差 / 底边差 | −0.12 / −0.14px | −0.10 / −0.30px |
| 脚底基线偏差 | 0.45px（整数矩形取整） | 0.64px |
| 头部中心 X 偏差 | +1.40px | +1.06px |
| 其它 display size 高度差（96 / 160 / 192） | −0.01 / −0.02 / −0.02px | +0.07 / +0.42 / +0.14px |

其余帧（sleep 1–7 打哈欠/坐起/盖被/躺下、relax 1–7 补水/拉伸/侧倾）为姿态自然变矮，不是缩放差异：sleep 第 1–4 帧内容高 363/333/340/290px、第 5–7 帧熟睡 278–317px；relax 第 1–4 帧 340/341/341/341px、第 5–7 帧 317/317/338px（均为 336×378 格内像素）。

### 3. 风格指标

| 对比 | 归一化剪影 IoU | 调色板直方图交集 |
| --- | --- | --- |
| rest `idle_1` vs sleep_0 | 0.8066 | 0.7761 |
| rest `idle_1` vs relax_0 | 0.8570 | 0.7841 |
| sleep_0 vs relax_0 | 0.8802 | — |
| 基准：rest `idle_1` vs 其它穿搭 `idle_1`（sport/training/review） | 0.916–0.962 | 0.645 / 0.729 / 0.761 |

sleep 熟睡躺姿帧（5–7，大面积米色枕头/薄荷绿被子、人物在画面中占比变小）调色板交集 0.63–0.65；relax 各帧 0.73–0.78。轮廓与配色均与休息装待机同源。

### 4. 实机验收（`tests/e2e/xiaoxi_calm_sleep_relax_size_verify.mjs` → `e2e/report.json`）

Edge headless、1280×720、DPR=1、mock `/api`、rest 穿搭，21 项检查全通过（`allOk=true`，0 失败请求 / 0 console error）：

| 场景 | 绘制源 | 目标矩形 | 画布像素包围盒（α>128） |
| --- | --- | --- | --- |
| 安静陪伴（preset=calm） | `Bitmap:1600x800` 格 (200,200) 眨眼帧 / (0,200) idle_1，200×200 | 128×128（`translate(x,y)` 内 -64,-120.96） | 62×112（呼吸采样 112–114），x 1201–1262，y 597–708 |
| 运动休闲第 0 帧 | `Bitmap:2688x1890` 格 (0,0)，336×378 | `1177,586,111,125` 整数 | 60×113，x 1203–1262，y 596–708 |
| 休息模式第 0 帧 | `Bitmap:1344x756` 格 (0,0)，336×378 | `1181,594,103,116` 整数 | 57×112，x 1206–1262，y 596–707 |

- 高度：|relax0 − 112.64| = 0.36px、|sleep0 − 112.64| = 0.64px，均在 1px 内并落在 calm 呼吸采样范围 [111, 115] 内；
- 顶/底边差：relax 1/0px，sleep 1/1px；绘制矩形中心 calm 1232.0 vs relax/sleep 1232.5（0.5px）；
- 实机剪影 IoU：calm–relax0 0.874、calm–sleep0 0.796；实机调色板交集：0.736 / 0.736；
- 运动休闲一轮 5.6s 后自动退出（`data-activity-mode=none`），休息模式 `data-activity-mode=rest`，截图见 `e2e/01-calm-rest-idle.png`…`04-sleep-loop.png`。

## 复跑方式

```bash
# 静态对比（只读 frontend/public 资源，重写 metrics.json 与 compare-calm-sleep-relax.png）
python docs/evidence/xiaoxi-calm-sleep-relax-20270101/compare_calm_sleep_relax.py

# 实机验收（需本地 Vite dev 运行在 127.0.0.1:5173）
node tests/e2e/xiaoxi_calm_sleep_relax_size_verify.mjs
node tests/e2e/xiaoxi_sleep_verify.mjs   # 已改为 rest 穿搭，13 项 checks 全 true
```

## 观察与建议（均不影响本次“一致”结论）

1. **sleep 固定图仅休息装**：`xiaoxi_sleep_verify.mjs` 原先前置 `study` 穿搭，在固定图按穿搭路由后失效，已改为 `rest` 穿搭（`wardrobeOutfit.v1='rest'`、等待 `/assets/outfits/rest/spritesheet_all.png`）。
2. **运动休闲跨穿搭**：40 帧补间动画目前所有穿搭共用休息装素材（见上文取舍）；若要求非休息装与当前穿搭安静陪伴“同服装”，需另补各穿搭放松动作素材或恢复按穿搭路由（当前实现未按穿搭区分）。
3. **整数矩形取整**：sleep 绘制矩形 `1181,594,103,116` 的脚底基线比 calm 高约 0.6px（像素包围盒底边 707 vs 708），在 1px 容差内；如需完全消除可把 `resolveXiaoXiSleepDrawRect` 的 y 取整改为按基线对齐取整。
4. **40 帧侧倾帧基线**：补间图 23–26、28–31 帧鞋底低于基线 2–5 行（画布 ≤1.7px），无裁切；若追求严格贴地可在合成脚本里对这几帧整体上移。
5. **宽度/头宽为姿态差异**：sleep 第 0 帧（抱被、低头看被子）画布内容宽 57px、头宽 56.7px，比 calm（62.7px）窄约 9–10%；relax 第 0 帧内容宽 60.5px、头宽 60.5px，比 calm 窄 2.3px（3.6%）。身高（本次对齐基准）一致，宽度差异来自抱被收臂/低头姿态，未做横向拉伸以免破坏比例。

## 产物清单

- `compare_calm_sleep_relax.py`、`metrics.json`、`compare-calm-sleep-relax.png`（同一 visualSize=128 参考站位下 calm 与 sleep 0–7 / relax 0–7 对照图，含脚底基线）
- `e2e/report.json`、`e2e/01-calm-rest-idle.png`、`e2e/02-relax-frame0.png`、`e2e/02b-relax-mid.png`、`e2e/03-sleep-frame0.png`、`e2e/04-sleep-loop.png`
- 测试脚本：`tests/e2e/xiaoxi_calm_sleep_relax_size_verify.mjs`（新增）、`tests/e2e/xiaoxi_sleep_verify.mjs`（前置穿搭改 rest）
