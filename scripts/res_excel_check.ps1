# Run only through rehearse_res.py --excel
$ErrorActionPreference='Stop'
$root=(Get-Location).Path
if ((Split-Path $root -Leaf) -notlike 'res-rehearsal-*' -or (Get-Content .synthetic -Raw) -ne 'SYNTHETIC') {throw 'Expected private rehearsal folder'}
function Test-ExcelRule($sheet,$address,$kind,$valid,$invalid) {
    $cell=$sheet.Range($address)
    $v=$cell.Validation
    if ($v.Type -ne $kind -or ($kind -eq 3 -and !$v.InCellDropdown)) { throw "Validation missing $address" }
    foreach($value in $valid) {
        $cell.Value2=[string]$value
        if (!$v.Value) {throw "Valid value rejected $address"}
    }
    $cell.Value2=[string]$invalid
    if ($v.Value) {throw "Invalid value accepted $address"}
    $cell.ClearContents() | Out-Null
    if (!$v.ShowError -or $v.AlertStyle -ne 1 -or !$v.ErrorMessage) { throw "NO_STOP $address" }
}
function Test-ExcelSheet($s,$n,$last) {
    if($n -eq 1){
        Test-ExcelRule $s "D$last" 3 @('计分','缺项','无效') '错误'
        Test-ExcelRule $s "S$last" 3 @('优秀','良好','及格','不及格') '错误'
    } else {
        foreach($col in 'D','E','F'){ Test-ExcelRule $s "$col$last" 1 @(1.0,5.0) 2.5 }
        foreach($col in 'G','H','I','J','K'){ Test-ExcelRule $s "$col$last" 3 @('是','否') '错误' }
    }
}
$excel=New-Object -ComObject Excel.Application
try {
    $excel.Visible=$false
    $excel.DisplayAlerts=$false
    $excel.EnableEvents=$false
    $excel.AutomationSecurity=3
    Write-Output "Excel $($excel.Version) build $($excel.Build) $($excel.Path)"
    foreach($role in '甲','乙'){
        foreach($n in 1,2){
            $path=(Get-ChildItem -LiteralPath $role -Filter "RES-0$n*.xlsx").FullName
            $book=$excel.Workbooks.Open($path,0,$false)
            if($book.ReadOnly -or $book.Worksheets.Count -ne ($n+2)){throw 'Open failed'}
            $name=if($n -eq 1){"核算$role"}else{"评价$role"}
            $s=$book.Worksheets.Item($name)
            $end=if($n -eq 1){40}else{45}
            Test-ExcelSheet $s $n 6
            Test-ExcelSheet $s $n $end
            $regions=if($n -eq 1){@('D6:D40','S6:S40')}else{@('D6:F45','G6:K45')}
            foreach($region in $regions){
                $rule=$s.Range($region).Validation
                if(!$rule.ShowError -or $rule.AlertStyle -ne 1 -or !$rule.ErrorMessage){throw "Stop missing: $region"}
            }
            $s.Range('B2').Value2='SYNTHETIC 演练无效'
            $sig="SYNTHETIC-$role"
            for($i=6;$i -le $end;$i++){
                $id=$s.Range("B$i").Value2
                if($n -eq 1){
                    if($id -eq 'C30' -or $id -eq 'C31'){
                        $s.Range("D$i").Value2=$(if($id -eq 'C30'){'缺项'}else{'无效'})
                        $s.Range("T$i").Value2=$(if($id -eq 'C30'){'50米'}else{'跳远'})
                    }else{
                        $low=$role -eq '乙' -and $id -eq 'C01'
                        $v=if($low){70.0}else{80.0}
                        $grade=if($low){'及格'}else{'良好'}
                        $y=if($role -eq '乙' -and $id -eq 'S01'){-1.1}else{-2.2}
                        $vals=@('计分',21.1,$v,$v,$v,$v,$v,$v,$v,$v,0.0,0.0,0.0,0.0,$v,$grade,$null,165.0,57.5,2700.0,8.5,$y,168.0,0.0,220.0)
                        $s.Range("D$i`:AB$i").Value2=[object[]]$vals
                    }
                    $s.Range("AC$i`:AE$i").Value2=[object[]]@('SYNTHETIC',$sig,45000.5)
                }else{
                    $score=if($role -eq '甲'){2.0}else{4.0}
                    $answer=if($role -eq '甲'){'是'}else{'否'}
                    $s.Range("D$i`:K$i").Value2=[object[]]@($score,3.0,5.0,$answer,'是','是','是','是')
                    $s.Range("O$i`:P$i").Value2=[object[]]@($sig,45000.5)
                }
            }
            $excel.CalculateFull()
            $dest=Join-Path $root "TEST-$n${role}ok.xlsx"
            $book.SaveAs($dest,51)
            $book.Close($false)
            $book=$excel.Workbooks.Open($dest,0,$false)
            $s=$book.Worksheets.Item($name)
            foreach($region in $regions){
                $rule=$s.Range($region).Validation
                if(!$rule.ShowError -or $rule.AlertStyle -ne 1){throw "Stop validation failed: $region"}
            }
            if($n -eq 2){
                $expected=if($role -eq '甲'){'通过'}else{'未通过'}
                foreach($row in 6..45){
                    if($s.Range("L$row").Value2 -ne $expected){throw "Formula error L$row"}
                }
            }
            Write-Output "$name reopened: $($s.Range('D6').Value2)"
            if($role -eq '甲'){
                $date=if($n -eq 1){'AE6'}else{'P6'}
                $s.Range($date).Value2=[string]([datetime]::Today.AddDays(1).ToOADate())
                $book.SaveCopyAs((Join-Path $root "TEST-${n}甲future.xlsx"))
                $s.Range($date).Value2='45000.5'
                $s.Range('B6').Value2=$s.Range('B7').Value2
                $s.Range('C11').Value2='WRONG'
                $s.Range('F10').ClearContents()|Out-Null
                if($n -eq 1){
                    $s.Range('R8').Value2='121'
                    $s.Range('AD9').ClearContents()|Out-Null
                    $s.Range('R35').Value2='0'
                } else {
                    $s.Range('E8').Value2='6'
                    $s.Range('O9').ClearContents()|Out-Null
                    $s.Range('G12').ClearContents()|Out-Null
                }
                $book.SaveCopyAs((Join-Path $root "TEST-${n}甲bad.xlsx"))
            }
            Test-ExcelSheet $s $n $end
            $book.Close($false)
        }
    }
}finally{
    $excel.Workbooks.Close()
    $excel.Quit()
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($excel)
}
