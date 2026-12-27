# RES-01 与 RES-02 协调人回收与统计指南

**限协调人使用。** 只向每位参与者单独发送对应 ZIP。不要共享本指南、项目目录、协调人总表、原始系统快照、映射文件或统计输出。若参与者已经看过来源映射或答案，请记录情况并在正式评阅前处理盲评风险。

## 1. 分发和版本

- 当前分发版本为 **v2**。[甲卷 v2](evidence/res-distribution-v2/人工验收_甲卷_v2.zip)按 V01 至 V40 阅读。[乙卷 v2](evidence/res-distribution-v2/人工验收_乙卷_v2.zip)按 V40 至 V01 阅读。每包包含本人两份 Excel 和 00_填写说明.txt。旧版 res-distribution 仅留档。卷内文件名未变，请解压到新目录并在收件记录中注明版本。
- Excel 直接录入时，核算状态 D6:D40、等级 S6:S40、盲评整数分 D6:F45 和是非核对 G6:K45 已启用停止提示。错误时点“重试”后重新输入，异常核算行的等级留空。粘贴等操作可能绕过验证，其他数值范围、缺项及签核仍须用回收脚本校验。
- 核算采用 C01～C32 加 S01～S03。提供相同版本的《国家学生体质健康标准（2014年修订）》原表供独立查阅。系统对照以 docs/evidence/rule-audit-30.xlsx 为准，勿修改或分发。
- 双评采用 res02-live 的 V01～V40。每档案两份报告，20 组共 40 份。禁止混用早期 R 编号材料。协调人保管 docs/evidence/res02-live/coordinator.json。
- 分别告知截止时间、私密交回渠道和联系人。ZIP 未加密。参与者独立签核前不讨论答案，不能代签。签名和回收件不要提交 Git。

## 2. 接收与检查

每人交回两份同名 Excel。保留收到的原始文件及收件时间，另存工作副本。将四份副本置于当前用户主目录下的「人工验收回收/第01轮/收件」中。按实际轮次更改目录，避免覆盖历史材料。不要将空白包中的文件当作回收件。

核实本人身份、签名、日期时间、原始输入、分组、档案与报告文本未被改动。脚本检查签字字段和一致性，无法验证身份、全文未变或独立性。确认甲乙卷未互换，且两人签名不同。核算页每人 35 行，双评页每人 40 行。签名用文字，数据用最终值，保留原表中的核对公式。

## 3. 在项目根目录使用 PowerShell

需要 Python 3.10 以上，仅用标准库。以下命令优先使用 PATH 中的 Python，找不到时尝试本机 Codex 随附的解释器。先创建收件目录并放入副本。

```powershell
$round = Join-Path $HOME '人工验收回收/第01轮'
$inbox = Join-Path $round '收件'
New-Item -ItemType Directory -Force -Path $inbox | Out-Null
$python = (Get-Command python.exe -ErrorAction SilentlyContinue).Source
if (!$python) {
    $deps = Split-Path (Split-Path (Split-Path (Get-Command node.exe).Source))
    $python = Join-Path $deps 'python/python.exe'
}
& $python -V
```

确认四份文件到位后分别运行。每次指定全新输出目录。

```powershell
& $python -B scripts/res01_collect.py --a "$inbox/RES-01_独立核算_甲.xlsx" --b "$inbox/RES-01_独立核算_乙.xlsx" --out "$round/核算01"
if ($LASTEXITCODE -ne 0) { Write-Warning '核算未完成，请检查错误和校验清单' }

& $python -B scripts/res02_collect.py --a "$inbox/RES-02_独立盲评_甲.xlsx" --b "$inbox/RES-02_独立盲评_乙.xlsx" --key docs/evidence/res02-live/coordinator.json --out "$round/双评01"
if ($LASTEXITCODE -ne 0) { Write-Warning '双评未完成，请检查错误和校验清单' }
```

## 4. 纠错和统计

- 退出码非零时停止引用对应结果。结构或路径错误先看终端。数据异常查看「校验清单.csv」，仅向本人反馈需要补正的编号和字段，不提供答案或对照信息。本人补签后保留新旧两版，改用核算02或双评02等新目录重跑。
- 退出码为零后核对清单仅含表头，并同时看到「差异汇总.csv」「论文统计表.csv」。保留原始输出，在副本中写复核原因。卷别或签字异常不可由协调人自行改分处理。
- RES-01 应有 35 行明细、9 行统计。分开报告计划计分 30 例、计划异常 2 例、补测 3 例。逐项检查甲对系统、乙对系统和甲对乙的差异。总分差为前者减后者。比较总分和等级时核实可比数，缺失不按零计算。三方一致数按组取一次。
- RES-02 应有 40 行明细、6 行统计。两类报告各 20 份，分别报告易读性、相关性和准确性。均值与样本标准差基于逐份双人均分。同分率按 0～1 表示。复核绝对差至少 2 分及核对分歧，保留原评分。事实核对通过数不跨维度累加。
- 先完成两人的独立签核，再由协调人解盲。论文只使用核验后的脱敏统计和必要的匿名示例。记录版本、样本量、缺失与分歧处理，区分程序校验和人工结论。不要把合成测试当作研究结果。
