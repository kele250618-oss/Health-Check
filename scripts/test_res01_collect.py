"""完全独立的内存数据和临时 XLSX，不加载项目证据。"""
import csv
import json
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile
from res01_collect import collect


def fixture(path, role, rows):
    header = ('编号 分组 状态 BMIkg/m² BMI分 肺活量分 50米分 体前屈分 跳远分 力量分 耐力分 加权分 '
              '力量加分 耐力加分 加分合计 封顶扣减 总分 等级 异常项目 身高cm 体重kg 肺活量mL 50米秒 '
              '体前屈cm 跳远cm 力量次 耐力秒').split()
    header += ['引擎异常码'] if role=='系统结果' else ['标准表号或核算说明','核算人签字','核算日期与时间']
    book = f'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="{role}" r:id="a"/></sheets></workbook>'
    sheet = '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
    for n,row in enumerate([header,*rows],5):
        sheet += f'<row r="{n}">'
        for col,v in zip(list('BCDEFGHIJKLMNOPQRSTUVWXYZ')+['AA','AB','AC','AD','AE'],row):
            if not v:
                continue
            if v == '=1':
                cell = '<f>1</f><v>1</v>'
            elif v.isdecimal():
                cell = f'<v>{v}</v>'
            else:
                cell = f'<v>{v}</v>'
            kind = 'n' if v.isdecimal() or v.startswith('-2.') else 'str'
            sheet += f'<c r="{col}{n}" t="{kind}">{cell}</c>'
        sheet += '</row>'
    with ZipFile(path,'w') as z:
        z.writestr('xl/workbook.xml',book)
        z.writestr('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Id="a" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr('xl/worksheets/sheet1.xml',sheet+'</sheetData></worksheet>')
        z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')


def make_rows(role):
    rows = []
    for i in range(1,36):
        code = f'C{i:02}' if i<=32 else f'S{i-32:02}'
        row = [code,'UG2_F','计分','21.1',*['80']*7,'80','0','0','0','0','80','良好','',
               '165','57.5','2700','8.5','-2.2','168','0','220']
        if i in (30,31):
            row[2:] = ['缺项' if i==30 else '无效']+['']*15+['模拟项']+['']*8
        row += [''] if role=='系统结果' else ['模拟依据','TEST'+role,'45000.5']
        rows.append(row)
    return rows


class Synthetic(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.out = self.root/'out'
        self.a,self.b,self.s = [make_rows(n) for n in ('核算甲','核算乙','系统结果')]

    def run_case(self):
        paths = []
        for name,rows in [('核算甲',self.a),('核算乙',self.b[::-1]),('系统结果',self.s)]:
            paths.append(self.root/(name+'.xlsx'))
            fixture(paths[-1],name,rows)
        return collect(*paths,self.out)

    def read(self,name):
        with (self.out/(name+'.csv')).open(encoding='utf-8-sig') as f:
            return list(csv.reader(f))

    def reject(self,msg):
        self.assertGreater(self.run_case(),0)
        self.assertIn(msg,str(self.read('校验清单')))
        self.assertEqual(len(list(self.out.iterdir())),1)

    def test_stats(self):
        self.a[0][4]='85'
        self.b[1][16]='77'
        self.b[1][17]='及格'
        self.b[29][18]='模拟差异'
        self.a[34][23]='-1.5'
        self.assertEqual(self.run_case(),0)
        detail = self.read('差异汇总')
        self.assertEqual(len(detail),36)
        self.assertEqual(detail[1][11:13],['BMI分','0'])
        self.assertEqual(detail[2][14],'-3')
        self.assertEqual(detail[30][13:15],['异常项目',''])
        self.assertEqual(detail[35][11],'体前屈cm')
        stats = self.read('论文统计表')
        self.assertEqual(len(stats),10)
        self.assertEqual(stats[1][2:4],['30','29'])
        self.assertEqual(stats[2][9:12],['0.1000','3','29'])
        self.assertEqual(stats[3][-1],'28')
        self.assertEqual(stats[4][6:10],['0','','',''])
        self.assertEqual(stats[7][2:4],['3','2'])
        with self.assertRaises(FileExistsError):
            self.run_case()

    def test_status_disagreement(self):
        self.a[0][2:27]=self.a[29][2:27]
        self.assertEqual(self.run_case(),0)
        self.assertEqual(self.read('论文统计表')[1][5:7],['29','29'])

    def test_missing_field(self):
        self.a[0][8]=''
        self.reject('跳远分缺失')

    def test_excel_binary64(self):
        self.a[0][23]='-2.2000000000000002'
        self.assertEqual(self.run_case(),0)
        self.assertEqual(self.read('差异汇总')[1][-2],'是')

    def test_real_extra_decimal(self):
        self.a[0][23]='-2.21'
        self.reject('最多 1 位小数')

    def test_missing_row(self):
        self.b.pop()
        self.reject('缺少整行')

    def test_duplicate(self):
        self.a.append(self.a[0])
        self.reject('编号重复')

    def test_ranges(self):
        for idx,val in [(4,'101'),(5,'-1'),(6,'3.5'),(12,'11'),(13,'11'),(14,'21'),(16,'121'),(22,'6.79')]:
            self.a[0][idx]=val
        self.assertEqual(self.run_case(),8)

    def test_exception_zero(self):
        self.a[30][16]='0'
        self.reject('异常行不得')

    def test_exception_missing(self):
        self.b[29][18]=''
        self.reject('缺少异常项目')

    def test_signature(self):
        self.a[0][28]=' '
        self.reject('签字')

    def test_same_signer(self):
        for row in self.b:
            row[28]=self.a[0][28]
        self.reject('签字相同')

    def test_time(self):
        self.b[0][29]='bad'
        self.reject('核算时间')

    def test_group(self):
        self.b[0][1]='UG3_M'
        self.reject('分组与系统不符')

    def test_formula(self):
        self.a[0][4]='=1'
        with self.assertRaisesRegex(ValueError,'公式'):
            self.run_case()


if __name__=='__main__':
    unittest.main()

