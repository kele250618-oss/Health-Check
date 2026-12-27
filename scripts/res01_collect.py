"""RES-01 核算回收，Python 3.10+。只读输入，输出到新目录。"""
import argparse
import csv
import hashlib
import posixpath
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
from zipfile import ZipFile, BadZipFile

SYSTEM = Path(__file__).resolve().parents[1]/'docs/evidence/rule-audit-30.xlsx'
SHA = '4db241a7cfE7808a1700740beded880856a8af2cf01f50b920f469a06c31f8d0'.lower()
MAIN = {f'C{i:02}' for i in range(1,33)}
EXTRA = {'S01','S02','S03'}
COLS = list('BCDEFGHIJKLMNOPQRSTUVWXYZ') + ['AA','AB','AC','AD','AE']
HEAD = ('编号 分组 状态 BMIkg/m² BMI分 肺活量分 50米分 体前屈分 跳远分 力量分 耐力分 加权分 '
        '力量加分 耐力加分 加分合计 封顶扣减 总分 等级 异常项目 身高cm 体重kg 肺活量mL 50米秒 '
        '体前屈cm 跳远cm 力量次 耐力秒').split()
LABEL = dict(zip(COLS,HEAD))
FIELDS = COLS[2:27]
NUM = [k for k in FIELDS if k not in ('D','S','T')]
LIMIT = {**dict.fromkeys('FGHIJKLM',100),'N':10,'O':10,'P':20,'Q':20,'R':120}
PREC = {**dict.fromkeys('E R U V X Y'.split(),1),'M':4,'Q':2}


def clean(text):
    return ''.join(text.split())


def read_sheet(path, role):
    with ZipFile(path) as z:
        if sum(x.file_size for x in z.infolist()) > 64_000_000:
            raise ValueError('工作簿解压后过大')
        def xml(name):
            return ET.fromstring(z.read(name))
        def rich(node):
            return ''.join(t.text or '' for t in node.iterfind('.//{*}t'))
        book = xml('xl/workbook.xml')
        props = book.find('{*}workbookPr')
        if props is not None and props.get('date1904') in ('1', 'true'):
            raise ValueError('请使用 Excel 1900 日期系统')
        rel = {x.get('Id'): x.get('Target') for x in xml('xl/_rels/workbook.xml.rels')}
        tabs = [s for s in book.findall('.//{*}sheet') if s.get('name') == role]
        if len(tabs) != 1:
            raise ValueError('缺少唯一的评价'+role+'页')
        rid = next(v for k,v in tabs[0].attrib.items() if k.endswith('}id'))
        sheet = xml(posixpath.normpath(posixpath.join('xl', rel[rid])).lstrip('/'))
        strings = [rich(s) for s in xml('xl/sharedStrings.xml')] if 'xl/sharedStrings.xml' in z.namelist() else []
        rows = {}
        for c in sheet.findall('.//{*}sheetData/{*}row/{*}c'):
            match = re.fullmatch(r'([B-Z]|A[A-E])(\d+)', c.get('r',''))
            if not match:
                continue
            col, num = match[1], int(match[2])
            if num < 5:
                continue
            if c.find('{*}f') is not None or c.get('t') in ('e','b'):
                raise ValueError(f'{role} {col}{num} 不接受公式、错误或布尔值')
            value = c.findtext('{*}v') or ''
            if c.get('t') == 's':
                value = strings[int(value)]
            elif c.get('t') == 'inlineStr':
                value = rich(c)
            elif (c.get('t','n') == 'n' and col in NUM and num > 5
                  and re.fullmatch(r'-?\d{1,10}\.\d{1,17}', value)):
                # Excel may serialize -2.2 as -2.2000000000000002.
                # Only collapse representations of the identical binary64 value.
                value = repr(float(value))
            if value.strip():
                row = rows.setdefault(num,{})
                if col in row:
                    raise ValueError(f'{role} {col}{num} 单元格重复')
                row[col] = value.strip()
        expected = HEAD + (['引擎异常码'] if role == '系统结果' else ['标准表号或核算说明','核算人签字','核算日期与时间'])
        if [clean(rows.get(5,{}).get(k,'')) for k in COLS[:len(expected)]] != expected:
            raise ValueError(role+'表头与 RES-01 不符')
        rows.pop(5)
        return rows


def valid_time(value):
    try:
        if re.fullmatch(r'\d+(\.\d+)?', value):
            dt = datetime(1899,12,30) + timedelta(days=float(value))
        else:
            if ':' not in value:
                return False
            dt = datetime.fromisoformat(value.replace('/', '-'))
        return dt.year >= 2000 and dt <= datetime.now(dt.tzinfo)
    except (ValueError, OverflowError):
        return False


def number(k, v):
    if not re.fullmatch(r'-?\d{1,10}(?:\.\d{1,15})?',v):
        raise ValueError('缺失或数字格式无效')
    n = Decimal(v)
    if k in LIMIT and not 0 <= n <= LIMIT[k]:
        raise ValueError(f'超出 0～{LIMIT[k]}')
    if k == 'AA' and n < 0 or k in ('E','U','V','W','X','Z','AB') and n <= 0:
        raise ValueError('测量值范围无效')
    digits = PREC.get(k,0)
    if n != round(n,digits):
        raise ValueError(f'最多 {digits} 位小数')
    return n


