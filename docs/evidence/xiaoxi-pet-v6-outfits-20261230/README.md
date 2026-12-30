# 小析桌宠 v6 四套穿搭逐套切换验收（2026-12-30）

脚本：[`tests/e2e/xiaoxi_pet_v6_outfits_verify.mjs`](../../../tests/e2e/xiaoxi_pet_v6_outfits_verify.mjs)

## 方式

- 浏览器：本机 Edge（Playwright Core，headless），1440×900；真实登录 `student_a`，真实前后端 `5173 / 18080`。
- 测试前通过 `addInitScript` 设置：当前穿搭 `rest`、手动穿搭 `xiaoxi.pet.wardrobeManual.v1=1`、关闭散步（`xiaoxi.pet.patrol.v1=off`）。之后通过桌宠右键菜单的「切换穿搭」逐套切换，避免自动推荐覆盖和巡逻移动干扰位置比较。
- 顺序：`sport`（运动装）→ `training`（训练装）→ `review`（复习装）→ `rest`（休息装）；每套切换后截图并刷新一次验证持久化。
- 验证项：`data-pet-outfit`/`data-outfit-label`、localStorage 新旧键、目标 v6 图集 Image 加载、画布 Alpha 采样（每 50ms，检查切换期间无空白帧）、逻辑位置与 `.xiaoxi-fab` 底边（脚底锚点）前后差异、console/page error、页面横向溢出。
- 说明：运行模型不支持直接读图；截图已生成供人工目视复核，同时用像素差分确认四套近景不是重复画面。

## 结果（2026-12-30 20:30）

**自动断言 58/58 通过；console/page error 0；页面横向溢出 0。** 结果文件：[result.json](result.json)。

| v6 素材包 | 项目规范 id | 显示名 | 切换后 UI / localStorage | 目标图集（Image src） | 位置/底边跳变 | 画布最小非透明采样 | 刷新持久化 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `sport` | `sport` | 运动装 | `sport` / `sport` + `default-sport` | `/pet/outfits/sport/spritesheet_all.webp` | 0px / 0px / 0px（X/Y/底边） | 342（17 次采样） | UI、新旧键均正确 |
| `training` | `casual` | 训练装 | `casual` / `casual` + `training` | `/pet/outfits/training/spritesheet_all.webp` | 0px / 0px / 0px | 342（17 次采样） | UI、新旧键均正确 |
| `review` | `study` | 复习装 | `study` / `study` + `review` | `/pet/outfits/review/spritesheet_all.webp` | 0px / 0px / 0px | 342（19 次采样） | UI、新旧键均正确 |
| `rest` | `rest` | 休息装 | `rest` / `rest` + `rest` | `/pet/outfits/rest/spritesheet_all.webp` | 0px / 0px / 0px | 342（17 次采样） | UI、新旧键均正确 |

- 四套切换期间每次只加载目标穿搭的 v6 图集（`targetAtlasSrcLogged=true`；无默认图集/其它穿搭图集混入）。
- 四张近景图两两平均像素差 2.010–3.837（0–255 标度，详见 [image-diff.json](image-diff.json)），确认画面随穿搭变化而非重复。
- 切换前后桌宠逻辑坐标均为 `x=1344, y=792`，`.xiaoxi-fab` 底边差为 0；画布在切换窗口内每次采样均有角色像素，未出现空白帧。
- 页面横向溢出：`documentElement` 0、`body` 0。
- 刷新后四套均保持：`data-pet-outfit`、`xiaoxi.pet.wardrobeOutfit.v1`（规范 id）与 `xiaoxi.pet.outfit.v1`（legacy id）一致。

## 截图

逐套切换：

- [1440-sport.png](1440-sport.png) / [1440-sport-closeup.png](1440-sport-closeup.png)
- [1440-training.png](1440-training.png) / [1440-training-closeup.png](1440-training-closeup.png)
- [1440-review.png](1440-review.png) / [1440-review-closeup.png](1440-review-closeup.png)
- [1440-rest.png](1440-rest.png) / [1440-rest-closeup.png](1440-rest-closeup.png)

人工目视复核用总览图：[contact-sheet-2x2.png](contact-sheet-2x2.png)。

## 边界

- 当前模型不支持图像输入，不能对截图做主观目视确认；自动断言、画布采样与像素差分通过，截图仍建议人工查看。
- 只覆盖 Edge headless 1440×900；未覆盖 390 视口逐套切换、真机触屏、Firefox/Safari、深色主题、200% 缩放。
- 使用真实 `student_a` 登录会写入演示库的登录审计与本次桌宠状态/交互；未改后端 API、数据库、迁移、权限、评分逻辑或 AI 抽屉布局。
- 相关 E2E 结果：本轮执行时 `xiaoxi_assistant_edge_verify.mjs` 34/34、`xiaoxi_pet_living_verify.mjs` 62/62、`xiaoxi_pet_behavior_fps_verify.mjs` 57/57 通过；`xiaoxi_pet_wardrobe_verify.mjs` 存在既有脚本过期/状态相关失败（28/40 checks 通过 + 1 个超时，详见任务汇报）。
