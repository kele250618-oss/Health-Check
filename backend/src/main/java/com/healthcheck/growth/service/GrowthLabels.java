package com.healthcheck.growth.service;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 综合提升平台展示文案与枚举字典（简体中文）。仅用于响应展示，不参与规则计算。
 */
public final class GrowthLabels {

    private GrowthLabels() {
    }

    public static final String P_PROFILE = "PROFILE";
    public static final String P_TRAINING = "TRAINING";
    public static final String P_NUTRITION = "NUTRITION";
    public static final String P_LOCATION = "LOCATION";

    public static final Map<String, String> PURPOSE_LABELS = ordered(
            "PROFILE", "体质画像与目标模拟",
            "TRAINING", "个性化训练计划与打卡",
            "NUTRITION", "饮食营养参考（校内外）与食堂选餐",
            "LOCATION", "附近运动场所定位");

    public static final Map<String, String> PURPOSE_DESC = ordered(
            "PROFILE", "读取你本人已发布的体测成绩，生成维度画像、优势与关注项，并支持只替换单项原始值的情景模拟（不写回成绩）。",
            "TRAINING", "依据体测结果、可用时段与器材生成一周训练计划，记录打卡、用力反馈与调整请求；可随时撤回。",
            "NUTRITION", "浏览后台食物营养库并组合校外就餐、外卖或自选食物的这一餐，查看合计营养与过敏原提示；也可自由输入校内外食物查询营养参考（不保存输入内容与这一餐组合）；在校内食堂吃饭时可按日期与餐次读取供应，结合本次预算与忌口筛选搭配。预算与忌口仅在本次请求使用，不保存。",
            "LOCATION", "仅在本次搜索时将你的浏览器定位坐标（WGS-84）转换为 GCJ-02 后查询附近运动场所，不保存你的实时经纬度；撤回后周边场所搜索立即不可用。");

    public static final Map<String, String> DIMENSION_LABELS = ordered(
            "SPEED", "速度",
            "EXPLOSIVE", "爆发力",
            "ENDURANCE", "耐力",
            "FLEXIBILITY", "柔韧性",
            "STRENGTH", "力量",
            "BODY", "身体形态");

    public static final Map<String, String> DIMENSION_NOTES = ordered(
            "SPEED", "以短距离计时项目为依据，用时越短表示表现越好。",
            "EXPLOSIVE", "以下肢跳跃距离项目为依据，距离越远表示表现越好。",
            "ENDURANCE", "以中长距离计时项目（1000 米/800 米跑）与肺活量等心肺耐力项目为依据，按各项目分别判定方向。",
            "FLEXIBILITY", "以柔韧性测量项目为依据。",
            "STRENGTH", "以上肢或核心力量项目为依据。",
            "BODY", "形态类指标单列，不参与优势/短板排名。");

    public static final Map<String, String> DIRECTION_LABELS = ordered(
            "LOWER", "越低越好（计时类）",
            "HIGHER", "越高越好（距离/次数类）",
            "RANGE", "区间型（不推断优劣方向）",
            "MIXED", "按各项目分别判定");

    public static final Map<String, String> SLOT_TIMES = ordered(
            "MORNING", "08:00",
            "AFTERNOON", "15:00",
            "EVENING", "19:00");

    public static final Map<String, String> SLOT_LABELS = ordered(
            "MORNING", "上午",
            "AFTERNOON", "下午",
            "EVENING", "晚上");

    public static final Map<String, String> VENUE_LABELS = ordered(
            "ANY", "任意场地",
            "TRACK", "田径场/跑道",
            "GYM", "健身房/体育馆",
            "FIELD", "室外场地",
            "DORM", "宿舍/室内");

    public static final Map<String, String> EQUIPMENT_LABELS = ordered(
            "NONE", "无需器材",
            "CONE", "标志桶",
            "ROPE", "跳绳",
            "BOX", "跳箱",
            "TREADMILL", "跑步机",
            "MAT", "垫子",
            "BAND", "弹力带",
            "DUMBBELL", "哑铃");

    public static final Map<String, String> PLAN_STATUS_LABELS = ordered(
            "ACTIVE", "执行中",
            "PAUSED", "已暂停",
            "FROZEN", "已冻结",
            "COMPLETED", "已完成",
            "CANCELLED", "已取消",
            "EXPIRED", "已过期");

