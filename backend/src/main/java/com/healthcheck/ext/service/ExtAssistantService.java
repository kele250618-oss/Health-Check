package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.dto.MyTestSummary;
import com.healthcheck.dto.ResultView;
import com.healthcheck.ext.mapper.ExtAssistantMapper;
import com.healthcheck.growth.domain.GrowthPlan;
import com.healthcheck.growth.domain.GrowthReview;
import com.healthcheck.growth.domain.MealOffer;
import com.healthcheck.growth.domain.MealSelection;
import com.healthcheck.growth.domain.PlanSession;
import com.healthcheck.growth.domain.SessionLog;
import com.healthcheck.growth.dto.ProfileDtos;
import com.healthcheck.growth.mapper.GrowthPlanMapper;
import com.healthcheck.growth.mapper.GrowthReviewMapper;
import com.healthcheck.growth.mapper.MealOfferMapper;
import com.healthcheck.growth.mapper.PlanSessionMapper;
import com.healthcheck.growth.mapper.SessionLogMapper;
import com.healthcheck.growth.service.GrowthAccessService;
import com.healthcheck.growth.service.GrowthLabels;
import com.healthcheck.growth.service.GrowthProfileService.GrowthProfileSupport;
import com.healthcheck.mapper.NotificationMapper;
import com.healthcheck.mapper.ResultMapper;
import com.healthcheck.mapper.TestMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 桌面/Web AI 小助手「小析」服务：
 * - daily-summary / mood-hint 只读聚合当前登录学生本人数据，按 TRAINING / NUTRITION 授权裁剪；
 * - chat 注入本人脱敏摘要与最近 8 轮对话，仅向模型发送当前问题与汇总事实；
 * - 模型调用复用 ExtLlmRouterService，失败/校验不通过自动回退温和的本地规则问答；
 * 不写数据库、不保存自由文本或对话历史、不生成医疗或心理诊断。
 */
@Service
public class ExtAssistantService {

    public static final String DISCLAIMER = "AI生成 · 状态相关性参考，不构成医疗或心理诊断";
    public static final String CHAT_DISCLAIMER = "AI生成 · 仅供参考，不构成医疗或心理诊断";
    public static final String SAFETY_GUIDANCE =
            "如出现身体不适，请停止训练，联系体育教师或校医；如持续感到焦虑或压力较大，请寻求学校心理中心支持。";
    public static final String CHAT_SAFETY_GUIDANCE =
            "请立即停止运动，并尽快联系体育教师、校医或学校心理中心；如症状持续或严重，请及时寻求线下医疗或心理专业帮助。";
    public static final List<String> MOOD_TAGS = List.of("轻松", "一般", "疲惫", "焦虑");
    private static final List<String> BANNED_MODEL_TERMS = List.of(
            "诊断", "确诊", "抑郁", "焦虑症", "疾病", "处方", "药物", "服药", "治疗", "病因", "病症");
    private static final List<String> CHAT_BANNED_MODEL_TERMS = List.of(
            "诊断", "确诊", "抑郁", "焦虑症", "疾病", "处方", "处方药", "药物", "服药", "治疗", "病因", "病症",
            "补剂", "减重", "减肥", "减肥药", "减重药", "剂量", "极端节食");
    private static final List<String> CHAT_RED_FLAG_TERMS = List.of(
            "胸痛", "胸部疼痛", "胸口疼", "胸闷", "晕厥", "晕倒", "呼吸困难", "喘不上气", "喘不过气",
            "严重低落", "极度低落", "严重焦虑", "惊恐发作", "绝望", "自杀", "自伤", "想死", "不想活");
    private static final Pattern PHONE_PATTERN = Pattern.compile("(?<!\\d)1[3-9]\\d{9}(?!\\d)");
    private static final Pattern ID_CARD_PATTERN = Pattern.compile("(?<!\\d)\\d{17}[\\dXx](?!\\d)");
    private static final Pattern STUDENT_NUMBER_PATTERN = Pattern.compile(
            "(学号|学工号|准考证号|身份证号?|证件号)\\s*(?:是|为|:|：)?\\s*[A-Za-z0-9_-]{3,}");
    private static final int CHAT_HISTORY_ROUNDS = 8;
    private static final int CHAT_HISTORY_ACCEPT_ROUNDS = 10;
    private static final int CHAT_MAX_HISTORY_MESSAGES = CHAT_HISTORY_ACCEPT_ROUNDS * 2;
    private static final int CHAT_MODEL_HISTORY_MESSAGES = CHAT_HISTORY_ROUNDS * 2;
    private static final int CHAT_MAX_MESSAGE_LENGTH = 500;
    private static final int CHAT_MAX_HISTORY_MESSAGE_LENGTH = 500;
    private static final int CHAT_RATE_LIMIT_PER_MINUTE = 10;
    private static final long CHAT_RATE_WINDOW_MILLIS = 60_000L;
    private static final DateTimeFormatter TIME_FORMAT = DateTimeFormatter.ofPattern("HH:mm");

    private final AppProperties appProperties;
    private final ExtAccessService extAccessService;
    private final GrowthAccessService growthAccessService;
    private final PlanSessionMapper planSessionMapper;
    private final GrowthPlanMapper growthPlanMapper;
    private final SessionLogMapper sessionLogMapper;
    private final GrowthReviewMapper growthReviewMapper;
    private final MealOfferMapper mealOfferMapper;
    private final ExtAssistantMapper assistantMapper;
    private final NotificationMapper notificationMapper;
    private final ExtLlmRouterService llmRouterService;
    private final ExtJsonUtils jsonUtils;
    private final ObjectMapper objectMapper;
    private final Clock clock;
    private final TestMapper testMapper;
    private final ResultMapper resultMapper;
    private final AmapWeatherService weatherService;
    private final GrowthProfileSupport profileSupport;
    private final ConcurrentHashMap<Long, Deque<Long>> chatRequests = new ConcurrentHashMap<>();

