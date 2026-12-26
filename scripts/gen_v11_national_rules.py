# -*- coding: utf-8 -*-
"""
生成 V11 迁移脚本：国家学生体质健康标准（2014年修订）大学组正式评分规则。

数据来源：
  1. 四川农业大学体育学院《国家学生体质健康标准》评分表（2014年修订）
     https://ytxy.sicau.edu.cn/info/1042/5509.htm
  2. 天津科技大学体育教学部 评分表 PDF（交叉核对）
     http://tiyu.tust.edu.cn/docs/2023-09/fd9d381781604a8a9d0aca70abc125f8.pdf

换算口径（大学组，与正式规则集 notes 保持一致）：
  - 权重：BMI 15%、肺活量 15%、50 米 20%、坐位体前屈 10%、立定跳远 10%、
          引体向上(男)/1 分钟仰卧起坐(女) 10%、1000 米(男)/800 米(女) 20%。
  - HIGHER_BETTER：区间 [阈值_i, 阈值_{i+1}) 得对应分；低于最低档阈值记 0 分；
    坐位体前屈首段下限取 -100 以覆盖负值。
  - LOWER_BETTER（计时，左闭右开）：按录入精度步长 δ 上移一位，
    100 分档 [0, t100+δ)，其余 [t_{prev}+δ, t_s+δ)，最低分档 [t20+δ, ∞)。
  - BMI：区间型，男女正常区间不同，单位 kg/m²。
  - 加分：按原始值分档（男引体向上、男 1000 米、女仰卧起坐、女 800 米），
    每个档次 1~10 分，封顶 20 分；总分封顶 120 分。
  - 等级：优秀 ≥90，良好 80~89.9，及格 60~79.9，不及格 <60。
运行：python scripts/gen_v11_national_rules.py
输出：backend/src/main/resources/db/migration/V11__national_standard_rule_set.sql
"""
from __future__ import annotations

import json
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "backend" / "src" / "main" / "resources" / "db" / "migration" / "V11__national_standard_rule_set.sql"

SCORES20 = [100, 95, 90, 85, 80, 78, 76, 74, 72, 70, 68, 66, 64, 62, 60, 50, 40, 30, 20, 10]
SCORES_PULLUP = [100, 95, 90, 85, 80, 76, 72, 68, 64, 60, 50, 40, 30, 20, 10]

GROUPS = ["UG1_M", "UG2_M", "UG3_M", "UG4_M", "UG1_F", "UG2_F", "UG3_F", "UG4_F"]
GROUP_WEIGHTS = {
    "bmi": "0.1500",
    "vital_capacity": "0.1500",
    "run50": "0.2000",
    "sit_reach": "0.1000",
    "jump": "0.1000",
    "pullup": "0.1000",
    "situp": "0.1000",
    "run1000": "0.2000",
    "run800": "0.2000",
}

