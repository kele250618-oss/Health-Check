# 论文图形源文件

本目录保存 `docs/论文图形集.md` 所用图形的可编辑源文件。

## 源文件

- `fig2-1-role-use-cases.mmd`：图 2-1，Mermaid 13.0.0。
- `fig2-2-test-business-swimlane.mmd`：图 2-2，Mermaid 13.0.0。
- `fig3-1-architecture-fr06.html`：图 3-1，HTML/CSS 分层架构图，需用 Chromium/Edge 以 3× 像素密度截图导出。
- `fig4-1-report-generation-sequence.mmd`：图 4-1，Mermaid 13.0.0。
- `fig4-2-test-revision-state.mmd`：图 4-2，Mermaid 13.0.0。

## 渲染约定

- Mermaid 主题：`base`；字体：微软雅黑 / Noto Sans SC；主色：`#0E5C4F`；浅底：`#F7FAF9`；连线：`#7C8B87`。
- Mermaid 图导出同名 `.svg` 与 3× 像素密度 `.png`；架构图导出 3× 像素密度 `.png`（白底，含 32 px 外边距）。
- 架构图的 HTML/CSS 源文件不依赖 npm 项目，可直接在浏览器中打开；导出的 PNG 位于上级目录。

图号、章节位置和插入宽度需与论文定稿统一。源文件中的名称和说明按 2026-12-26 项目状态整理；如实现或论文提纲变化，请以论文正文和 `docs/fr06_execution_plan.md` 为准。