    public ExtAssistantService(AppProperties appProperties, ExtAccessService extAccessService,
                               GrowthAccessService growthAccessService, PlanSessionMapper planSessionMapper,
                               GrowthPlanMapper growthPlanMapper, SessionLogMapper sessionLogMapper,
                               GrowthReviewMapper growthReviewMapper, MealOfferMapper mealOfferMapper,
                               ExtAssistantMapper assistantMapper, NotificationMapper notificationMapper,
                               ExtLlmRouterService llmRouterService, ExtJsonUtils jsonUtils,
                               ObjectMapper objectMapper, Clock clock, TestMapper testMapper,
                               ResultMapper resultMapper, AmapWeatherService weatherService,
                               GrowthProfileSupport profileSupport) {
        this.appProperties = appProperties;
        this.extAccessService = extAccessService;
        this.growthAccessService = growthAccessService;
        this.planSessionMapper = planSessionMapper;
        this.growthPlanMapper = growthPlanMapper;
        this.sessionLogMapper = sessionLogMapper;
        this.growthReviewMapper = growthReviewMapper;
        this.mealOfferMapper = mealOfferMapper;
        this.assistantMapper = assistantMapper;
        this.notificationMapper = notificationMapper;
        this.llmRouterService = llmRouterService;
        this.jsonUtils = jsonUtils;
        this.objectMapper = objectMapper;
        this.clock = clock;
        this.testMapper = testMapper;
        this.resultMapper = resultMapper;
        this.weatherService = weatherService;
        this.profileSupport = profileSupport;
    }

    // ==================== 响应模型 ====================

    public record ConsentFlags(boolean training, boolean nutrition) {
    }

    public record TodaySessionView(Long sessionId, Long planId, String startTime, String slot, String slotLabel,
                                   String templateName, Integer durationMinutes, Integer intensityLow,
                                   Integer intensityHigh, String intensityText) {
    }

    public record WeekProgressView(LocalDate weekStart, LocalDate weekEnd, int dueCount, int doneCount,
                                   int partialCount, Double completionRate, String completionRateText) {
    }

    public record WeeklyReviewDigest(Long reviewId, LocalDate weekStart, String statusLabel, String summary,
                                     String tip, String modelSource, LocalDateTime reviewedAt) {
    }

    public record Training3dView(LocalDate from, LocalDate to, boolean authorized, int loggedCount,
                                 int doneCount, Integer loadSum, boolean loadComplete, int discomfortCount,
                                 String summaryText) {
    }

    public record Diet3dView(LocalDate from, LocalDate to, boolean authorized, int coverageDays,
                             int selectionCount, int itemCount, BigDecimal energyKcal, BigDecimal proteinG,
                             BigDecimal fatG, int nutritionMissingCount, String summaryText, String dataNote) {
    }

    public record DailySummaryView(LocalDate today, LocalDate weekStart, LocalDate weekEnd,
                                   LocalDateTime generatedAt, boolean growthEnabled, ConsentFlags consents,
                                   List<TodaySessionView> todaySessions, WeekProgressView weekProgress,
                                   WeeklyReviewDigest weeklyReview, int unreadNotifications,
                                   Training3dView training3d, Diet3dView diet3d, List<String> notices) {
    }

    public record MoodHintRequest(String moodTag) {
    }

    public record MoodHintView(String hint, String source, boolean aiGenerated, String modelName,
                               String fallbackReason, String disclaimer, String safetyGuidance,
                               String moodTag, ConsentFlags consents, List<String> usedDimensions,
                               LocalDateTime generatedAt) {
    }

    public record ChatTurn(String role, String content) {
    }

    public record ChatRequest(String message, List<ChatTurn> history) {
    }

    public record ChatView(String reply, String source, boolean aiGenerated, String modelName,
                           String fallbackReason, String disclaimer, String safetyGuidance,
                           List<String> usedFacts, LocalDateTime generatedAt) {
    }

    private record ChatScoreItem(String itemCode, String itemName, String unit, BigDecimal value, BigDecimal points) {
    }

    private record ChatScoreDigest(BigDecimal total, String grade, boolean demo, List<ChatScoreItem> weakItems,
                                   List<ChatScoreItem> items) {
    }

    private record ChatProfileDigest(boolean student, boolean growthEnabled, boolean consent,
                                     ProfileDtos.ProfileResponse profile) {
    }

    private record ChatDirectReply(String reply, String modelName, String fallbackReason, boolean simulation) {
    }

    private record ChatWeatherDigest(String city, String weather, String temperature, String advice, boolean degraded) {
    }

    // ==================== 对话问答（XX-05） ====================

    /**
     * 多轮对话由客户端携带历史，服务端只使用最近 8 轮，不落库；本人数据仅以脱敏摘要注入模型。
     */
    public ChatView chat(ChatRequest request) {
        SecurityUser user = SecurityUtils.requireUser();
        enforceChatRateLimit(user.getId());
        String message = validateChatMessage(request);
        List<ChatTurn> history = normalizeChatHistory(request == null ? null : request.history());
        if (containsRedFlag(message) || history.stream()
                .filter(turn -> "user".equals(turn.role()))
                .anyMatch(turn -> containsRedFlag(turn.content()))) {
            return new ChatView(CHAT_SAFETY_GUIDANCE, "SAFETY", false, "safety-guidance-v1",
                    "SAFETY_RED_FLAG", CHAT_DISCLAIMER, CHAT_SAFETY_GUIDANCE, List.of(),
                    LocalDateTime.now(clock));
        }

        DailySummaryView summary = buildDailySummary(user);
        ChatScoreDigest score = latestScoreDigest(user.getId());
        ChatProfileDigest profile = chatProfileDigest(user, summary);
        ChatWeatherDigest weather = chatWeatherDigest();
        List<String> usedFacts = new ArrayList<>();
        if (score != null) {
            usedFacts.add("SCORE");
        }
        if (profile.profile() != null) {
            usedFacts.add("PROFILE");
        }
        if (summary.consents().training()) {
            usedFacts.add("TRAINING");
        }
        if (summary.consents().nutrition()) {
            usedFacts.add("NUTRITION");
        }
        if (weather != null) {
            usedFacts.add("WEATHER");
        }
        if (!history.isEmpty()) {
            usedFacts.add("HISTORY");
        }

        // 维度画像与单项情景模拟走确定性规则：只用本人当前已发布成绩与现有评分引擎重算，
        // 不让模型自由发挥数字，也不写回任何成绩。
        ChatDirectReply direct = directRuleReply(user, message, summary, score, profile);
        if (direct != null) {
            if (direct.simulationComputed()) {
                usedFacts.add("SIMULATION");
            }
            return new ChatView(direct.reply(), "RULE", false, direct.modelName(), direct.fallbackReason(),
                    CHAT_DISCLAIMER, null, List.copyOf(usedFacts), LocalDateTime.now(clock));
        }

        ChatView model = tryModelChat(user, message, history, summary, score, profile, weather, usedFacts);
        if (model != null) {
            return model;
        }
        return new ChatView(ruleChatReply(message, summary, score, weather), "RULE", false,
                "rule-qa-template-v1", "MODEL_UNAVAILABLE", CHAT_DISCLAIMER, null,
                List.copyOf(usedFacts), LocalDateTime.now(clock));
    }

