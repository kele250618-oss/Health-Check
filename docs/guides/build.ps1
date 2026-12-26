$ErrorActionPreference='Stop'
$base=(Get-Location).Path
$word=New-Object -ComObject Word.Application
$word.Visible=$false
$word.DisplayAlerts=0
try {
foreach($file in '01_任务指导书','02_任务实现文件'){
if(!(Test-Path "$file.md")){continue}
$d=$word.Documents.Add()
$d.PageSetup.PaperSize=7
$d.PageSetup.LeftMargin=66
$d.PageSetup.RightMargin=66
$d.PageSetup.TopMargin=62
$d.PageSetup.BottomMargin=60
$d.Sections.Item(1).Footers.Item(1).PageNumbers.Add(2)|Out-Null
$s=$word.Selection
foreach($line in (Get-Content "$file.md" -Encoding UTF8)){
if(!$line){continue}
if($line.StartsWith('# ') -and $s.Start -gt 0){$s.InsertBreak(7)}
$s.Font.NameFarEast='微软雅黑'
$s.Font.Name='Calibri'
$s.Font.Size=11
$s.Font.Bold=0
$s.Font.Color=0x463424
$s.ParagraphFormat.SpaceBefore=0
$s.ParagraphFormat.SpaceAfter=6
$s.ParagraphFormat.LineSpacingRule=4
$s.ParagraphFormat.LineSpacing=19
if($line.StartsWith('# ')){$s.Font.Size=21;$s.Font.Bold=1;$s.ParagraphFormat.LineSpacing=34}
if($line.StartsWith('##')){$s.Font.Size=14;$s.Font.Bold=1;$s.Font.Color=0x817307;$s.ParagraphFormat.SpaceBefore=9;$s.ParagraphFormat.LineSpacing=23}
$s.TypeText($line.TrimStart('#',' '))
$s.TypeParagraph()
}
$d.Repaginate()
Write-Output "$file pages $($d.ComputeStatistics(2))"
$d.SaveAs2("$base/$file.docx",16)
$d.Close(0)
}
}finally{$word.Quit(0)}