# ---------- 单项指标评分表（按分数从高到低列出各分档的“门槛值”） ----------
THRESH = {
    "UG1_M": {
        "vital_capacity": [5040, 4920, 4800, 4550, 4300, 4180, 4060, 3940, 3820, 3700, 3580, 3460, 3340, 3220, 3100, 2940, 2780, 2620, 2460, 2300],
        "run50": ["6.7", "6.8", "6.9", "7.0", "7.1", "7.3", "7.5", "7.7", "7.9", "8.1", "8.3", "8.5", "8.7", "8.9", "9.1", "9.3", "9.5", "9.7", "9.9", "10.1"],
        "sit_reach": ["24.9", "23.1", "21.3", "19.5", "17.7", "16.3", "14.9", "13.5", "12.1", "10.7", "9.3", "7.9", "6.5", "5.1", "3.7", "2.7", "1.7", "0.7", "-0.3", "-1.3"],
        "jump": [273, 268, 263, 256, 248, 244, 240, 236, 232, 228, 224, 220, 216, 212, 208, 203, 198, 193, 188, 183],
        "pullup": [19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5],
        "run1000": [197, 202, 207, 214, 222, 227, 232, 237, 242, 247, 252, 257, 262, 267, 272, 292, 312, 332, 352, 372],
    },
    "UG3_M": {
        "vital_capacity": [5140, 5020, 4900, 4650, 4400, 4280, 4160, 4040, 3920, 3800, 3680, 3560, 3440, 3320, 3200, 3030, 2860, 2690, 2520, 2350],
        "run50": ["6.6", "6.7", "6.8", "6.9", "7.0", "7.2", "7.4", "7.6", "7.8", "8.0", "8.2", "8.4", "8.6", "8.8", "9.0", "9.2", "9.4", "9.6", "9.8", "10.0"],
        "sit_reach": ["25.1", "23.3", "21.5", "19.9", "18.2", "16.8", "15.4", "14.0", "12.6", "11.2", "9.8", "8.4", "7.0", "5.6", "4.2", "3.2", "2.2", "1.2", "0.2", "-0.8"],
        "jump": [275, 270, 265, 258, 250, 246, 242, 238, 234, 230, 226, 222, 218, 214, 210, 205, 200, 195, 190, 185],
        "pullup": [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6],
        "run1000": [195, 200, 205, 212, 220, 225, 230, 235, 240, 245, 250, 255, 260, 265, 270, 290, 310, 330, 350, 370],
    },
    "UG1_F": {
        "vital_capacity": [3400, 3350, 3300, 3150, 3000, 2900, 2800, 2700, 2600, 2500, 2400, 2300, 2200, 2100, 2000, 1960, 1920, 1880, 1840, 1800],
        "run50": ["7.5", "7.6", "7.7", "8.0", "8.3", "8.5", "8.7", "8.9", "9.1", "9.3", "9.5", "9.7", "9.9", "10.1", "10.3", "10.5", "10.7", "10.9", "11.1", "11.3"],
        "sit_reach": ["25.8", "24.0", "22.2", "20.6", "19.0", "17.7", "16.4", "15.1", "13.8", "12.5", "11.2", "9.9", "8.6", "7.3", "6.0", "5.2", "4.4", "3.6", "2.8", "2.0"],
        "jump": [207, 201, 195, 188, 181, 178, 175, 172, 169, 166, 163, 160, 157, 154, 151, 146, 141, 136, 131, 126],
        "situp": [56, 54, 52, 49, 46, 44, 42, 40, 38, 36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16],
        "run800": [198, 204, 210, 217, 224, 229, 234, 239, 244, 249, 254, 259, 264, 269, 274, 284, 294, 304, 314, 324],
    },
    "UG3_F": {
        "vital_capacity": [3450, 3400, 3350, 3200, 3050, 2950, 2850, 2750, 2650, 2550, 2450, 2350, 2250, 2150, 2050, 2010, 1970, 1930, 1890, 1850],
        "run50": ["7.4", "7.5", "7.6", "7.9", "8.2", "8.4", "8.6", "8.8", "9.0", "9.2", "9.4", "9.6", "9.8", "10.0", "10.2", "10.4", "10.6", "10.8", "11.0", "11.2"],
        "sit_reach": ["26.3", "24.4", "22.4", "21.0", "19.5", "18.2", "16.9", "15.6", "14.3", "13.0", "11.7", "10.4", "9.1", "7.8", "6.5", "5.7", "4.9", "4.1", "3.3", "2.5"],
        "jump": [208, 202, 196, 189, 182, 179, 176, 173, 170, 167, 164, 161, 158, 155, 152, 147, 142, 137, 132, 127],
        "situp": [57, 55, 53, 50, 47, 45, 43, 41, 39, 37, 35, 33, 31, 29, 27, 25, 23, 21, 19, 17],
        "run800": [196, 202, 208, 215, 222, 227, 232, 237, 242, 247, 252, 257, 262, 267, 272, 282, 292, 302, 312, 322],
    },
}

ITEMS = {
    # code: (unit, decimal_places)
    "bmi": ("kg/m²", 1),
    "weight": ("kg", 1),
    "height": ("cm", 1),
    "vital_capacity": ("mL", 0),
    "run50": ("s", 1),
    "sit_reach": ("cm", 1),
    "jump": ("cm", 0),
    "pullup": ("次", 0),
    "situp": ("次", 0),
    "run1000": ("s", 0),
    "run800": ("s", 0),
}

HIGHER_BETTER = {"vital_capacity", "sit_reach", "jump", "pullup", "situp"}
LOWER_BETTER = {"run50", "run1000", "run800"}


