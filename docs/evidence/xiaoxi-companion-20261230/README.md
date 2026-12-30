# 小析互动与日程提醒 · 证据截图（2026-12-30）

> 对应功能：小析透明立绘去底板、悬停/右键/长按/键盘互动（摸摸头、今日日程、天气提醒、达标进度）、网页主动提醒与桌面端早晚提醒增强。  
> 功能、范围与未验证项详见 [小析互动与提醒_验收交接.md](../../小析互动与提醒_验收交接.md)；实现记录见 `docs/progress.md` / `docs/test-record.md` 2026-12-30 相应章节。  
> 截图由 `node tests/e2e/xiaoxi_companion_verify.mjs` 生成（Edge headless、虚构接口夹具、虚拟时钟、模拟 Notification；不连接真实数据库/天气/模型/系统通知中心）。脚本截图源目录为 `backend/target/xiaoxi-companion-verify/`，本目录保留 5 张代表图。

| 截图 | 场景 |
| --- | --- |
| [pet-1440.png](pet-1440.png) | 1440×900 卡通风格「摸摸头」互动气泡 |
| [reminder-1440.png](reminder-1440.png) | 1440×900 课前 15 分钟自动提醒（虚拟时钟，不预取成绩） |
| [schedule-390.png](schedule-390.png) | 390×844 触屏模拟（长按）查看今日日程 |
| [progress-320.png](progress-320.png) | 320×568 默认风格（无 PNG 头像）查看达标进度 |
| [desktop-pet.png](desktop-pet.png) | 桌面端预览悬停立绘切换表情 |

## 复验结果（lead，2026-12-30 12:15～12:25）

- `node tests/e2e/xiaoxi_companion_verify.mjs` → 退出码 0；**Web 1440×900 卡通、Web 390×844 卡通、Web 320×568 默认、桌面预览 normal / dnd / revoked / demo 共 7 场景全部 PASS**（`.runtime/lead-companion-e2e-20261230.log`；完整 13 张截图在 `backend/target/xiaoxi-companion-verify/`）。
- 前端全量 `npm test -- --run` → **66 文件 / 530 项通过**；`npm run typecheck`、`npm run build` 退出 0；桌面端 `npm run typecheck`、`npm run build` 退出 0。
- 边界：E2E 使用虚构夹具与虚拟时钟，不代表真实后端/高德/模型/系统通知联调；Tauri 原生构建因本机缺少 Cargo 未执行（`npm run tauri -- build --no-bundle` 退出 1）；未验证真实触屏长按、读屏/200% 缩放与真机。
