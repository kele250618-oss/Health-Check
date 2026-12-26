# 原始任务资料（归档）

本目录存放项目启动时提供的原始指导资料，**内容未做任何改动**，仅从根目录移入归档，便于根目录只保留工程与说明文件。

| 文件 | 说明 |
| --- | --- |
| `AI开发提示词.md` | 开发约束与角色提示词 |
| `01_任务指导书.md` / `.docx` | 任务指导书（Markdown 为设计来源，Word 为提交版） |
| `02_任务实现文件.md` / `.docx` | 任务实现文件（同上） |
| `build.ps1` | 在 Windows 上通过 Word 由 md 重新生成两份 docx 的脚本（会覆盖同名文件，**不是**应用启动脚本） |

## 使用说明

- 开发/评审前的阅读顺序：`docs/guides/AI开发提示词.md` → `01_任务指导书.md` → `02_任务实现文件.md` → `docs/progress.md`（见根目录 `AGENTS.md`）。
- 如需重新生成 Word 提交版，在**本目录**执行（脚本按当前目录读取 md 并输出同名 docx）：

  ```powershell
  cd docs\guides
  powershell -ExecutionPolicy Bypass -File .\build.ps1
  ```

  该操作会覆盖本目录下的 `01_任务指导书.docx` 与 `02_任务实现文件.docx`；未获明确要求时不要运行。
- 项目实际实现、运行方式与测试记录见根目录 `README.md` 与 `docs/` 下的其余文档。
