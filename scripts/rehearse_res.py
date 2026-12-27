"""Isolated RES CLI rehearsal. No signed files or statistics are retained."""
import csv
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
E = ROOT/'docs/evidence'
S = ROOT/'scripts'


def hashes():
    return {p:hashlib.sha256(p.read_bytes()).digest() for folder in
            [E/'res-distribution', E/'res-distribution-v2', E/'res02-live', E] for p in folder.glob('*')
            if p.is_file() and (folder != E or p.suffix=='.xlsx')}


def csv_rows(out, name):
    with (out/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.reader(f))[1:]


def run(tmp):
    for role in '甲乙':
        with ZipFile(E/'res-distribution-v2'/f'人工验收_{role}卷_v2.zip') as z:
            assert set(z.namelist())=={'00_填写说明.txt',f'RES-01_独立核算_{role}.xlsx',f'RES-02_独立盲评_{role}.xlsx'}
            assert not z.testzip()
            z.extractall(tmp/role)
    (tmp/'.synthetic').write_text('SYNTHETIC')
    (tmp/'scripts').mkdir()
    (tmp/'docs/evidence').mkdir(parents=True)
    shutil.copy(E/'rule-audit-30.xlsx',tmp/'docs/evidence')
    key=tmp/'key.json'
    shutil.copy(E/'res02-live/coordinator.json',key)
    future=datetime.now().strftime('%Y-%m-%d 23:59:59.999999')
    if '--excel' in sys.argv:
        subprocess.run(['pwsh','-NoProfile','-STA','-File',S/'res_excel_check.ps1'],cwd=tmp,check=True)
    else:
        subprocess.run(['node',S/'res_fixture.mjs',future],cwd=tmp,check=True,stdout=subprocess.DEVNULL)
    for n in (1,2):
        cli=Path(shutil.copy(S/f'res0{n}_collect.py',tmp/'scripts'))
        def invoke(tag,out):
            def file(role):
                if tag=='blank':
                    return next((tmp/role).glob(f'RES-0{n}*.xlsx'))
                return tmp/f"TEST-{n}{role}{tag if role=='甲' else 'ok'}.xlsx"
            cmd=[sys.executable,'-B','-X','utf8',cli,'--a',file('甲'),'--b',file('乙'),'--out',out]
            if n==2:
                cmd+=['--key',key]
            return subprocess.run(cmd,cwd=tmp,capture_output=True,encoding='utf8')
        out=tmp/f'good{n}'
        result=invoke('ok',out)
        if result.returncode and (out/'校验清单.csv').exists():
            print(csv_rows(out,'校验清单')[:3])
        assert result.returncode==0,result.stderr
        assert not csv_rows(out,'校验清单')
        d=csv_rows(out,'差异汇总')
        t=csv_rows(out,'论文统计表')
        if n==1:
            assert (len(d),len(t))==(35,9)
            assert d[0][0]=='C01' and float(d[0][16])==10
            assert t[2][2:4]==['30','29'] and float(t[2][9])==0.3333
            assert t[5][6:10]==['0','','',''] and t[8][3]=='2'
            assert d[32][15]=='体前屈cm' and float(d[32][16])==0
            for row in d:
                if row[0] not in ('C30','C31'):
                    assert float(row[12])==80-float(row[3])
        else:
            assert (len(d),len(t))==(40,6)
            assert all(r[3:7]==['2','4','3.0','2'] and r[-2]=='引用' for r in d)
            for i in [0,3]:
                assert list(map(float,t[i][2:]))==[20,2,4,3,0,2,0,0,20,20,0,0]
                assert float(t[i+1][9])==1
        assert invoke('ok',out).returncode and csv_rows(out,'论文统计表')==t
        print('RES',n,'OK',len(d),len(t),'overwrite blocked')
        for tag in ('blank','bad','future'):
            dest=tmp/f'{tag}{n}'
            result=invoke(tag,dest)
            assert result.returncode!=0,(n,tag,'unexpected acceptance')
            assert [p.name for p in dest.iterdir()]==['校验清单.csv'],result.stderr
            errors=csv_rows(dest,'校验清单')
            assert errors
            if tag=='bad':
                for word in (['重复','签字','分组','120','缺失','异常行'] if n==1 else ['重复','签字','档案','整数','缺评','须填']):
                    assert word in str(errors),word
            if tag=='future':
                assert len(errors)==1 and '时间' in str(errors)
            print('RES',n,tag,'blocked',len(errors))
    key.write_text(json.dumps({'blindMap':[]}))
    assert invoke('ok',tmp/'wrongkey').returncode and not (tmp/'wrongkey').exists()
    print('wrong key blocked')


if __name__=='__main__':
    if not __debug__:
        sys.exit('Run without -O')
    before=hashes()
    try:
        with tempfile.TemporaryDirectory(prefix='res-rehearsal-') as folder:
            run(Path(folder))
    finally:
        assert before==hashes()
        print(len(before),'hashes unchanged')

