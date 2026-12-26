package com.healthcheck.growth.service;

/**
 * P3 独立决策函数：按指导书优先级顺序命中首条，决定打卡后的系统响应。
 * 纯函数，不访问数据库、不读取系统时间；不会自动提高训练强度。
 */
public final class GrowthDecisionPolicy {

    private GrowthDecisionPolicy() {
    }

    public record Decision(String code, String message, boolean pause, boolean ease, boolean manualReview) {
    }

    /**
     * 优先级：
     * 1. 不适或主动停止（ABORTED）→ 立即暂停；
     * 2. 跳过 → 保留原上限、可改期；
     * 3. 实际 RPE 高于模板上限 → 有已审核较轻替代则提供确认，否则转人工调整；
     * 4. 其余 → 维持安排，不自动升级。
     */
    public static Decision decide(String outcome, boolean discomfort, Integer rpe, int intensityHigh, boolean hasLighterAlternative) {
        if (discomfort) {
            return new Decision("PAUSE_DISCOMFORT",
                    "已收到身体不适反馈：请立即停止当前及后续训练，必要时寻求专业医疗帮助。系统已暂停本计划后续任务，不会自动恢复。",
                    true, false, false);
        }
        if ("ABORTED".equals(outcome)) {
            return new Decision("PAUSE_ABORTED",
                    "你主动中止了本次训练：后续任务已暂停，不会自动恢复；如为身体原因请及时告知教师。",
                    true, false, false);
        }
        if ("SKIPPED".equals(outcome)) {
            return new Decision("KEEP_ON_SKIP",
                    "已记录本次跳过：保留原强度上限，可改期到其他时段，不集中补量。",
                    false, false, false);
        }
        if (rpe != null && rpe > intensityHigh) {
            if (hasLighterAlternative) {
                return new Decision("EASE_WITH_ALTERNATIVE",
                        "本次自报用力程度（RPE " + rpe + "）高于模板上限（" + intensityHigh + "）：可选择已审核的较轻替代或休息，确认后才会调整下一次安排。",
                        false, true, false);
            }
            return new Decision("REQUEST_MANUAL",
                    "本次自报用力程度（RPE " + rpe + "）高于模板上限（" + intensityHigh + "），且没有已审核的较轻替代：可提交人工调整申请，由教师处理。",
                    false, false, true);
        }
        return new Decision("MAINTAIN",
                "反馈在模板用力范围内：维持原安排。若持续感觉轻松，可主动申请教师复核；系统不会自动增加训练强度。",
                false, false, false);
    }
}