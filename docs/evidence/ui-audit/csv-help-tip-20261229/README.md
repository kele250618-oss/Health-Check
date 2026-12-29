# CSV 导入说明改为统一页面说明帮助入口（2026-12-29）

- 页面：`/teacher/batches/1?tab=import`（教师端批次 → CSV 导入）
- 视口：1440×900、390×844
- 改动：`frontend/src/views/teacher/TeacherBatch.vue`。将“上传 CSV 预检与确认导入”标题下的普通段落改为项目统一的 `PageHelpTip`（标签“导入说明”），与“下载空白模板”并排放在标题右侧；同时补充 `.section-head__side` 布局样式。
- 文案保持原意与原文：
  `先预检再确认：预检列出每个错误所在行号；确认导入具备幂等性，同一预检编号重复提交只产生一组明细。`

## 验证

- 浏览器（Edge 无头，真实 5173 前端 + 18080 后端）：
  - 1440/390 均存在 1 个“查看导入说明”帮助按钮，`aria-label` 含完整说明文案；
  - 悬停后 tooltip 展示完整说明；
  - 页面横向溢出 0、body 横向溢出 0、无页面 JS 异常；“下载空白模板”按钮保持可见；
  - 标题下不再显示原来的普通说明段落。
- 布局：1440 下帮助入口在左、按钮在右且垂直居中；390 下两者同处标题右侧一行，未溢出。
- 单元测试：`TeacherBatchAppeals.test.ts` 11 项通过（新增导入说明帮助入口断言）；前端 typecheck 通过。
- 前端全量：`51 文件 / 361 项` 通过（`--maxWorkers=2`）；默认并发全量运行时 `NotificationCenter.test.ts` 结束后出现 2 条既有的 `requestAnimationFrame` 未处理拒绝（测试断言本身全部通过），限并发复跑干净通过。
- 构建：Vite build 成功，2449 modules。

截图：`csv-import-1440.png`、`csv-import-390.png`（页面）与 `csv-import-help-1440.png`、`csv-import-help-390.png`（悬停展开说明）。