def validate(rows, role, required, errors):
    system = role == '系统结果'
    parsed, signs = {}, set()
    for line,r in rows.items():
        code = r.get('B','')
        def issue(msg):
            errors.append([role,line,code if code in MAIN|EXTRA else '',msg])
        if code not in MAIN|EXTRA:
            issue('未知或缺失编号')
            continue
        if code in parsed:
            issue('编号重复')
            continue
        parsed[code] = r
        if not re.fullmatch('UG[1-4]_[MF]',r.get('C','')):
            issue('分组缺失或无效')
        if not system:
            if not r.get('AC'):
                issue('缺少标准表号或核算说明')
            sign = clean(r.get('AD','')).casefold()
            if sign in ('待签','未签','无','n/a') or not re.search(r'[^\W\d_]',sign):
                issue('缺少有效签字')
            else:
                signs.add(sign)
            if not valid_time(r.get('AE','')):
                issue('核算时间缺失或无效')
        status = r.get('D')
        if status == '计分':
            if r.get('T'):
                issue('计分行应留空异常项目')
            if r.get('S') not in ('优秀','良好','及格','不及格'):
                issue('等级缺失或无效')
            for k in NUM:
                try:
                    r[k] = number(k,r.get(k,''))
                except ValueError as exc:
                    issue(LABEL[k]+str(exc))
        elif status in ('缺项','无效'):
            if not r.get('T'):
                issue('缺少异常项目')
            else:
                r['T'] = clean(r['T'])
            if any(k in r for k in NUM+['S']):
                issue('异常行不得填分数、等级或规范值')
        else:
            issue('状态缺失或无效')
    for code in sorted(required-parsed.keys()):
        errors.append([role,'',code,'缺少整行'])
    if len(signs)>1:
        errors.append([role,'','','签字不一致'])
    return parsed, signs


def compare(x,y):
    diff = '、'.join(LABEL[k] for k in FIELDS if x.get(k)!=y.get(k))
    delta = x['R']-y['R'] if 'R' in x and 'R' in y else None
    return diff,delta


def export(folder,name,rows):
    with (folder/name).open('x',encoding='utf-8-sig',newline='') as f:
        csv.writer(f).writerows(rows)


def collect(a,b,system,out):
    errors = []
    ref,_ = validate(read_sheet(system,'系统结果'),'系统结果',MAIN|EXTRA,errors)
    left,sa = validate(read_sheet(a,'核算甲'),'核算甲',MAIN|EXTRA,errors)
    right,sb = validate(read_sheet(b,'核算乙'),'核算乙',MAIN|EXTRA,errors)
    if sa & sb:
        errors.append(['甲乙','','','签字相同'])
    for role,book in [('甲',left),('乙',right)]:
        for code in ref.keys() & book.keys():
            if book[code].get('C') != ref[code].get('C'):
                errors.append([role,'',code,'分组与系统不符'])
    out.mkdir(parents=True,exist_ok=False)
    export(out,'校验清单.csv',[['工作表','行号','案例','问题'],*errors])
    if errors:
        return len(errors)
    names = ['甲对系统','乙对系统','甲对乙']
    detail = [['案例','分组',*[p+k for p in ('系统','甲','乙') for k in ('状态','总分','等级')],
               *[p+k for p in names for k in ('差异字段','总分差')],'三方全字段一致','差异原因（待复核）']]
    stats = [['范围','比较','案例数','全字段一致数','全字段一致率','状态一致数','可比总分数',
              '总分一致数','总分一致率','平均绝对误差','最大绝对误差','等级一致数','等级一致率','三方全字段一致数']]
    for title,ids in [('计划计分',MAIN-{'C30','C31'}),('计划异常',{'C30','C31'}),('补测',EXTRA)]:
        comparisons = []
        for code in sorted(ids):
            s,x,y = ref[code],left[code],right[code]
            pairs = [(x,s),(y,s),(x,y)]
            results = [compare(u,v) for u,v in pairs]
            comparisons.append((pairs,results))
            detail.append([code,s['C'],*[r.get(k) for r in (s,x,y) for k in 'DRS'],
                           *[v for result in results for v in result],
                           '是' if all(not d for d,_ in results) else '否',''])
        for i,name in enumerate(names):
            match = status = grade = triple = 0
            gaps = []
            for pairs,results in comparisons:
                u,v = pairs[i]
                diff,gap = results[i]
                match += not diff
                triple += all(not d for d,_ in results)
                status += u['D']==v['D']
                if gap is not None:
                    gaps.append(abs(gap))
                    grade += u['S']==v['S']
            n = len(gaps)
            stats.append([title,name,len(ids),match,round(match/len(ids),6),status,n,
                          gaps.count(0) if n else None,round(gaps.count(0)/n,6) if n else None,
                          round(sum(gaps)/n,4) if n else None,max(gaps,default=None),
                          grade if n else None,round(grade/n,6) if n else None,triple])
    export(out,'差异汇总.csv',[detail[0],*sorted(detail[1:])])
    export(out,'论文统计表.csv',stats)
    return 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ('a','b','out'):
        parser.add_argument('--'+key,required=True,type=Path)
    args = parser.parse_args()
    try:
        if hashlib.sha256(SYSTEM.read_bytes()).hexdigest()!=SHA:
            sys.exit('系统原件哈希不匹配，请核实版本')
        if args.a.samefile(args.b):
            sys.exit('请分别提供两份独立签核文件')
        count = collect(args.a,args.b,SYSTEM,args.out)
    except (OSError,ValueError,KeyError,IndexError,ET.ParseError,BadZipFile,StopIteration) as exc:
        sys.exit('输入或输出异常，统计未完成。'+str(exc))
    if count:
        sys.exit(f'{count} 项校验异常，详见校验清单。未生成统计。')
    print('已生成差异汇总与论文统计表，请核对差异后引用。')