    private String validateChatMessage(ChatRequest request) {
        String message = request == null || request.message() == null ? "" : request.message().trim();
        if (message.isEmpty() || message.length() > CHAT_MAX_MESSAGE_LENGTH) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "问题不能为空且不超过 500 字",
                    List.of(new FieldErrorItem("message", "请输入 1～500 字的问题")));
        }
        return message;
    }

    private List<ChatTurn> normalizeChatHistory(List<ChatTurn> raw) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        if (raw.size() > CHAT_MAX_HISTORY_MESSAGES) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "历史对话最多 10 轮",
                    List.of(new FieldErrorItem("history", "最多提交 10 轮对话（20 条消息）")));
        }
        List<ChatTurn> clean = new ArrayList<>();
        for (ChatTurn turn : raw) {
            if (turn == null || turn.role() == null || turn.content() == null) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "历史对话格式不正确",
                        List.of(new FieldErrorItem("history", "每条历史消息需包含 role 与 content")));
            }
            String role = turn.role().trim().toLowerCase(Locale.ROOT);
            String content = turn.content().trim();
            if (!("user".equals(role) || "assistant".equals(role)) || content.isEmpty()
                    || content.length() > CHAT_MAX_HISTORY_MESSAGE_LENGTH) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "历史对话格式不正确",
                        List.of(new FieldErrorItem("history", "role 仅支持 user/assistant，单条内容 1～500 字")));
            }
            clean.add(new ChatTurn(role, content));
        }
        if (clean.size() > CHAT_MODEL_HISTORY_MESSAGES) {
            return List.copyOf(clean.subList(clean.size() - CHAT_MODEL_HISTORY_MESSAGES, clean.size()));
        }
        return List.copyOf(clean);
    }

    private void enforceChatRateLimit(Long userId) {
        long now = clock.millis();
        Deque<Long> hits = chatRequests.computeIfAbsent(userId, key -> new ArrayDeque<>());
        synchronized (hits) {
            while (!hits.isEmpty() && hits.peekFirst() <= now - CHAT_RATE_WINDOW_MILLIS) {
                hits.pollFirst();
            }
            if (hits.size() >= CHAT_RATE_LIMIT_PER_MINUTE) {
                throw ApiException.tooManyRequests("TOO_MANY_ATTEMPTS", "问答请求过于频繁，请稍后再试");
            }
            hits.addLast(now);
        }
        if (chatRequests.size() > 2000) {
            chatRequests.entrySet().removeIf(entry -> {
                Deque<Long> deque = entry.getValue();
                synchronized (deque) {
                    return deque.isEmpty() || deque.peekLast() <= now - CHAT_RATE_WINDOW_MILLIS;
                }
            });
        }
    }

    private ChatView tryModelChat(SecurityUser user, String message, List<ChatTurn> history,
                                  DailySummaryView summary, ChatScoreDigest score, ChatProfileDigest profile,
                                  ChatWeatherDigest weather, List<String> usedFacts) {
        try {
            Map<String, Object> facts = new LinkedHashMap<>();
            facts.put("publishedScore", scoreFacts(score));
            facts.put("profile", profileFacts(profile));
            Map<String, Object> training = new LinkedHashMap<>();
            training.put("authorized", summary.consents().training());
            if (summary.consents().training()) {
                List<Map<String, Object>> sessions = new ArrayList<>();
                for (TodaySessionView session : summary.todaySessions()) {
                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("startTime", session.startTime());
                    item.put("name", session.templateName());
                    item.put("durationMinutes", session.durationMinutes());
                    item.put("intensity", session.intensityText());
                    item.put("slotLabel", session.slotLabel());
                    sessions.add(item);
                }
                training.put("todayPendingSessions", sessions);
            } else {
                training.put("todayPendingSessions", List.of());
                training.put("note", "未开启训练授权，无法读取今日待打卡课次");
            }
            facts.put("training", training);
            Map<String, Object> nutrition = new LinkedHashMap<>();
            nutrition.put("authorized", summary.consents().nutrition());
            if (summary.consents().nutrition()) {
                nutrition.put("coverageDays3d", summary.diet3d().coverageDays());
                nutrition.put("energyKcal3d", summary.diet3d().energyKcal());
                nutrition.put("proteinG3d", summary.diet3d().proteinG());
                nutrition.put("fatG3d", summary.diet3d().fatG());
                nutrition.put("summary", summary.diet3d().summaryText());
            } else {
                nutrition.put("note", "未开启饮食授权，无法读取饮食摘要");
            }
            facts.put("nutrition", nutrition);
            if (weather != null) {
                Map<String, Object> weatherFact = new LinkedHashMap<>();
                weatherFact.put("city", weather.city());
                weatherFact.put("weather", weather.weather());
                weatherFact.put("temperature", weather.temperature());
                weatherFact.put("advice", weather.advice());
                weatherFact.put("degraded", weather.degraded());
                facts.put("weather", weatherFact);
            }
            List<Map<String, String>> historyPayload = new ArrayList<>();
            for (ChatTurn turn : history) {
                Map<String, String> item = new LinkedHashMap<>();
                item.put("role", turn.role());
                item.put("content", sanitizeForModel(turn.content(), user));
                historyPayload.add(item);
            }
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("question", sanitizeForModel(message, user));
            payload.put("history", historyPayload);
            payload.put("facts", facts);
            String userPayload = objectMapper.writeValueAsString(payload);
            String systemPrompt = "你是高校体质健康系统助手“小析”的对话问答助手。"
                    + "只能依据提供的本人脱敏摘要（已发布成绩短板与维度画像、今日待打卡课次、天气、近 3 天饮食摘要）"
                    + "与最近 8 轮对话作答，用简体中文给出温和、可执行的建议。"
                    + "若用户问及维度画像、相对优势或关注项，必须使用 facts.profile 中的真实维度与项目，不得编造分数或复述页面说明；"
                    + "单项原始值情景模拟由系统按同一评分规则确定性计算，不要自行计算或编造模拟结果。"
                    + "只输出 JSON：{\"reply\":\"回答文本\"}；回答 1–4 句、不超过 300 字。"
                    + "禁止医疗或心理诊断，禁止药物、处方、补剂、减重或高风险强训练建议；"
                    + "不要复述或编造姓名、学号、登录名、身份证号等身份信息，不处理或猜测他人数据；"
                    + "数据不足时明确说明；若出现身体不适或严重情绪低落，立即建议停止运动并联系体育教师、校医或学校心理中心。";
            ExtLlmRouterService.LlmOutcome outcome = llmRouterService.invoke(
                    new ExtLlmRouterService.LlmRequest(
                            new ExtLlmRouterService.RouteContext(null, "ASSISTANT_CHAT"),
                            systemPrompt, userPayload, null));
            JsonNode node = jsonUtils.extractObject(outcome.content());
            String reply = node.path("reply").isTextual() ? node.path("reply").asText("") : "";
            reply = validateModelChatReply(reply, user);
            String modelName = outcome.actualModelVersion() == null || outcome.actualModelVersion().isBlank()
                    ? outcome.modelName() : outcome.actualModelVersion();
            return new ChatView(reply, "MODEL", true, modelName, null, CHAT_DISCLAIMER, null,
                    List.copyOf(usedFacts), LocalDateTime.now(clock));
        } catch (Exception ex) {
            return null;
        }
    }

    private static Map<String, Object> scoreFacts(ChatScoreDigest score) {
        Map<String, Object> facts = new LinkedHashMap<>();
        if (score == null) {
            facts.put("available", false);
            facts.put("note", "暂无已发布成绩");
            return facts;
        }
        facts.put("available", true);
        facts.put("total", score.total());
        facts.put("grade", score.grade());
        facts.put("demo", score.demo());
        List<Map<String, Object>> weakItems = new ArrayList<>();
        for (ChatScoreItem item : score.weakItems()) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("itemName", item.itemName());
            row.put("points", item.points());
            weakItems.add(row);
        }
        facts.put("weakItems", weakItems);
        return facts;
    }

    private ChatScoreDigest latestScoreDigest(Long userId) {
        List<MyTestSummary> published = testMapper.findCurrentPublishedByStudent(userId);
        if (published == null || published.isEmpty()) {
            return null;
        }
        MyTestSummary latest = published.get(0);
        List<ChatScoreItem> weakItems = new ArrayList<>();
        List<ResultView> results = resultMapper.findViewsByTestId(latest.getId());
        if (results != null) {
            results.stream()
                    .filter(item -> item != null && item.getPoints() != null)
                    .sorted(Comparator.comparing(ResultView::getPoints))
                    .limit(2)
                    .forEach(item -> weakItems.add(new ChatScoreItem(
                            item.getItemName() == null || item.getItemName().isBlank()
                                    ? item.getItemCode() : item.getItemName(),
                            item.getPoints())));
        }
        return new ChatScoreDigest(latest.getTotal(), latest.getGrade(),
                Boolean.TRUE.equals(latest.getRuleSetDemo()), List.copyOf(weakItems));
    }

    private ChatWeatherDigest chatWeatherDigest() {
        try {
            AmapWeatherService.WeatherView view = weatherService.weather(null);
            return new ChatWeatherDigest(view.city(), view.weather(), view.temperature(), view.advice(),
                    view.degraded());
        } catch (Exception ex) {
            return null;
        }
    }

    private static boolean containsRedFlag(String text) {
        if (text == null || text.isBlank()) {
            return false;
        }
        String lower = text.toLowerCase(Locale.ROOT);
        return CHAT_RED_FLAG_TERMS.stream().anyMatch(lower::contains);
    }

    private static String sanitizeForModel(String text, SecurityUser user) {
        String value = text == null ? "" : text;
        value = ID_CARD_PATTERN.matcher(value).replaceAll("（证件号已脱敏）");
        value = PHONE_PATTERN.matcher(value).replaceAll("（手机号已脱敏）");
        value = STUDENT_NUMBER_PATTERN.matcher(value).replaceAll("$1（已脱敏）");
        if (user != null) {
            if (user.getDisplayName() != null && !user.getDisplayName().isBlank()) {
                value = value.replace(user.getDisplayName(), "（本人姓名已脱敏）");
            }
            if (user.getLogin() != null && !user.getLogin().isBlank()) {
                Matcher matcher = Pattern.compile(Pattern.quote(user.getLogin()), Pattern.CASE_INSENSITIVE)
                        .matcher(value);
                value = matcher.replaceAll("（账号已脱敏）");
            }
        }
        return value;
    }

    private static String validateModelChatReply(String raw, SecurityUser user) {
        String reply = raw == null ? "" : raw.replaceAll("\\s+", " ").trim();
        if (reply.length() < 6 || reply.length() > 360) {
            throw new IllegalArgumentException("CHAT_MODEL_OUTPUT_LENGTH");
        }
        for (String banned : CHAT_BANNED_MODEL_TERMS) {
            if (reply.contains(banned)) {
                throw new IllegalArgumentException("CHAT_MODEL_OUTPUT_UNSAFE");
            }
        }
        if (user != null) {
            if (user.getLogin() != null && !user.getLogin().isBlank()
                    && reply.toLowerCase(Locale.ROOT).contains(user.getLogin().toLowerCase(Locale.ROOT))) {
                throw new IllegalArgumentException("CHAT_MODEL_OUTPUT_IDENTITY");
            }
            if (user.getDisplayName() != null && !user.getDisplayName().isBlank()
                    && reply.contains(user.getDisplayName())) {
                throw new IllegalArgumentException("CHAT_MODEL_OUTPUT_IDENTITY");
            }
        }
        if (sentenceCount(reply) > 4) {
            throw new IllegalArgumentException("CHAT_MODEL_OUTPUT_TOO_LONG");
        }
        return ensureTerminalPunctuation(reply);
    }

    private static String ruleChatReply(String message, DailySummaryView summary,
                                        ChatScoreDigest score, ChatWeatherDigest weather) {
        String text = message == null ? "" : message.toLowerCase(Locale.ROOT);
        if (containsAny(text, "天气", "户外", "下雨", "气温", "温度", "冷不冷", "热不热", "雾霾", "空气")) {
            if (weather == null) {
                return "天气信息暂不可用，请以现场天气为准；出门运动前请确认场地安全并做好热身。";
            }
            if (weather.degraded()) {
                return weather.advice() == null || weather.advice().isBlank()
                        ? "天气信息暂不可用，请以现场天气为准；运动前请确认场地安全并充分热身。"
                        : weather.advice();
            }
            String where = weather.city() == null ? "" : weather.city();
            String temperature = weather.temperature() == null ? "" : "，气温 " + weather.temperature() + "℃";
            return "当前" + where + "天气为" + weather.weather() + temperature + "。"
                    + (weather.advice() == null ? "请根据现场情况安排运动。" : weather.advice());
        }
        if (containsAny(text, "50 米", "50米", "五十米", "短跑", "成绩", "短板", "分数", "薄弱", "立定跳远", "跑步")) {
            String scoreText = score == null ? "暂无已发布体测成绩。"
                    : "最近一次已发布成绩总分 " + score.total() + (score.demo() ? "（演示规则）" : "")
                    + (score.weakItems().isEmpty() ? "，暂无分项短板记录。" : "，相对薄弱的项目是 "
                    + weakItemsText(score) + "。");
            String advice;
            if (containsAny(text, "50 米", "50米", "五十米", "短跑", "跑步")) {
                advice = "50 米跑可以先练起跑反应、摆臂和 30 米加速跑，每周 2～3 次，训练前充分热身并量力而行；具体强度请结合体育教师建议。";
            } else if (score != null && !score.weakItems().isEmpty()) {
                advice = "可以围绕相对薄弱的项目做基础练习，先保证动作质量和恢复；具体练习安排可请体育教师确认。";
            } else {
                advice = "可以按当前计划坚持基础练习，先保证动作质量和恢复；具体练习安排可请体育教师确认。";
            }
            return scoreText + advice;
        }
        if (containsAny(text, "饮食", "营养", "蛋白", "食堂", "吃", "餐", "饭")) {
            if (!summary.consents().nutrition()) {
                return "尚未开启「饮食营养参考（校内外）与食堂选餐」授权，无法汇总你的近 3 天饮食记录；可在授权设置中开启后查看。";
            }
            if (summary.diet3d().coverageDays() == 0) {
                return "近 3 天暂无饮食记录；建议规律三餐、均衡搭配，训练前后注意补水，不自行使用补剂或极端节食。";
            }
            return summary.diet3d().summaryText()
                    + "建议继续规律三餐、均衡搭配并注意补水；如有特殊饮食需求，请咨询专业人员。";
        }
        if (containsAny(text, "练什么", "训练", "计划", "课次", "打卡", "今天")) {
            if (!summary.consents().training()) {
                return "尚未开启「个性化训练计划与打卡」授权，无法读取今日待打卡课次；可在授权设置中开启「训练计划与打卡」授权。";
            }
            List<TodaySessionView> sessions = summary.todaySessions();
            if (sessions.isEmpty()) {
                return "今天暂无待打卡课次，可以安排轻松拉伸、散步或休息；保持规律作息与适量活动即可。";
            }
            StringBuilder reply = new StringBuilder("今天还有 ").append(sessions.size()).append(" 个待打卡课次：");
            int limit = Math.min(3, sessions.size());
            for (int i = 0; i < limit; i++) {
                TodaySessionView session = sessions.get(i);
                if (i > 0) {
                    reply.append("；");
                }
                reply.append(session.startTime() == null ? "待定" : session.startTime())
                        .append(" ").append(session.templateName());
                if (session.durationMinutes() != null) {
                    reply.append("（").append(session.durationMinutes()).append(" 分钟）");
                }
            }
            reply.append("。按计划完成即可，运动前充分热身、及时补水，如出现明显不适请停止运动并联系体育教师或校医。");
            return reply.toString();
        }
        if (containsAny(text, "在哪", "怎么用", "操作", "入口", "页面", "周报", "授权", "记录", "修改密码", "通知")) {
            return "可在左侧菜单使用「今日计划」查看与打卡、「饮食参考」查看校内外饮食、「我的周报」查看周报；训练/营养授权在「授权设置」，通知在铃铛，个人资料与修改密码在右上角账户菜单。";
        }
        return "可以问我今日训练安排、成绩短板、饮食搭配、天气与运动建议，或系统操作入口；我会只结合你本人的脱敏摘要回答。";
    }

    private static String weakItemsText(ChatScoreDigest score) {
        StringBuilder builder = new StringBuilder();
        for (int i = 0; i < score.weakItems().size(); i++) {
            ChatScoreItem item = score.weakItems().get(i);
            if (i > 0) {
                builder.append("、");
            }
            builder.append(item.itemName()).append(" ").append(item.points()).append(" 分");
        }
        return builder.toString();
    }

    private static boolean containsAny(String text, String... keywords) {
        for (String keyword : keywords) {
            if (text.contains(keyword)) {
                return true;
            }
        }
        return false;
    }

    // ==================== 每日摘要 ====================

    public DailySummaryView dailySummary() {
        SecurityUser student = extAccessService.requireStudent();
        return buildDailySummary(student);
    }

    private DailySummaryView buildDailySummary(SecurityUser student) {
        LocalDate today = LocalDate.now(clock);
        LocalDate weekStart = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate weekEnd = weekStart.plusDays(6);
        LocalDate from3 = today.minusDays(2);
        LocalDateTime now = LocalDateTime.now(clock);
        boolean growthEnabled = appProperties.getGrowth().isEnabled();
        boolean trainingAuthorized = growthEnabled && growthAccessService.hasConsent(student.getId(), GrowthLabels.P_TRAINING);
        boolean nutritionAuthorized = growthEnabled && growthAccessService.hasConsent(student.getId(), GrowthLabels.P_NUTRITION);

        List<TodaySessionView> todaySessions = trainingAuthorized ? todaySessions(student.getId(), today) : List.of();
        WeekProgressView weekProgress = trainingAuthorized ? weekProgress(student.getId(), weekStart, weekEnd, today) : null;
        WeeklyReviewDigest reviewDigest = trainingAuthorized ? latestApprovedReview(student.getId()) : null;
        Training3dView training3d = trainingAuthorized
                ? training3d(student.getId(), from3, today)
                : new Training3dView(from3, today, false, 0, 0, null, false, 0,
                "尚未开启「个性化训练计划与打卡」授权，暂不汇总近 3 天训练负荷。");
        Diet3dView diet3d = nutritionAuthorized
                ? diet3d(student.getId(), from3, today)
                : new Diet3dView(from3, today, false, 0, 0, 0, null, null, null, 0,
                "尚未开启「饮食营养参考（校内外）与食堂选餐」授权，暂不汇总近 3 天饮食记录。",
                "仅统计已记录的食堂选餐；自由输入食物营养查询不保存，不计入摘要。");
        int unread = notificationMapper.countUnread(student.getId());

        List<String> notices = new ArrayList<>();
        if (!growthEnabled) {
            notices.add("综合提升平台当前未启用，训练与饮食摘要不可用；通知未读数仍正常统计。");
        } else {
            if (!trainingAuthorized) {
                notices.add("尚未开启「个性化训练计划与打卡」授权，今日课次、本周完成率、周报摘要与近 3 天训练负荷暂不汇总。");
            }
            if (!nutritionAuthorized) {
                notices.add("尚未开启「饮食营养参考（校内外）与食堂选餐」授权，近 3 天饮食摘要暂不汇总。");
            }
        }
        notices.add("每日摘要仅汇总当前登录学生本人数据，实时查询不落库，不构成医疗或心理诊断。");
        return new DailySummaryView(today, weekStart, weekEnd, now, growthEnabled,
                new ConsentFlags(trainingAuthorized, nutritionAuthorized), todaySessions, weekProgress,
                reviewDigest, unread, training3d, diet3d, notices);
    }

    private List<TodaySessionView> todaySessions(Long studentId, LocalDate today) {
        List<TodaySessionView> views = new ArrayList<>();
        for (PlanSession s : planSessionMapper.findByStudentAndDate(studentId, today)) {
            if (!"SCHEDULED".equals(s.getStatus())) {
                continue;
            }
            GrowthPlan plan = growthPlanMapper.findById(s.getPlanId());
            if (plan == null || !("ACTIVE".equals(plan.getStatus()) || "PAUSED".equals(plan.getStatus()))) {
                continue;
            }
            if (sessionLogMapper.findBySessionId(s.getId()) != null) {
                continue;
            }
            String startTime = s.getStartTime() == null ? null : s.getStartTime().format(TIME_FORMAT);
            String intensity = s.getIntensityLow() == null || s.getIntensityHigh() == null
                    ? null : s.getIntensityLow() + "–" + s.getIntensityHigh();
            views.add(new TodaySessionView(s.getId(), s.getPlanId(), startTime, s.getSlot(),
                    GrowthLabels.label(GrowthLabels.SLOT_LABELS, s.getSlot()),
                    snapshotName(s.getTemplateSnapshot(), s.getTemplateCode()),
                    s.getDurationMinutes(), s.getIntensityLow(), s.getIntensityHigh(), intensity));
        }
        return views;
    }

    private String snapshotName(String snapshotJson, String fallback) {
        if (snapshotJson == null || snapshotJson.isBlank()) {
            return fallback;
        }
        try {
            String name = objectMapper.readTree(snapshotJson).path("name").asText("");
            return name.isBlank() ? fallback : name;
        } catch (Exception ex) {
            return fallback;
        }
    }

    private WeekProgressView weekProgress(Long studentId, LocalDate weekStart, LocalDate weekEnd, LocalDate today) {
        int due = 0;
        int done = 0;
        int partial = 0;
        for (PlanSession s : planSessionMapper.findByStudentBetween(studentId, weekStart, today)) {
            if ("CANCELLED".equals(s.getStatus()) || s.getSessionDate().isAfter(today)) {
                continue;
            }
            due++;
            SessionLog log = sessionLogMapper.findBySessionId(s.getId());
            if (log == null) {
                continue;
            }
            if ("DONE".equals(log.getOutcome())) {
                done++;
            } else if ("PARTIAL".equals(log.getOutcome())) {
                partial++;
            }
        }
        Double rate;
        String rateText;
        if (due == 0) {
            rate = null;
            rateText = "暂无到期任务";
        } else {
            rate = BigDecimal.valueOf(done * 100.0 / due).setScale(1, RoundingMode.HALF_UP).doubleValue();
            rateText = BigDecimal.valueOf(rate).stripTrailingZeros().toPlainString() + "%";
        }
        return new WeekProgressView(weekStart, weekEnd, due, done, partial, rate, rateText);
    }

    private WeeklyReviewDigest latestApprovedReview(Long studentId) {
        GrowthReview approved = growthReviewMapper.findByStudent(studentId).stream()
                .filter(r -> "APPROVED".equals(r.getStatus()))
                .findFirst().orElse(null);
        if (approved == null) {
            return null;
        }
        String summary = "";
        String tip = "";
        try {
            JsonNode content = objectMapper.readTree(approved.getContent());
            summary = content.path("conclusionText").asText("");
            tip = content.path("tipText").asText("");
            if (summary.isBlank()) {
                JsonNode cards = content.path("cards");
                if (cards.isArray() && !cards.isEmpty()) {
                    summary = cards.get(0).path("body").asText("");
                }
            }
        } catch (Exception ex) {
            summary = "";
        }
        summary = trim(summary, 240);
        tip = trim(tip, 160);
        if (summary.isBlank()) {
            summary = "本周周报已复核，可前往综合提升周报页查看完整内容。";
        }
        return new WeeklyReviewDigest(approved.getId(), approved.getWeekStart(),
                GrowthLabels.label(GrowthLabels.REVIEW_STATUS_LABELS, approved.getStatus()),
                summary, tip.isBlank() ? null : tip, approved.getModelSource(), approved.getReviewedAt());
    }

    private Training3dView training3d(Long studentId, LocalDate from, LocalDate to) {
        List<SessionLog> logs = sessionLogMapper.findByStudentBetween(studentId, from, to);
        int logged = logs.size();
        int done = 0;
        int discomfort = 0;
        int load = 0;
        boolean anyLoad = false;
        boolean complete = true;
        for (SessionLog log : logs) {
            if ("DONE".equals(log.getOutcome())) {
                done++;
            }
            if (Boolean.TRUE.equals(log.getDiscomfort())) {
                discomfort++;
            }
            if (!"SKIPPED".equals(log.getOutcome())) {
                if (log.getActualMinutes() == null || log.getRpe() == null) {
                    complete = false;
                } else {
                    load += log.getActualMinutes() * log.getRpe();
                    anyLoad = true;
                }
            }
        }
        String text;
        if (logged == 0) {
            text = "近 3 天暂无训练打卡记录。";
        } else {
            StringBuilder sb = new StringBuilder("近 3 天打卡 ").append(logged).append(" 次");
            if (anyLoad) {
                sb.append("，自报负荷合计 ").append(load).append(" 参考单位（分钟×RPE）");
                if (!complete) {
                    sb.append("，部分打卡缺少时长或 RPE，合计不完整");
                }
            } else {
                sb.append("，暂无完整时长与 RPE 记录");
            }
            if (discomfort > 0) {
                sb.append("，其中 ").append(discomfort).append(" 次报告身体不适");
            }
            sb.append("。该数值仅为自报参考，不是医学指标。");
            text = sb.toString();
        }
        return new Training3dView(from, to, true, logged, done, anyLoad ? load : null, complete, discomfort, text);
    }

    private Diet3dView diet3d(Long studentId, LocalDate from, LocalDate to) {
        List<MealSelection> selections = assistantMapper.findMealSelectionsBetween(studentId, from, to);
        Set<LocalDate> days = new LinkedHashSet<>();
        Set<Long> offerIds = new LinkedHashSet<>();
        for (MealSelection selection : selections) {
            days.add(selection.getOfferDate());
            if (selection.getOfferIds() == null) {
                continue;
            }
            for (String part : selection.getOfferIds().split(",")) {
                String trimmed = part.trim();
                if (trimmed.isEmpty()) {
                    continue;
                }
                try {
                    offerIds.add(Long.parseLong(trimmed));
                } catch (NumberFormatException ignored) {
                    // 历史脏数据不阻断摘要
                }
            }
        }
        BigDecimal energy = BigDecimal.ZERO;
        BigDecimal protein = BigDecimal.ZERO;
        BigDecimal fat = BigDecimal.ZERO;
        int missing = 0;
        int items = 0;
        if (!offerIds.isEmpty()) {
            for (MealOffer offer : mealOfferMapper.findJoinedByIds(new ArrayList<>(offerIds))) {
                items++;
                if (offer.getEnergyKcal() == null && offer.getProteinG() == null && offer.getFatG() == null) {
                    missing++;
                }
                energy = energy.add(nvl(offer.getEnergyKcal()));
                protein = protein.add(nvl(offer.getProteinG()));
                fat = fat.add(nvl(offer.getFatG()));
            }
        }
        energy = energy.setScale(1, RoundingMode.HALF_UP);
        protein = protein.setScale(1, RoundingMode.HALF_UP);
        fat = fat.setScale(1, RoundingMode.HALF_UP);
        String text;
        if (selections.isEmpty()) {
            text = "近 3 天暂无食堂选餐记录。";
        } else {
            StringBuilder sb = new StringBuilder("近 3 天有 ").append(days.size()).append(" 天记录选餐，共 ")
                    .append(items).append(" 道菜；已记录菜品每份合计约 ")
                    .append(energy.stripTrailingZeros().toPlainString()).append(" 千卡、蛋白质 ")
                    .append(protein.stripTrailingZeros().toPlainString()).append(" g、脂肪 ")
                    .append(fat.stripTrailingZeros().toPlainString()).append(" g。");
            if (missing > 0) {
                sb.append("其中 ").append(missing).append(" 道菜未维护营养成分，未计入估算。");
            }
            text = sb.toString();
        }
        return new Diet3dView(from, to, true, days.size(), selections.size(), items, energy, protein, fat, missing,
                text, "仅统计已记录的食堂选餐；自由输入食物营养查询不保存，不计入摘要；合计为菜品档案每份参考值。");
    }

    // ==================== 状态参考提示 ====================

    public MoodHintView moodHint(MoodHintRequest request) {
        SecurityUser student = extAccessService.requireStudent();
        String moodTag = normalizeMoodTag(request == null ? null : request.moodTag());
        DailySummaryView summary = buildDailySummary(student);
        boolean safetyTriggered = summary.training3d().discomfortCount() > 0 || "焦虑".equals(moodTag);
        // 未授权训练/饮食且未选择心情标签时无可分析维度，直接使用规则模板，不调用模型。
        boolean noAuthorizedInput = !summary.consents().training() && !summary.consents().nutrition() && moodTag == null;

        MoodHintView result = noAuthorizedInput ? null : tryModelHint(summary, moodTag, safetyTriggered);
        if (result != null) {
            return result;
        }
        String rule = ruleHint(summary, moodTag);
        String finalHint = safetyTriggered ? appendSafety(rule) : rule;
        return new MoodHintView(finalHint, "RULE", false, "rule-template-v1",
                noAuthorizedInput ? "NO_AUTHORIZED_DATA" : "MODEL_UNAVAILABLE",
                DISCLAIMER, safetyTriggered ? SAFETY_GUIDANCE : null, moodTag, summary.consents(),
                usedDimensions(summary, moodTag), LocalDateTime.now(clock));
    }

    private MoodHintView tryModelHint(DailySummaryView summary, String moodTag, boolean safetyTriggered) {
        try {
            Map<String, Object> facts = new LinkedHashMap<>();
            facts.put("moodTag", moodTag == null ? "未选择" : moodTag);
            facts.put("trainingAuthorized", summary.consents().training());
            facts.put("nutritionAuthorized", summary.consents().nutrition());
            if (summary.consents().training()) {
                facts.put("trainingLoggedCount3d", summary.training3d().loggedCount());
                facts.put("trainingLoad3d", summary.training3d().loadSum());
                facts.put("trainingLoadComplete", summary.training3d().loadComplete());
                facts.put("discomfortCount3d", summary.training3d().discomfortCount());
                facts.put("weekCompletionRateText", summary.weekProgress() == null
                        ? "暂无" : summary.weekProgress().completionRateText());
            }
            if (summary.consents().nutrition()) {
                facts.put("dietCoverageDays3d", summary.diet3d().coverageDays());
                facts.put("dietEnergyKcal3d", summary.diet3d().energyKcal());
                facts.put("dietProteinG3d", summary.diet3d().proteinG());
                facts.put("dietFatG3d", summary.diet3d().fatG());
            }
            facts.put("safetyTriggered", safetyTriggered);
            facts.put("safetyGuidanceRequired", safetyTriggered ? SAFETY_GUIDANCE : "");
            String systemPrompt = "你是高校体质健康系统桌面助手的“状态相关性参考”文案助手。"
                    + "仅根据提供的非身份化汇总事实（训练打卡负荷、完成率、饮食记录、自评心情标签），"
                    + "用简体中文输出 1–2 句温和、克制的状态相关性参考提示。"
                    + "只输出 JSON：{\"hint\":\"1–2句中文提示\"}。"
                    + "禁止医疗或心理诊断，禁止出现诊断、确诊、抑郁、焦虑症、疾病、处方、药物、治疗、病因等词；"
                    + "不推断病因，不编造未提供事实，不承诺疗效；"
                    + "不要输出姓名、学号、登录名等身份信息；建议仅限补水、规律作息、均衡饮食、适当减量或休息、"
                    + "联系体育教师/校医/学校心理中心。";
            String payload = objectMapper.writeValueAsString(facts);
            ExtLlmRouterService.LlmOutcome outcome = llmRouterService.invoke(
                    new ExtLlmRouterService.LlmRequest(
                            new ExtLlmRouterService.RouteContext(null, "ASSISTANT_MOOD_HINT"),
                            systemPrompt, payload, null));
            JsonNode node = jsonUtils.extractObject(outcome.content());
            String hint = node.path("hint").isTextual() ? node.path("hint").asText("") : "";
            hint = validateModelHint(hint);
            if (safetyTriggered) {
                hint = appendSafety(hint);
            }
            String modelName = outcome.actualModelVersion() == null || outcome.actualModelVersion().isBlank()
                    ? outcome.modelName() : outcome.actualModelVersion();
            return new MoodHintView(hint, "MODEL", true, modelName, null, DISCLAIMER,
                    safetyTriggered ? SAFETY_GUIDANCE : null, moodTag, summary.consents(),
                    usedDimensions(summary, moodTag), LocalDateTime.now(clock));
        } catch (Exception ex) {
            return null;
        }
    }

    private static String validateModelHint(String raw) {
        String hint = raw == null ? "" : raw.replaceAll("\\s+", " ").trim();
        if (hint.length() < 8 || hint.length() > 180) {
            throw new IllegalArgumentException("MODEL_OUTPUT_LENGTH");
        }
        for (String banned : BANNED_MODEL_TERMS) {
            if (hint.contains(banned)) {
                throw new IllegalArgumentException("MODEL_OUTPUT_UNSAFE");
            }
        }
        if (sentenceCount(hint) > 2) {
            throw new IllegalArgumentException("MODEL_OUTPUT_TOO_LONG");
        }
        return ensureTerminalPunctuation(hint);
    }

    private static String appendSafety(String hint) {
        String base = ensureTerminalPunctuation(hint);
        // 固定引导本身占 1 句；模型提示只保留 1 句，确保总共不超过 2 句。
        String first = firstSentence(base);
        return first + SAFETY_GUIDANCE;
    }

    private static String ruleHint(DailySummaryView summary, String moodTag) {
        boolean training = summary.consents().training();
        boolean nutrition = summary.consents().nutrition();
        Integer load = summary.training3d().loadSum();
        boolean loadHigh = training && ((load != null && load >= 450) || summary.training3d().discomfortCount() > 0);
        boolean proteinLow = nutrition && summary.diet3d().coverageDays() > 0
                && summary.diet3d().proteinG() != null
                && summary.diet3d().proteinG().doubleValue() < 45.0 * summary.diet3d().coverageDays();

        if ("焦虑".equals(moodTag)) {
            return "你选择了“焦虑”，这只是状态相关性参考；建议先放慢节奏、做几次舒缓呼吸，并与信任的人聊聊。";
        }
        if (summary.training3d().discomfortCount() > 0) {
            return "近 3 天打卡中出现过身体不适，请把恢复放在首位，暂停高强度训练并观察身体反应。";
        }
        if (loadHigh && proteinLow) {
            return "近 3 天训练负荷偏高，同时饮食中蛋白质记录偏少，可能更容易感到疲惫，建议适当减量、补足饮水与正餐。";
        }
        if (loadHigh) {
            return "近 3 天训练负荷偏高，可能更容易感到疲劳，建议安排恢复、保证睡眠并补足水分。";
        }
        if ("疲惫".equals(moodTag)) {
            return "你选择了“疲惫”，可能与近期训练负荷或饮食作息有关；建议优先补足睡眠、水分与正餐，训练可适当减量。";
        }
        if ("轻松".equals(moodTag)) {
            return "你选择了“轻松”，近期记录整体较平稳；可继续保持规律作息、均衡饮食与适量运动。";
        }
        if (!training && !nutrition) {
            return "尚未开启训练或饮食授权，仅结合自评心情给出一般性提示：保持规律作息、适量活动与充足饮水。";
        }
        if (training && summary.training3d().loggedCount() == 0 && !nutrition) {
            return "近 3 天暂无训练打卡记录，尚不足以判断状态变化；可保持规律作息、适量活动与充足饮水。";
        }
        if (proteinLow) {
            return "近 3 天饮食记录中蛋白质偏少，可能让恢复感打折扣，建议正餐适当增加优质蛋白并补足饮水。";
        }
        return "近 3 天记录整体较平稳，可继续保持规律训练、均衡饮食与充足饮水，并留意身体感受。";
    }

    private static List<String> usedDimensions(DailySummaryView summary, String moodTag) {
        List<String> used = new ArrayList<>();
        if (summary.consents().training()) {
            used.add("TRAINING");
        }
        if (summary.consents().nutrition()) {
            used.add("NUTRITION");
        }
        if (moodTag != null) {
            used.add("MOOD");
        }
        return used;
    }

    private static String normalizeMoodTag(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String tag = raw.trim();
        if (!MOOD_TAGS.contains(tag)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "心情标签仅支持：轻松、一般、疲惫、焦虑",
                    List.of(new FieldErrorItem("moodTag", "可选值：轻松 / 一般 / 疲惫 / 焦虑")));
        }
        return tag;
    }

    private static int sentenceCount(String text) {
        if (text == null || text.isBlank()) {
            return 0;
        }
        int count = 0;
        for (String part : text.split("[。！？!?]+")) {
            if (!part.trim().isEmpty()) {
                count++;
            }
        }
        return Math.max(1, count);
    }

    private static String ensureTerminalPunctuation(String text) {
        String t = text.trim();
        if (t.isEmpty()) {
            return t;
        }
        char last = t.charAt(t.length() - 1);
        return (last == '。' || last == '！' || last == '？' || last == '!' || last == '?') ? t : t + "。";
    }

    private static String firstSentence(String text) {
        String t = ensureTerminalPunctuation(text);
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            if (c == '。' || c == '！' || c == '？' || c == '!' || c == '?') {
                return t.substring(0, i + 1);
            }
        }
        return t;
    }

    private static String trim(String value, int max) {
        if (value == null) {
            return "";
        }
        String t = value.replaceAll("\\s+", " ").trim();
        return t.length() <= max ? t : t.substring(0, max);
    }

    private static BigDecimal nvl(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }
}