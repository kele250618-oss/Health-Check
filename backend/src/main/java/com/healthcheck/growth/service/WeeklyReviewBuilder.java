package com.healthcheck.growth.service;

import com.healthcheck.growth.domain.PlanSession;
import com.healthcheck.growth.domain.SessionLog;
import com.healthcheck.growth.dto.PlanDtos;
import com.healthcheck.growth.dto.ReviewDtos;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * P5 周报规则引擎（纯函数）：只根据当周计划、打卡与自报负荷计算事实，
 * 生成统计卡、候选结论模板与候选建议。候选唯一时直接规则渲染；多候选才交给模型在候选内选择。
 * 不根据 BMI 或体测成绩计算热量/减重目标，也不生成“自动加量”类表述。
 */
public final class WeeklyReviewBuilder {

    private WeeklyReviewBuilder() {
    }

    public record Choice(String id, String text) {
    }

    public record BuilderInput(LocalDate weekStart, LocalDate today, String planStatus, String goalItemName,
                               List<PlanSession> sessions, Map<Long, SessionLog> logsBySessionId,
                               List<ReviewDtos.RetestRow> retestRows, boolean retestProvided, boolean retestComparable,
                               String retestNote, PlanDtos.PrescriptionSourceView prescriptionSource) {
        public BuilderInput(LocalDate weekStart, LocalDate today, String planStatus, String goalItemName,
                            List<PlanSession> sessions, Map<Long, SessionLog> logsBySessionId,
                            List<ReviewDtos.RetestRow> retestRows, boolean retestProvided, boolean retestComparable,
                            String retestNote) {
            this(weekStart, today, planStatus, goalItemName, sessions, logsBySessionId, retestRows, retestProvided,
                    retestComparable, retestNote, null);
        }
    }

    public record BuiltReview(ReviewDtos.WeekStatsView stats, List<ReviewDtos.CardView> cards,
                              LinkedHashMap<String, String> facts, List<Choice> templateChoices,
                              List<Choice> tipChoices, boolean modelNeeded, String defaultTemplateId,
                              String defaultTipId, List<String> notices) {
    }

    public static String percent(Double rate) {
        if (rate == null) {
            return "暂无到期任务";
        }
        double pct = rate * 100.0;
        BigDecimal rounded = BigDecimal.valueOf(pct).setScale(1, RoundingMode.HALF_UP).stripTrailingZeros();
        return rounded.toPlainString() + "%";
    }