def d2(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"))


def fmt(value) -> str:
    return f"{d2(value):.2f}"


def higher_better_bands(item: str, values, scores):
    """高优项：低于最低档阈值 → 0 分；首段下限坐位体前屈取 -100，其余取 0。"""
    ths = [Decimal(str(v)) for v in reversed(values)]
    scs = list(reversed(scores))
    assert len(ths) == len(scs)
    assert all(ths[i] < ths[i + 1] for i in range(len(ths) - 1)), (item, ths)
    floor = Decimal("-100") if item == "sit_reach" else Decimal("0")
    bands = [(floor, ths[0], 0)]
    for i, score in enumerate(scs):
        upper = ths[i + 1] if i + 1 < len(ths) else None
        bands.append((ths[i], upper, score))
    return bands


def lower_better_bands(values, scores, step: str):
    """低优项（计时）：分数从高到低，阈值为“该分档最大用时”。"""
    ths = [Decimal(str(v)) for v in values]
    assert len(ths) == len(scores)
    assert all(ths[i] < ths[i + 1] for i in range(len(ths) - 1)), ths
    delta = Decimal(step)
    bands = []
    prev = None
    for i, score in enumerate(scores):
        lower = Decimal("0") if prev is None else prev + delta
        upper = ths[i] + delta if i + 1 < len(ths) else None
        bands.append((lower, upper, score))
        prev = ths[i]
    return bands


def bmi_bands(sex: str):
    normal_low = Decimal("17.9") if sex == "M" else Decimal("17.2")
    return [
        (Decimal("0"), normal_low, 80),
        (normal_low, Decimal("24.0"), 100),
        (Decimal("24.0"), Decimal("28.0"), 80),
        (Decimal("28.0"), None, 60),
    ]


def build_group_rules(group: str):
    family = group[:3]  # UG1/UG2/UG3/UG4
    # 大一、大二共用一张表，大三、大四共用一张表
    table_family = {"UG1": "UG1", "UG2": "UG1", "UG3": "UG3", "UG4": "UG3"}[family]
    key = table_family + "_" + group[-1]
    table = THRESH[key]
    sex = group[-1]
    rules = []  # (group, item, unit, lower, upper, points, weight)
    for lower, upper, points in bmi_bands(sex):
        rules.append((group, "bmi", ITEMS["bmi"][0], lower, upper, points, GROUP_WEIGHTS["bmi"]))
    for item, values in table.items():
        if item in HIGHER_BETTER:
            scores = SCORES_PULLUP if item == "pullup" else SCORES20
            bands = higher_better_bands(item, values, scores)
        elif item in LOWER_BETTER:
            step = "0.1" if item == "run50" else "1"
            bands = lower_better_bands(values, SCORES20, step)
        else:
            raise AssertionError(item)
        unit = ITEMS[item][0]
        for lower, upper, points in bands:
            rules.append((group, item, unit, lower, upper, points, GROUP_WEIGHTS[item]))
    return rules


def bonus_rules():
    """国标大学组加分表：按原始值档次加分（1~10 分/项，总分封顶 20 分）。"""
    def tiers_min(base, steps):
        return [{"minValue": base + s, "bonusPoints": i + 1} for i, s in enumerate(steps)]
    def tiers_max(base, steps):
        return [{"maxValue": base - s, "bonusPoints": i + 1} for i, s in enumerate(steps)]

    rules = []
    # 男生引体向上：大一/大二 100 分标准 19 次，大三/大四 20 次，每超 1 次 +1 分，最高 +10 分
    rules.append({"itemCode": "pullup", "groupCodes": ["UG1_M", "UG2_M"], "tiers": tiers_min(19, list(range(1, 11)))})
    rules.append({"itemCode": "pullup", "groupCodes": ["UG3_M", "UG4_M"], "tiers": tiers_min(20, list(range(1, 11)))})
    # 男生 1000 米：大一/大二 100 分标准 197s，大三/大四 195s
    speed1000_m = [4, 8, 12, 16, 20, 23, 26, 29, 32, 35]
    rules.append({"itemCode": "run1000", "groupCodes": ["UG1_M", "UG2_M"], "tiers": tiers_max(197, speed1000_m)})
    rules.append({"itemCode": "run1000", "groupCodes": ["UG3_M", "UG4_M"], "tiers": tiers_max(195, speed1000_m)})
    # 女生 1 分钟仰卧起坐：大一/大二 100 分标准 56 次，大三/大四 57 次
    extra_situp_f = [2, 4, 6, 7, 8, 9, 10, 11, 12, 13]
    rules.append({"itemCode": "situp", "groupCodes": ["UG1_F", "UG2_F"], "tiers": tiers_min(56, extra_situp_f)})
    rules.append({"itemCode": "situp", "groupCodes": ["UG3_F", "UG4_F"], "tiers": tiers_min(57, extra_situp_f)})
    # 女生 800 米：大一/大二 100 分标准 198s，大三/大四 196s
    speed800_f = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]
    rules.append({"itemCode": "run800", "groupCodes": ["UG1_F", "UG2_F"], "tiers": tiers_max(198, speed800_f)})
    rules.append({"itemCode": "run800", "groupCodes": ["UG3_F", "UG4_F"], "tiers": tiers_max(196, speed800_f)})
    return rules