    public static final Map<String, String> FREEZE_REASON_TEXT = ordered(
            "SCORE_REVISED", "已发布的体测成绩发生更正，原计划关联的评分版本已失效。请查看新成绩后重新生成计划。",
            "TEMPLATE_DISABLED", "计划中的训练模板已被下架，请重新预览并确认新的安排。",
            "CONSENT_WITHDRAWN", "已撤回训练相关授权，计划停止执行。重新授权后可生成新计划。",
            "NO_LONGER_ELIGIBLE", "当前不再满足自动下发训练的条件（如免测状态变化），计划已冻结。");

    public static final Map<String, String> PAUSE_REASON_LABELS = ordered(
            "DISCOMFORT", "训练中报告身体不适，系统已自动暂停后续任务",
            "MANUAL", "学生主动暂停训练计划");

    public static final Map<String, String> OUTCOME_LABELS = ordered(
            "DONE", "已完成",
            "PARTIAL", "部分完成",
            "SKIPPED", "跳过",
            "ABORTED", "中止");

    public static final Map<String, String> ADJUSTMENT_TYPE_LABELS = ordered(
            "LIGHTER", "较轻替代",
            "REST", "休息调整",
            "MANUAL", "人工调整",
            "RESUME", "恢复申请");

    public static final Map<String, String> ADJUSTMENT_STATUS_LABELS = ordered(
            "PENDING", "待处理",
            "APPROVED", "已通过",
            "REJECTED", "已驳回",
            "CANCELLED", "已取消");

    public static final Map<String, String> REVIEW_STATUS_LABELS = ordered(
            "PENDING_REVIEW", "待教师复核",
            "APPROVED", "已复核",
            "REJECTED", "已驳回",
            "REVOKED", "已撤回");

    public static final Map<String, String> FOOD_GROUP_LABELS = ordered(
            "STAPLE", "主食",
            "PROTEIN", "蛋白质来源",
            "VEGETABLE", "蔬菜",
            "MIXED", "复合菜");

    public static final Map<String, String> ALLERGEN_LABELS = ordered(
            "EGG", "蛋类",
            "SOY", "大豆",
            "PEANUT", "花生",
            "GLUTEN", "含麸质谷物",
            "MILK", "乳制品",
            "FISH", "鱼类",
            "SHELLFISH", "甲壳类",
            "NUTS", "坚果");

    public static final Map<String, String> MEAL_TYPE_LABELS = ordered(
            "BREAKFAST", "早餐",
            "LUNCH", "午餐",
            "DINNER", "晚餐");

    public static final Map<String, String> CROSS_CONTACT_LABELS = ordered(
            "NONE", "无交叉接触信息",
            "SHARED_EQUIPMENT", "共用厨具，可能交叉接触",
            "UNKNOWN", "交叉接触信息未知");

    /** 食物营养库类别（与食堂菜品食物组区分：允许水果、奶类、饮品、零食等校内外通用分类）。 */
    public static final Map<String, String> FOOD_CATEGORY_LABELS = ordered(
            "STAPLE", "主食",
            "PROTEIN", "蛋白质来源",
            "VEGETABLE", "蔬菜",
            "FRUIT", "水果",
            "DAIRY", "奶类",
            "DRINK", "饮品",
            "SNACK", "零食点心",
            "MIXED", "复合餐食",
            "OTHER", "其他");

    /** 食物营养库数据来源。 */
    public static final Map<String, String> FOOD_SOURCE_LABELS = ordered(
            "SEED", "预置数据",
            "ADMIN", "管理员录入",
            "LLM", "大模型检索");

    /** 营养查询条目来源。 */
    public static final Map<String, String> NUTRITION_ITEM_SOURCE_LABELS = ordered(
            "DISH", "菜品档案",
            "LIBRARY", "食物营养库",
            "MODEL", "大模型估算",
            "UNKNOWN", "未收录");

    public static String label(Map<String, String> map, String key) {
        if (key == null) {
            return "—";
        }
        return map.getOrDefault(key, key);
    }

    public static Map<String, String> ordered(String... kv) {
        Map<String, String> map = new LinkedHashMap<>();
        for (int i = 0; i + 1 < kv.length; i += 2) {
            map.put(kv[i], kv[i + 1]);
        }
        return java.util.Collections.unmodifiableMap(map);
    }
}