    public static BuiltReview build(BuilderInput in) {
        LocalDate weekEnd = in.weekStart().plusDays(6);
        List<PlanSession> sessions = in.sessions() == null ? List.of() : in.sessions();
        Map<Long, SessionLog> logs = in.logsBySessionId() == null ? Map.of() : in.logsBySessionId();

        int scheduleCount = 0;
        int due = 0;
        int done = 0, partial = 0, skipped = 0, aborted = 0, logged = 0;
        int discomfortCount = 0;
        int plannedMinutes = 0;
        int actualMinutesSum = 0;
        boolean anyActualMinutes = false;
        int loadSum = 0;
        boolean anyLoad = false;
        boolean loadComplete = true;
        Integer firstDiscomfortSessionDay = null;

        for (PlanSession s : sessions) {
            if (!"CANCELLED".equals(s.getStatus())) {
                scheduleCount++;
                plannedMinutes += s.getDurationMinutes() == null ? 0 : s.getDurationMinutes();
            }
            SessionLog log = logs.get(s.getId());
            boolean isDue = !"CANCELLED".equals(s.getStatus()) && !s.getSessionDate().isAfter(in.today());
            if (isDue) {
                due++;
            }
            if (log == null) {
                continue;
            }
            logged++;
            if (isDue) {
                switch (log.getOutcome()) {
                    case "DONE" -> done++;
                    case "PARTIAL" -> partial++;
                    case "SKIPPED" -> skipped++;
                    case "ABORTED" -> aborted++;
                    default -> {
                    }
                }
            }
            if (Boolean.TRUE.equals(log.getDiscomfort())) {
                discomfortCount++;
                if (firstDiscomfortSessionDay == null) {
                    firstDiscomfortSessionDay = s.getWeekDay();
                }
            }
            if (!"SKIPPED".equals(log.getOutcome())) {
                if (log.getActualMinutes() == null || log.getRpe() == null) {
                    loadComplete = false;
                } else {
                    loadSum += log.getActualMinutes() * log.getRpe();
                    anyLoad = true;
                }
            }
            if (log.getActualMinutes() != null) {
                actualMinutesSum += log.getActualMinutes();
                anyActualMinutes = true;
            }
        }
        Double rate = due == 0 ? null : (double) done / (double) due;
        ReviewDtos.WeekStatsView stats = new ReviewDtos.WeekStatsView(in.weekStart(), weekEnd, sessions.size(), logged,
                due, scheduleCount, done, partial, skipped, aborted, rate == null ? null : round4(rate), percent(rate),
                plannedMinutes, anyActualMinutes ? actualMinutesSum : null, anyLoad ? loadSum : null, loadComplete,
                due > 0);

        LinkedHashMap<String, String> facts = new LinkedHashMap<>();
        facts.put("F_DUE", "当周已到期且未取消的课次数：" + due);
        facts.put("F_DONE", "当周已完成课次数：" + done);
        facts.put("F_PARTIAL", "当周部分完成课次数（单列，不计入完成率）：" + partial);
        facts.put("F_RATE", "完成率（已完成 ÷ 到期未取消）：" + percent(rate));
        if (skipped > 0) {
            facts.put("F_SKIPPED", "当周跳过课次数：" + skipped);
        }
        if (anyLoad) {
            facts.put("F_LOAD", "自报负荷（分钟×RPE）合计：" + loadSum + " 参考单位");
        }
        if (discomfortCount > 0) {
            facts.put("F_DISCOMFORT", "本周有 " + discomfortCount + " 次打卡报告身体不适，相关计划已按规则暂停");
        }
        boolean retestUsable = in.retestProvided() && in.retestComparable() && in.retestRows() != null && !in.retestRows().isEmpty();
        if (retestUsable) {
            facts.put("F_RETEST", "复测对比：共 " + in.retestRows().size() + " 个项目可比较");
        }

        List<ReviewDtos.CardView> cards = new ArrayList<>();
        // 完成情况
        String completionBody;
        String completionTone;
        if (due == 0) {
            completionBody = "本周暂无到期任务，不计算完成率。";
            completionTone = "muted";
        } else {
            completionBody = "到期 " + due + " 次，已完成 " + done + " 次，完成率 " + percent(rate) + "；部分完成 "
                    + partial + " 次单列，不计入完成率。";
            completionTone = rate != null && rate >= 1.0 ? "good" : (rate != null && rate >= 0.5 ? "neutral" : "warn");
        }
        cards.add(new ReviewDtos.CardView("CARD_COMPLETION", "完成情况", completionBody, completionTone));
        // 打卡构成
        String attendance = "已打卡 " + logged + " 次：完成 " + done + "、部分完成 " + partial + "、跳过 " + skipped
                + "、中止 " + aborted + "。";
        if (discomfortCount > 0) {
            attendance += "其中 " + discomfortCount + " 次报告身体不适，系统已优先暂停后续任务。";
        }
        cards.add(new ReviewDtos.CardView("CARD_ATTENDANCE", "打卡与身体反馈", attendance,
                discomfortCount > 0 || aborted > 0 ? "warn" : "neutral"));
        // 自报负荷
        String loadBody;
        if (!anyLoad) {
            loadBody = "本周暂无完整的自报负荷记录（分钟×RPE）。";
        } else {
            loadBody = "自报负荷合计 " + loadSum + " 参考单位（Σ 实际分钟 × RPE）。"
                    + (loadComplete ? "" : "部分打卡缺少时长或 RPE，合计不完整。")
                    + "该数值仅为自报参考，不是医学指标，也不能与其他同学比较。";
        }
        cards.add(new ReviewDtos.CardView("CARD_LOAD", "自报负荷", loadBody, loadComplete ? "neutral" : "warn"));
        // 改期
        if (skipped > 0) {
            cards.add(new ReviewDtos.CardView("CARD_RESCHEDULE", "跳过与改期",
                    "本周跳过 " + skipped + " 次。跳过保留上限，可在允许范围内改期补回，不会自动增加训练量。", "neutral"));
        }
        // 复测对比
        if (in.retestProvided()) {
            String text;
            if (retestUsable) {
                List<String> parts = new ArrayList<>();
                for (ReviewDtos.RetestRow row : in.retestRows()) {
                    parts.add(row.itemName() + "：" + row.rawText() + "（得分 " + row.pointsText() + "）");
                }
                text = String.join("；", parts) + "。仅展示两次已发布且可比较的成绩差值，不推断原因。";
                cards.add(new ReviewDtos.CardView("CARD_RETEST", "复测对比", text, "neutral"));
            } else {
                text = "所选两次成绩不可比，不展示变化。" + (in.retestNote() == null || in.retestNote().isBlank() ? "" : "原因：" + in.retestNote());
                cards.add(new ReviewDtos.CardView("CARD_RETEST", "复测对比", text, "muted"));
            }
        }
        // 训练指南来源追溯（仅引用已确认计划固化的快照）
        if (in.prescriptionSource() != null) {
            PlanDtos.PrescriptionSourceView rx = in.prescriptionSource();
            StringBuilder sourceText = new StringBuilder();
            sourceText.append("本周计划由已审核训练指南 #").append(rx.prescriptionId()).append(" 生成");
            if (rx.reviewerName() != null && !rx.reviewerName().isBlank()) {
                sourceText.append("（复核教师：").append(rx.reviewerName()).append("）");
            }
            if (rx.guideSummary() != null && !rx.guideSummary().isBlank()) {
                sourceText.append("；").append(rx.guideSummary());
            }
            if (rx.safetySummary() != null && !rx.safetySummary().isBlank()) {
                sourceText.append("；安全提示：").append(rx.safetySummary());
            }
            sourceText.append("。");
            facts.put("F_PRESCRIPTION_SOURCE", sourceText.toString());
            cards.add(new ReviewDtos.CardView("CARD_PRESCRIPTION_SOURCE", "训练指南来源",
                    sourceText.toString(), "neutral"));
        }
        // 下一步
        cards.add(new ReviewDtos.CardView("CARD_NEXT", "下周提示",
                "系统不会自动增加训练强度。如出现不适或负荷偏高，优先选择休息或已审核的较轻替代，并联系任课教师。", "neutral"));

        // 候选结论与建议
        List<Choice> templates = new ArrayList<>();
        List<Choice> tips = new ArrayList<>();
        String quick = remainSummary(done, due, partial, skipped, logged);
        if (due == 0) {
            templates.add(new Choice("TPL_NO_DUE", "本周暂无到期任务，无需计算完成率。可按当前节奏安排下周训练。"));
            tips.add(new Choice("TIP_KEEP", "保持当前节奏，系统不会自动增加训练强度。"));
        } else if (rate != null && rate >= 1.0) {
            templates.add(new Choice("TPL_FULL", "本周到期的 " + due + " 次训练全部完成，可按既定节奏保持，无需加量。"
                    + (partial > 0 ? "另有 " + partial + " 次部分完成已单列。" : "")));
            tips.add(new Choice("TIP_KEEP", "保持当前节奏，系统不会自动增加训练强度。"));
        } else if (rate != null && rate >= 0.5) {
            templates.add(new Choice("TPL_MOST", "本周到期 " + due + " 次，完成 " + done + " 次，完成率 " + percent(rate)
                    + "；" + quick + "未完成的任务可在保留上限内改期补回，系统不会自动加量。"));
            tips.add(new Choice("TIP_SCHEDULE", "下周优先选择能稳定执行的时段，减少临时改期。"));
            tips.add(new Choice("TIP_KEEP", "保持当前节奏，未完成的课次按可用时段改期补回即可。"));
        } else if (rate != null && rate > 0) {
            templates.add(new Choice("TPL_LOW", "本周到期 " + due + " 次，仅完成 " + done + " 次，完成率 " + percent(rate)
                    + "；" + quick + "建议下周优先选择能坚持的时段。"));
            templates.add(new Choice("TPL_LOW_RESTART", "本周完成 " + done + " / " + due + " 次到期训练（" + percent(rate)
                    + "），" + quick + "可先把训练拆到更短的可用时段，优先恢复出勤。"));
            tips.add(new Choice("TIP_SCHEDULE", "下周优先选择能稳定执行的时段，减少临时改期。"));
            tips.add(new Choice("TIP_TALK", "如连续未完成，请与任课教师沟通调整目标或时段。"));
        } else {
            templates.add(new Choice("TPL_NONE", "本周到期的 " + due + " 次训练均未完成，" + quick + "建议先与任课教师沟通调整时段或目标。"));
            templates.add(new Choice("TPL_NONE_RESTART", "本周暂无已完成记录（到期 " + due + " 次），可从下一周选择压力最小的时段重新安排。"));
            tips.add(new Choice("TIP_TALK", "如连续未完成，请与任课教师沟通调整目标或时段。"));
            tips.add(new Choice("TIP_REST", "如打卡时出现身体不适或自报负荷偏高，请优先选择休息或已审核的较轻替代，并联系教师。"));
        }
        if (discomfortCount > 0) {
            // 存在身体不适反馈时，候选建议限定为休息/联系教师两类，避免模型建议继续训练
            tips.clear();
            tips.add(new Choice("TIP_REST", "如打卡时出现身体不适或自报负荷偏高，请优先选择休息或已审核的较轻替代，并联系教师。"));
            tips.add(new Choice("TIP_TALK", "如持续不适或对计划有疑问，请联系任课教师或校医。"));
        }
        boolean modelNeeded = templates.size() * tips.size() > 1;
        List<String> notices = List.of(
                "周报按校区时区（Asia/Shanghai）周一至周日统计；仅使用本人当周计划、打卡与自报负荷。",
                "完成率 = 已完成 ÷ 当周已到期且未取消的课次；部分完成单列，不计入分子。",
                "周报解释由规则事实约束生成，经教师复核通过后才展示；模型只允许在候选模板与候选建议中选择，不接收姓名、学号等身份信息。");
        return new BuiltReview(stats, cards, facts, templates, tips, modelNeeded,
                templates.get(0).id(), tips.get(0).id(), notices);
    }

    private static String remainSummary(int done, int due, int partial, int skipped, int logged) {
        StringBuilder sb = new StringBuilder();
        if (partial > 0) {
            sb.append("部分完成 ").append(partial).append(" 次（单列）；");
        }
        if (skipped > 0) {
            sb.append("跳过 ").append(skipped).append(" 次；");
        }
        if (done == 0 && logged == 0) {
            sb.append("当周暂无打卡记录；");
        }
        return sb.toString();
    }

    private static double round4(double value) {
        return BigDecimal.valueOf(value).setScale(4, RoundingMode.HALF_UP).doubleValue();
    }
}