def formal_config():
    return {
        "cap": 120,
        "maxBonus": 20,
        "grades": [
            {"minTotal": 90, "grade": "优秀"},
            {"minTotal": 80, "grade": "良好"},
            {"minTotal": 60, "grade": "及格"},
            {"minTotal": 0, "grade": "不及格"},
        ],
        "bonus": bonus_rules(),
        "derived": [
            {
                "itemCode": "bmi",
                "formula": "BMI",
                "components": [
                    {"itemCode": "weight", "factor": 1},
                    {"itemCode": "height", "factor": 1},
                ],
            }
        ],
    }


def main():
    lines = []
    lines.append("-- =====================================================================")
    lines.append("-- V11 国家学生体质健康标准（2014年修订）大学组正式评分规则")
    lines.append("-- 1) users 增加 sex/grade（按“年级 + 性别”分组套用国标评分表）")
    lines.append("-- 2) items 增加 allow_non_positive（坐位体前屈可为负；引体向上/仰卧起坐可为 0 次）")
    lines.append("-- 3) results.value 允许负值（坐位体前屈）")
    lines.append("-- 4) 写入国标大学组正式规则集 GB_2014：8 个分组（UG1~UG4 × M/F）")
    lines.append("-- 数据来源：四川农业大学体育学院《国家学生体质健康标准》评分表（2014年修订），")
    lines.append("--   并交叉核对该标准正式附表；本文件由 scripts/gen_v11_national_rules.py 生成。")
    lines.append("-- =====================================================================")
    lines.append("")
    lines.append("-- 1. 学生性别与年级 ----")
    lines.append("ALTER TABLE users")
    lines.append("    ADD COLUMN sex VARCHAR(10) NULL COMMENT '性别：MALE 男 / FEMALE 女（仅学生使用）' AFTER display_name,")
    lines.append("    ADD COLUMN grade VARCHAR(10) NULL COMMENT '年级：UG1~UG4 大学一至四年级（仅学生使用）' AFTER sex,")
    lines.append("    ADD CONSTRAINT chk_users_sex CHECK (sex IS NULL OR sex IN ('MALE','FEMALE')),")
    lines.append("    ADD CONSTRAINT chk_users_grade CHECK (grade IS NULL OR grade IN ('UG1','UG2','UG3','UG4'));")
    lines.append("")
    lines.append("-- 2. 允许 0 或负值的项目 ----")
    lines.append("ALTER TABLE items ADD COLUMN allow_non_positive TINYINT(1) NOT NULL DEFAULT 0")
    lines.append("    COMMENT '是否允许录入 0 或负数（国标：坐位体前屈可为负，引体向上/仰卧起坐 0 次为有效成绩）' AFTER direction;")
    lines.append("UPDATE items SET allow_non_positive = 1 WHERE code IN ('sit_reach', 'pullup', 'situp');")
    lines.append("")
    lines.append("-- 3. results.value 允许负值（原 chk_results_value 要求 value > 0，无法录入坐位体前屈负值） ----")
    lines.append("ALTER TABLE results DROP CHECK chk_results_value;")
    lines.append("ALTER TABLE results ADD CONSTRAINT chk_results_value CHECK (value > -1000);")
    lines.append("")
    lines.append("-- 4. 国标大学组正式规则集 ----")
    cfg_json = json.dumps(formal_config(), ensure_ascii=False, separators=(",", ":"))
    assert "'" not in cfg_json
    notes = ("国标大学组：BMI 15% + 肺活量 15% + 50米 20% + 坐位体前屈 10% + 立定跳远 10% + "
             "引体向上(男)/仰卧起坐(女) 10% + 1000米(男)/800米(女) 20%；单项低于最低档阈值记 0 分；"
             "BMI 保留 1 位小数；附加分按加分表分档（每项最高 10 分、合计封顶 20 分），总分封顶 120 分；"
             "等级：优秀≥90、良好 80~89.9、及格 60~79.9、不及格<60。")
    lines.append("INSERT INTO rule_sets (code, name, version, source, scope, rounding_mode, status, is_demo, formal_config, notes, created_by, published_by, published_at)")
    lines.append("VALUES ('GB_2014', '国家学生体质健康标准（2014年修订）大学组', 1,")
    lines.append("        '《国家学生体质健康标准（2014年修订）》（教体艺〔2014〕5号）', '大学一至四年级（UG1~UG4 × 男/女，共 8 组）',")
    lines.append("        'SUM_HALF_UP_1', 'ENABLED', 0,")
    lines.append("        '" + cfg_json + "',")
    lines.append("        '" + notes + "', 1, 1, CURRENT_TIMESTAMP(3));")
    lines.append("")
    lines.append("SET @gb := (SELECT id FROM rule_sets WHERE code = 'GB_2014' AND version = 1);")
    lines.append("")
    lines.append("INSERT INTO rules (rule_set_id, group_code, item_code, unit, range_lower, range_upper, points, weight) VALUES")
    rows = []
    for group in GROUPS:
        for (g, item, unit, lower, upper, points, weight) in build_group_rules(group):
            upper_sql = "NULL" if upper is None else fmt(upper)
            rows.append(f"    (@gb, '{g}', '{item}', '{unit}', {fmt(lower)}, {upper_sql}, {fmt(points)}, {weight})")
    lines.append(",\n".join(rows) + ";")
    lines.append("")
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")

    total = sum(len(build_group_rules(g)) for g in GROUPS)
    print(f"written {OUT} rules={total}")
    for g in GROUPS:
        gr = build_group_rules(g)
        per_item = {}
        for (_, item, _, _, _, _, _) in gr:
            per_item[item] = per_item.get(item, 0) + 1
        print(g, len(gr), per_item)


