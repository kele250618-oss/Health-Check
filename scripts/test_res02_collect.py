"""完全独立的内存数据和临时 XLSX，不加载项目证据。"""
import csv
import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from res02_collect import collect


def fixture(path, role, rows):
    header = '盲号 档案 易读性 相关性 准确性 引用 排序 摘要 建议 边界 事实核对 评价意见与错误原文 改进建议 本人签字 评价日期与时间'.split()
    book = f'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="评价{role}" r:id="a"/></sheets></workbook>'
    sheet = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    for n,row in enumerate([header,*rows],5):
        sheet += f'<row r="{n}">'
        for col,v in zip('BCDEFGHIJKLMNOP',row):
            if not v:
                continue
            if v == '=1':
                cell = '<f>1</f><v>1</v>'
            elif v.isdecimal():
                cell = f'<v>{v}</v>'
            else:
                cell = f'<v>{v}</v>'
            kind = 'n' if v.isdecimal() else 'str'
            sheet += f'<c r="{col}{n}" t="{kind}">{cell}</c>'
        sheet += '</row>'
    with ZipFile(path,'w') as z:
        z.writestr('xl/workbook.xml',book)
        z.writestr('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Id="a" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr('xl/worksheets/sheet1.xml',sheet+'</sheetData></worksheet>')
        z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')


class TestCollection(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.out = self.root/'synthetic'
        self.key = self.root/'key.json'
        self.mapping = [dict(code=f'V{i+1:02}',id=f'P{i%20+1:02}',source=('TEMPLATE','MODEL')[i//20]) for i in range(40)]
        self.rows = [[ [m['code'],m['id'],str(1+2*j if i==0 else 4),'5','3',*(['是']*5),'','','','FIXTURE'+str(j),'45000']
                      for i,m in enumerate(self.mapping)] for j in range(2)]

    def execute(self):
        a,b = self.root/'a.xlsx',self.root/'b.xlsx'
        fixture(a,'甲',self.rows[0])
        fixture(b,'乙',self.rows[1][::-1])
        self.key.write_text(json.dumps({'blindMap':self.mapping}))
        return collect(a,b,self.key,self.out)

    def read(self,name):
        with (self.out/(name+'.csv')).open(encoding='utf-8-sig') as f:
            return list(csv.reader(f))

    def test_reversed_and_stats(self):
        self.rows[1][0][5]='否'
        self.assertEqual(self.execute(),0)
        detail = self.read('差异汇总')
        self.assertEqual(len(detail),41)
        self.assertEqual(detail[1][3:7],['1','3','2.0','2'])
        self.assertEqual(detail[1][-2:],['引用','易读性'])
        stats = self.read('论文统计表')
        self.assertEqual(len(stats),7)
        self.assertEqual(list(map(float,stats[1][2:])),[20,3.85,3.95,3.9,0.4472,0.1,19,0.95,1,20,19,19])
        self.assertEqual(float(stats[4][5]),4)
        with self.assertRaises(FileExistsError):
            self.execute()

    def reject(self,reason):
        self.assertGreater(self.execute(),0)
        self.assertIn(reason,str(self.read('校验清单')))
        self.assertEqual(len(list(self.out.iterdir())),1)

    def test_incomplete(self):
        self.rows[0][2][2]=''
        self.reject('缺评')

    def test_missing_row(self):
        self.rows[1].pop()
        self.reject('缺评整行')

    def test_duplicate(self):
        self.rows[1].append(self.rows[1][0])
        self.reject('重复盲号')

    def test_range(self):
        self.rows[0][0][2:5]=['0','6','2.5']
        self.assertEqual(self.execute(),3)
        self.assertFalse((self.out/'论文统计表.csv').exists())

    def test_sign(self):
        self.rows[0][2][13]=' '
        self.reject('有效签字')

    def test_same_person(self):
        for row in self.rows[1]:
            row[13]='FIXTURE0'
        self.reject('签字相同')

    def test_date(self):
        self.rows[0][0][14]='invalid'
        self.reject('日期时间')

    def test_case(self):
        self.rows[1][2][1]='P01'
        self.reject('档案不匹配')

    def test_check(self):
        self.rows[1][2][5]=''
        self.reject('须填是或否')

    def test_formula(self):
        self.rows[0][0][3]='=1'
        with self.assertRaisesRegex(ValueError,'公式'):
            self.execute()

    def test_key(self):
        self.mapping[0]['source']='MODEL'
        with self.assertRaises(ValueError):
            self.execute()


if __name__=='__main__':
    unittest.main()

