"""RES-02 双评回收。Python 3.10+，只读 XLSX，输出新目录。"""
import argparse
import csv
import json
import posixpath
import re
import statistics as st
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from pathlib import Path
from zipfile import ZipFile, BadZipFile

HEAD = '盲号 档案 易读性 相关性 准确性 引用 排序 摘要 建议 边界 事实核对 评价意见与错误原文 改进建议 本人签字 评价日期与时间'.split()
TYPES = ('TEMPLATE', 'MODEL')
IDS = {f'V{i:02}' for i in range(1, 41)}
COLS = 'BCDEFGHIJKL MNOP'.replace(' ', '')


def mapping(path):
    raw = json.loads(path.read_text(encoding='utf-8-sig'))['blindMap']
    pairs = {r['code']: (r['id'], r['source']) for r in raw}
    expected = {(f'P{i:02}', t) for i in range(1, 21) for t in TYPES}
    if len(raw) != 40 or set(pairs) != IDS or set(pairs.values()) != expected:
        raise ValueError('协调人映射必须含 V01～V40，且每档案各一种来源')
    return pairs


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
        tabs = [s for s in book.findall('.//{*}sheet') if s.get('name') == '评价'+role]
        if len(tabs) != 1:
            raise ValueError('缺少唯一的评价'+role+'页')
        rid = next(v for k,v in tabs[0].attrib.items() if k.endswith('}id'))
        sheet = xml(posixpath.normpath(posixpath.join('xl', rel[rid])).lstrip('/'))
        strings = [rich(s) for s in xml('xl/sharedStrings.xml')] if 'xl/sharedStrings.xml' in z.namelist() else []
        rows = {}
        for c in sheet.findall('.//{*}sheetData/{*}row/{*}c'):
            match = re.fullmatch(r'([B-P])(\d+)', c.get('r',''))
            if not match:
                continue
            col, num = match[1], int(match[2])
            if num < 5 or (num > 5 and col == 'L'):
                continue
            if c.find('{*}f') is not None or c.get('t') in ('e','b'):
                raise ValueError(f'{role} {col}{num} 不接受公式、错误或布尔值')
            value = c.findtext('{*}v') or ''
            if c.get('t') == 's':
                value = strings[int(value)]
            elif c.get('t') == 'inlineStr':
                value = rich(c)
            if value.strip():
                row = rows.setdefault(num,{})
                if col in row:
                    raise ValueError(f'{role} {col}{num} 单元格重复')
                row[col] = value.strip()
        if [rows.get(5,{}).get(k) for k in COLS] != HEAD:
            raise ValueError('评价'+role+'表头不符合 V 版')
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


def validate(rows, role, pairs, errors):
    result = {}
    signatures = set()
    for n,r in rows.items():
        code = r.get('B','')
        def issue(message):
            errors.append([role,n,code if code in IDS else '',message])
        if code not in pairs:
            issue('盲号缺失或未知')
            continue
        if code in result:
            issue('重复盲号')
            continue
        if r.get('C') != pairs[code][0]:
            issue('档案不匹配')
        scores = []
        for k in 'DEF':
            v = r.get(k,'')
            if not re.fullmatch(r'[1-5](?:\.0+)?',v):
                issue(HEAD[COLS.index(k)]+('缺评' if not v else '须为1～5整数'))
            else:
                scores.append(int(v[0]))
        checks = [r.get(k) for k in 'GHIJK']
        for label,v in zip(HEAD[5:10],checks):
            if v not in ('是','否'):
                issue(label+'须填是或否')
        sign = re.sub(r'\s+', '', r.get('O','')).casefold()
        if sign in ('','未签','待签','无','-','n/a') or not re.search(r'[^\W\d_]',sign):
            issue('缺少有效签字')
        else:
            signatures.add(sign)
        if not valid_time(r.get('P','')):
            issue('签核日期时间缺失或无效')
        result[code] = (scores,checks)
    for missing in sorted(IDS-result.keys()):
        errors.append([role,'',missing,'缺评整行'])
    if len(signatures)>1:
        errors.append([role,'','','同一评价人签字不一致'])
    return result,signatures


def write_csv(folder, name, rows):
    with (folder/name).open('x', newline='',encoding='utf-8-sig') as out:
        csv.writer(out).writerows(rows)


def collect(a,b,key,out):
    pairs = mapping(key)
    errors = []
    left,sa = validate(read_sheet(a,'甲'),'甲',pairs,errors)
    right,sb = validate(read_sheet(b,'乙'),'乙',pairs,errors)
    if sa & sb:
        errors.append(['甲乙','','','两人签字相同'])
    out.mkdir(parents=True,exist_ok=False)
    write_csv(out,'校验清单.csv',[['评价人','行号','盲号','问题'],*errors])
    if errors:
        return len(errors)
    detail = [['盲号','档案','来源',*[h+x for h in HEAD[2:5] for x in ('甲','乙','双人均分','绝对差')],
               '甲核对','乙核对','核对分歧项','分差至少2分的维度']]
    summary = [['来源','维度','报告数','甲均值','乙均值','双人均值','样本标准差','平均绝对差','同分数','同分率','差≥2数','甲核对通过数','乙核对通过数','双方均通过数']]
    for code in sorted(pairs):
        x,c = left[code]
        y,d = right[code]
        detail.append([code,*pairs[code],*[v for i,j in zip(x,y) for v in (i,j,(i+j)/2,abs(i-j))],
                       *['通过' if '否' not in q else '未通过' for q in (c,d)],
                       '、'.join(h for h,i,j in zip(HEAD[5:10],c,d) if i!=j),
                       '、'.join(h for h,i,j in zip(HEAD[2:5],x,y) if abs(i-j)>=2)])
    for source in TYPES:
        subset = [r for r in detail[1:] if r[2]==source]
        for j,label in enumerate(HEAD[2:5]):
            x,y,means,gaps = zip(*(r[3+4*j:7+4*j] for r in subset))
            summary.append([source,label,len(subset),*[round(v,4) for v in
                (st.mean(x),st.mean(y),st.mean(means),st.stdev(means),st.mean(gaps))],
                gaps.count(0),gaps.count(0)/len(gaps),sum(g>=2 for g in gaps),
                *[sum(r[k]=='通过' for r in subset) for k in (15,16)],
                sum(r[15]==r[16]=='通过' for r in subset)])
    write_csv(out,'差异汇总.csv',detail)
    write_csv(out,'论文统计表.csv',summary)
    return 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('a','b','key','out'):
        parser.add_argument('--'+name, type=Path, required=True)
    args = parser.parse_args()
    try:
        count = collect(args.a,args.b,args.key,args.out)
    except (OSError,ValueError,KeyError,IndexError,TypeError,ET.ParseError,BadZipFile,StopIteration) as e:
        sys.exit('输入格式或输出路径错误，未完成统计。'+str(e))
    if count:
        sys.exit(f'{count} 项异常，请查看校验清单。未生成统计。')
    print('双评完整，已输出差异汇总和论文统计表。')

