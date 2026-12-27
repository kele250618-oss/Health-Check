# 通知中心极端长标题溢出修复（390 / 768）

- 日期：2026-12-28
- 页面：`/notifications`「已归档」页签（同样覆盖「全部」「未读」中的通知行）
- 视口：390×844、768×1024
- 方法：用 mock 通知数据（标题为连续长串）复现；未点击恢复/删除，未写入数据库。

## 问题

通知行标题 `.notice__title` 是横向 flex 子项，没有 `min-width:0` 和长串换行约束。遇到连续长标题时，标题撑宽整行：

| 视口 | 修复前页面横向溢出 | 修复前行 `scrollWidth/clientWidth` |
| --- | --- | --- |
| 390 | 1216 | 1573 / 324 |
| 768 | 842 | 1577 / 702 |

## 修复

- `NotificationCenter.vue`：`.notice__title` 增加 `min-width: 0; max-width: 100%; overflow-wrap: anywhere;`。
- `main.css`：全局长文本规则补充 `.page`，覆盖 `NotificationCenter`、`AdminAnnouncements`、`AdminOpsOverview` 三个未使用 `.page-wrap` 的页面。

## 修复后

| 视口 | 页面横向溢出 | 行 `scrollWidth/clientWidth` |
| --- | --- | --- |
| 390 | 0 | 324 / 324 |
| 768 | 0 | 702 / 702 |

截图：`before-390.png`、`after-390.png`、`before-768.png`、`after-768.png`。修复前截图通过临时恢复旧标题样式复现。