def sanity():
    """抽样核对国标原表。"""
    ug1m = {r[1]: r for r in build_group_rules("UG1_M")}
    bands = [r for r in build_group_rules("UG1_M") if r[1] == "run1000"]
    assert bands[0][3] == Decimal("0.00") and bands[0][4] == Decimal("198.00") and bands[0][5] == 100
    assert bands[1][3] == Decimal("198.00") and bands[1][4] == Decimal("203.00") and bands[1][5] == 95
    assert bands[-1][4] is None and bands[-1][5] == 10
    sit = [r for r in build_group_rules("UG1_M") if r[1] == "sit_reach"]
    assert sit[0][3] == Decimal("-100.00") and sit[0][4] == Decimal("-1.30") and sit[0][5] == 0
    assert sit[1][5] == 10 and sit[-1][5] == 100 and sit[-1][4] is None
    r50 = [r for r in build_group_rules("UG1_M") if r[1] == "run50"]
    assert r50[0][4] == Decimal("6.80") and r50[1][3] == Decimal("6.80") and r50[1][4] == Decimal("6.90")
    bmi = [r for r in build_group_rules("UG1_M") if r[1] == "bmi"]
    assert [(fmt(r[3]), fmt(r[4]) if r[4] is not None else "None", r[5]) for r in bmi] == [
        ("0.00", "17.90", 80), ("17.90", "24.00", 100), ("24.00", "28.00", 80), ("28.00", "None", 60)]
    print("sanity ok", ug1m)


if __name__ == "__main__":
    sanity()
    main()