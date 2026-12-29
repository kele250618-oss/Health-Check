package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.healthcheck.common.ApiException;
import com.healthcheck.config.AppProperties;
import com.healthcheck.domain.TestRecord;
import com.healthcheck.domain.User;
import com.healthcheck.dto.ResultView;
import com.healthcheck.ext.domain.ExtAiAuditLog;
import com.healthcheck.ext.domain.ExtHealthScreening;
import com.healthcheck.ext.domain.ExtLlmAnalysisOutput;
import com.healthcheck.ext.domain.ExtTrainingPrescription;
import com.healthcheck.ext.mapper.ExtHealthScreeningMapper;
import com.healthcheck.ext.mapper.ExtLlmAnalysisOutputMapper;
import com.healthcheck.ext.mapper.ExtTrainingPrescriptionMapper;
import com.healthcheck.ext.service.ExtDesensitizationGateway.Snapshot;
import com.healthcheck.ext.service.ExtLlmRouterService.LlmOutcome;
import com.healthcheck.ext.service.ExtLlmRouterService.LlmRequest;
import com.healthcheck.ext.service.ExtLlmRouterService.RouteContext;
import com.healthcheck.mapper.UserMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.NotificationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * F2 训练指南与 FITT-VP 处方草案：健康筛查门控 -> 模型/规则草案 -> 状态机 -> 教师复核门控。
 */
@Service
public class ExtTrainingService {

    private static final String BIZ = "PRESCRIPTION";
    private static final String AI_DISCLAIMER = "AI参考建议，处方草案须经体育教师复核后方可执行";
    private static final String RULE_DISCLAIMER = "当前为纯规则回退草案，须经体育教师复核后方可执行";
    private static final Set<String> STATES = Set.of("PENDING_REVIEW", "DRAFT", "APPROVED", "REJECTED", "REFERRAL_ONLY");

    private final ExtAccessService accessService;
    private final ExtDesensitizationGateway gateway;
    private final ExtFittVpValidator validator;
    private final ExtLlmRouterService router;
    private final ExtLlmAnalysisOutputMapper outputMapper;
    private final ExtTrainingPrescriptionMapper prescriptionMapper;
    private final ExtHealthScreeningMapper screeningMapper;
    private final ExtAuditService auditService;
    private final ExtJsonUtils jsonUtils;
    private final ObjectMapper objectMapper;
    private final AppProperties appProperties;
    private final NotificationService notificationService;
    private final UserMapper userMapper;

    public ExtTrainingService(ExtAccessService accessService, ExtDesensitizationGateway gateway,
                              ExtFittVpValidator validator, ExtLlmRouterService router,
                              ExtLlmAnalysisOutputMapper outputMapper, ExtTrainingPrescriptionMapper prescriptionMapper,
                              ExtHealthScreeningMapper screeningMapper, ExtAuditService auditService,
                              ExtJsonUtils jsonUtils, ObjectMapper objectMapper, AppProperties appProperties,
                              NotificationService notificationService, UserMapper userMapper) {
        this.accessService = accessService;
        this.gateway = gateway;
        this.validator = validator;
        this.router = router;
        this.outputMapper = outputMapper;
        this.prescriptionMapper = prescriptionMapper;
        this.screeningMapper = screeningMapper;
        this.auditService = auditService;
        this.jsonUtils = jsonUtils;
        this.objectMapper = objectMapper;
        this.appProperties = appProperties;
        this.notificationService = notificationService;
        this.userMapper = userMapper;
    }

    public record ScreeningRequest(Boolean chestPainOrDizziness, Boolean cardioCerebrovascularDisease,
                                   Boolean uncontrolledHypertension, Boolean recentSurgeryOrFracture,
                                   Boolean pregnancyOrPostpartum, Boolean severeAsthmaOrBreathless,
                                   Boolean infectiousOrFever, Boolean otherHighRisk,
                                   Boolean discomfortDuringExercise, Boolean chronicDiseaseOrMedication,
                                   Boolean recentSedentaryOrFatigue, Boolean injuryHistory,
                                   Boolean isRegularlyActive, String desiredIntensity) {
    }

    public record CreateRequest(Long testId, ScreeningRequest screening) {
    }

    public record ReviewRequest(String action, String comment, JsonNode fittVpDraft) {
    }

    public record PrescriptionView(Long id, Long testId, Long analysisOutputId, String weaknessTags,
                                   String screeningLevel, JsonNode fittVpDraft, String referralAdvice,
                                   String state, boolean executable, Long reviewerId, String reviewerName,
                                   String reviewComment, LocalDateTime reviewedAt, int lockVersion,
                                   LocalDateTime createdAt, LocalDateTime updatedAt, String statusNote,
                                   String disclaimer) {
    }

    /** 只读审批时间轴节点：谁（角色/姓名）→ 何时 → 动作 → 意见与状态变化。 */
    public record TimelineEvent(Long id, String action, String actionLabel, Long actorId, String actorName,
                                String actorRole, String actorRoleLabel, LocalDateTime time, String comment,
                                String fromState, String toState) {
    }

    @Transactional
    public PrescriptionView create(CreateRequest request) {
        SecurityUser user = accessService.requireStudent();
        TestRecord test = accessService.requireStudentLatestPublishedTest(user, request == null ? null : request.testId());
        accessService.requireStudentEnabled(user, BIZ, test);
        if (request == null || request.screening() == null) {
            throw ApiException.unprocessable("SCREENING_REQUIRED", "生成训练指南前必须完成健康筛查");
        }
        ScreeningRequest screeningRequest = request.screening();
        ScreeningResult screening = evaluateScreening(screeningRequest);
        Snapshot snapshot = gateway.build(test);
        String weaknessTags = truncate(String.join(",", snapshot.weaknessCodes()), 255);
        LocalDateTime now = LocalDateTime.now();
        screeningMapper.expireStale(user.getId(), now);
        ExtHealthScreening persistedScreening = persistScreening(user.getId(), screeningRequest, screening, now);

        String promptVersion = appProperties.getExtV2().getPromptVersion() + "-fitt";
        if ("HIGH".equals(screening.level)) {
            String revokeAdvice = truncate("最新健康筛查（#" + persistedScreening.getId()
                    + "）提示高风险，原训练方案已停止执行，仅保留转诊建议；" + screening.referralAdvice(), 500);
            // 先取回将被联动撤回的活跃处方，逐条补写升级转诊审计，保证旧处方时间轴也能解释状态变化。
            List<ExtTrainingPrescription> activeBefore = prescriptionMapper.findActiveByStudent(user.getId());
            prescriptionMapper.revokeActiveByStudent(user.getId(), revokeAdvice);
            for (ExtTrainingPrescription old : activeBefore) {
                auditService.logPrescriptionEvent("PRESCRIPTION_REFERRAL", old.getAnalysisOutputId(),
                        resolvePromptVersion(old), null, "系统（高风险筛查联动）", null, revokeAdvice,
                        auditContext(old.getId(), "ESCALATE", "SYSTEM", old.getState(), "REFERRAL_ONLY"));
            }
            ExtTrainingPrescription p = new ExtTrainingPrescription();
            p.setTestRecordId(test.getId());
            p.setAnalysisOutputId(null);
            p.setWeaknessTags(weaknessTags.isEmpty() ? null : weaknessTags);
            p.setScreeningLevel("HIGH");
            p.setFittVpDraft(null);
            p.setReferralAdvice(screening.referralAdvice());
            p.setState("REFERRAL_ONLY");
            prescriptionMapper.insert(p);
            auditService.logPrescriptionEvent("PRESCRIPTION_REFERRAL", null, promptVersion, null,
                    "系统（高风险筛查）", null, screening.referralAdvice(),
                    auditContext(p.getId(), "REFERRAL", "SYSTEM", null, "REFERRAL_ONLY"));
            return toView(prescriptionMapper.findById(p.getId()));
        }

        Long classId = accessService.classIdOf(test);
        if (!accessService.isBizFeatureEnabled(BIZ, classId)) {
            return fallbackDraft(test, snapshot, screening.level, weaknessTags, promptVersion,
                    "灰度开关 V2_PRESCRIPTION 已关闭，回退规则草案", false);
        }
        String systemPrompt = """
                你是高校体质健康测试系统的运动处方草案生成助手（提示词版本 %s），当前健康筛查等级为 %s。
                只能依据脱敏快照中的体测弱项提出参考性 FITT-VP 草案，严禁作疾病诊断或承诺疗效；严禁使用“冲刺、极限、憋气、翻倍、节食、空腹、加量”等表述。
                只输出 JSON 对象，字段必须且只能包含 focusItems、frequency、intensity、time、type、volume、progression、safety：
                {
                  "focusItems":["快照弱项itemCode，1-2个"],
                  "frequency":{"sessionsPerWeek":3,"note":"..."},
                  "intensity":{"rpeLow":2,"rpeHigh":4,"note":"..."},
                  "time":{"minutesLow":20,"minutesHigh":30,"note":"..."},
                  "type":{"aerobic":["快走"],"strength":["徒手深蹲"],"flexibility":["拉伸"]},
                  "volume":{"weeklyMinutesLow":60,"weeklyMinutesHigh":90,"note":"..."},
                  "progression":{"note":"保持当前强度范围，不自动加量，调整须经体育教师复核"},
                  "safety":["如出现胸痛、胸闷、头晕、心悸、呼吸困难或关节疼痛，立即停止并报告体育教师"]
                }
                安全阈值：%s
                只输出纯 JSON，不要输出 Markdown 代码块或额外解释。
                """.formatted(promptVersion, screening.level, screening.thresholdText);
        ObjectNode payload = objectMapper.createObjectNode();
        try {
            payload.set("snapshot", objectMapper.readTree(snapshot.desensitizedJson()));
            payload.put("screeningLevel", screening.level);
            payload.put("weaknessNames", String.join("、", snapshot.weaknessNames()));
        } catch (Exception ex) {
            throw new IllegalStateException("构造运动处方输入失败", ex);
        }
        List<String> allowedCodes = snapshot.results().stream().map(ResultView::getItemCode).toList();
        try {
            LlmOutcome outcome = router.invoke(new LlmRequest(new RouteContext(classId, BIZ), systemPrompt,
                    payload.toString(), null));
            JsonNode raw = jsonUtils.extractObject(outcome.content());
            ExtFittVpValidator.Result validation = validator.validate(raw, screening.level, allowedCodes);
            if (!validation.valid()) {
                return fallbackDraft(test, snapshot, screening.level, weaknessTags, promptVersion,
                        "模型草案未通过安全阈值校验：" + validation.reason(), true);
            }
            String wrapper = buildWrapper(validation.normalized());
            ExtLlmAnalysisOutput output = saveOutput(test.getId(), outcome.providerCode(), outcome.actualModelVersion(),
                    promptVersion, outcome.fallbackSwitch(), snapshot.desensitizedJson(), wrapper, "SUCCESS", AI_DISCLAIMER);
            auditService.logCall(output.getId(), outcome.providerCode(), outcome.actualModelVersion(), promptVersion,
                    snapshot.desensitizedJson());
            return insertDraft(test.getId(), output.getId(), weaknessTags, screening.level,
                    validation.normalized().toString());
        } catch (ExtModelUnavailableException ex) {
            return fallbackDraft(test, snapshot, screening.level, weaknessTags, promptVersion,
                    "模型渠道均不可用：" + ex.getMessage(), false);
        } catch (Exception ex) {
            return fallbackDraft(test, snapshot, screening.level, weaknessTags, promptVersion,
                    "处方草案生成异常，回退规则草案：" + ex.getMessage(), true);
        }
    }

    private PrescriptionView fallbackDraft(TestRecord test, Snapshot snapshot, String level, String weaknessTags,
                                           String promptVersion, String reason, boolean markSwitch) {
        ObjectNode draft = buildRuleDraft(snapshot, level);
        try {
            String wrapper = buildWrapper(draft);
            ExtLlmAnalysisOutput output = saveOutput(test.getId(), null, null, promptVersion, markSwitch,
                    snapshot.desensitizedJson(), wrapper, "FALLBACK_RULE", RULE_DISCLAIMER);
            String safeReason = reason == null ? "纯规则回退" : (reason.length() > 400 ? reason.substring(0, 400) : reason);
            auditService.logFallbackRule(output.getId(), promptVersion, snapshot.desensitizedJson(), safeReason);
            return insertDraft(test.getId(), output.getId(), weaknessTags, level, draft.toString());
        } catch (Exception ex) {
            throw ApiException.unprocessable("PRESCRIPTION_FALLBACK_FAILED", "规则处方草案生成失败，请稍后重试");
        }
    }

    private PrescriptionView insertDraft(Long testId, Long analysisOutputId, String weaknessTags, String level,
                                         String draftJson) {
        ExtTrainingPrescription p = new ExtTrainingPrescription();
        p.setTestRecordId(testId);
        p.setAnalysisOutputId(analysisOutputId);
        p.setWeaknessTags(weaknessTags == null || weaknessTags.isEmpty() ? null : weaknessTags);
        p.setScreeningLevel(level);
        p.setFittVpDraft(draftJson);
        p.setReferralAdvice(null);
        p.setState("DRAFT");
        prescriptionMapper.insert(p);
        return toView(prescriptionMapper.findById(p.getId()));
    }

    private ObjectNode buildRuleDraft(Snapshot snapshot, String level) {
        boolean medium = "MEDIUM".equals(level);
        int sessions = 3;
        ObjectNode draft = objectMapper.createObjectNode();
        ArrayNode focus = draft.putArray("focusItems");
        List<ResultView> sorted = new ArrayList<>(snapshot.results());
        sorted.sort(Comparator.comparing((ResultView r) -> r.getContribution() == null ? java.math.BigDecimal.valueOf(9999) : r.getContribution()));
        for (int i = 0; i < sorted.size() && i < 2; i++) {
            focus.add(sorted.get(i).getItemCode());
        }
        ObjectNode frequency = draft.putObject("frequency");
        frequency.put("sessionsPerWeek", sessions);
        frequency.put("note", "从每周 " + sessions + " 次开始，适应后再由体育教师评估是否调整");
        ObjectNode intensity = draft.putObject("intensity");
        intensity.put("rpeLow", 2);
        intensity.put("rpeHigh", medium ? 4 : 5);
        intensity.put("note", "以运动中仍能正常对话为宜（RPE " + (medium ? "2~4" : "2~5") + "），不做冲刺或极限强度");
        ObjectNode time = draft.putObject("time");
        int lowMinutes = 15;
        int highMinutes = medium ? 30 : 40;
        time.put("minutesLow", lowMinutes);
        time.put("minutesHigh", highMinutes);
        time.put("note", "热身与放松各约 5 分钟，单次总时长按体感循序渐进");
        ObjectNode type = draft.putObject("type");
        type.putArray("aerobic").add("快走").add("慢速骑行");
        type.putArray("strength").add("徒手深蹲").add("靠墙俯卧撑").add("臀桥");
        type.putArray("flexibility").add("静态拉伸");
        ObjectNode volume = draft.putObject("volume");
        volume.put("weeklyMinutesLow", sessions * lowMinutes);
        volume.put("weeklyMinutesHigh", sessions * highMinutes);
        volume.put("note", "先稳定频次与单次时长，不自动加量");
        ObjectNode progression = draft.putObject("progression");
        progression.put("note", "至少 4 周内保持同一强度与时长范围，不自动加量；任何调整须经体育教师复核");
        ArrayNode safety = draft.putArray("safety");
        safety.add("运动前热身 5 分钟，运动后放松拉伸，避免空腹或饱餐后立即运动");
        safety.add("如出现胸痛、胸闷、头晕、心悸、呼吸困难、关节疼痛或异常疲劳，立即停止并报告体育教师或校医");
        if (medium) {
            safety.add("存在筛查提示的关注因素，建议在教师现场看护下从低强度开始");
        }
        return draft;
    }

    private String buildWrapper(JsonNode draft) {
        ObjectNode root = objectMapper.createObjectNode();
        root.set("output", draft);
        root.set("conflicts", objectMapper.createArrayNode());
        return root.toString();
    }

    private ExtLlmAnalysisOutput saveOutput(Long testId, String provider, String model, String promptVersion,
                                            boolean fallbackSwitch, String desensitizedInput, String outputJson,
                                            String status, String disclaimer) {
        ExtLlmAnalysisOutput output = new ExtLlmAnalysisOutput();
        output.setTestRecordId(testId);
        output.setBizType(BIZ);
        output.setProviderCode(provider);
        output.setActualModelVersion(model);
        output.setPromptVersion(promptVersion);
        output.setIsFallbackSwitch(fallbackSwitch);
        output.setDesensitizedInput(desensitizedInput);
        output.setOutputJson(outputJson);
        output.setStatus(status);
        output.setDisclaimerText(disclaimer);
        outputMapper.insert(output);
        return output;
    }

    public List<PrescriptionView> listMine() {
        SecurityUser user = accessService.requireStudent();
        accessService.requireEnabled(null, null);
        return prescriptionMapper.findByStudent(user.getId()).stream().map(this::toView).toList();
    }

    public PrescriptionView getMine(Long id) {
        SecurityUser user = accessService.requireStudent();
        ExtTrainingPrescription p = prescriptionMapper.findById(id);
        if (p == null) {
            throw ApiException.notFound("PRESCRIPTION_NOT_FOUND", "训练处方不存在");
        }
        TestRecord test = accessService.requireStudentPublishedTest(user, p.getTestRecordId());
        accessService.requireEnabled(BIZ, accessService.classIdOf(test));
        return toView(p);
    }

    @Transactional
    public PrescriptionView submit(Long id) {
        SecurityUser user = accessService.requireStudent();
        ExtTrainingPrescription p = prescriptionMapper.findByIdForUpdate(id);
        if (p == null) {
            throw ApiException.notFound("PRESCRIPTION_NOT_FOUND", "训练处方不存在");
        }
        TestRecord test = accessService.requireStudentPublishedTest(user, p.getTestRecordId());
        accessService.requireEnabled(BIZ, accessService.classIdOf(test));
        if (!"DRAFT".equals(p.getState())) {
            throw ApiException.conflict("INVALID_STATE", "仅 DRAFT 状态可提交复核，当前状态：" + p.getState());
        }
        int updated = prescriptionMapper.submit(id, p.getLockVersion() == null ? 0 : p.getLockVersion());
        if (updated != 1) {
            throw ApiException.conflict("STATE_CONFLICT", "处方状态已被更新，请刷新后重试");
        }
        auditService.logPrescriptionEvent("PRESCRIPTION_SUBMIT", p.getAnalysisOutputId(), resolvePromptVersion(p),
                user.getId(), actorName(user), "SUBMIT", null,
                auditContext(id, "SUBMIT", user.getRole(), "DRAFT", "PENDING_REVIEW"));
        return toView(prescriptionMapper.findById(id));
    }

    public List<PrescriptionView> listForStaff(String state) {
        SecurityUser user = accessService.requireStaff();
        accessService.requireEnabled(null, null);
        String normalized = state == null || state.isBlank() ? "PENDING_REVIEW" : state.trim().toUpperCase(Locale.ROOT);
        List<ExtTrainingPrescription> rows;
        if ("ALL".equals(normalized)) {
            rows = prescriptionMapper.findRecentAll();
        } else {
            if (!STATES.contains(normalized)) {
                throw ApiException.unprocessable("INVALID_STATE", "不支持的处方状态筛选");
            }
            rows = prescriptionMapper.findByState(normalized);
        }
        List<PrescriptionView> result = new ArrayList<>();
        for (ExtTrainingPrescription p : rows) {
            if (!canStaffAccess(p.getTestRecordId())) {
                continue;
            }
            result.add(toView(p));
        }
        return result;
    }

    public PrescriptionView getForStaff(Long id) {
        SecurityUser user = accessService.requireStaff();
        ExtTrainingPrescription p = prescriptionMapper.findById(id);
        if (p == null) {
            throw ApiException.notFound("PRESCRIPTION_NOT_FOUND", "训练处方不存在");
        }
        TestRecord test = accessService.requireStaffTest(p.getTestRecordId());
        accessService.requireEnabled(BIZ, accessService.classIdOf(test));
        return toView(p);
    }

    @Transactional
    public PrescriptionView review(Long id, ReviewRequest request) {
        SecurityUser user = accessService.requireStaff();
        if (request == null || request.action() == null) {
            throw ApiException.unprocessable("INVALID_REVIEW", "复核动作不能为空");
        }
        String action = request.action().trim().toUpperCase(Locale.ROOT);
        if (!Set.of("APPROVE", "REJECT", "REVISE", "ESCALATE").contains(action)) {
            throw ApiException.unprocessable("INVALID_REVIEW", "复核动作仅支持 APPROVE/REJECT/REVISE/ESCALATE");
        }
        ExtTrainingPrescription p = prescriptionMapper.findByIdForUpdate(id);
        if (p == null) {
            throw ApiException.notFound("PRESCRIPTION_NOT_FOUND", "训练处方不存在");
        }
        TestRecord test = accessService.requireStaffTest(p.getTestRecordId());
        accessService.requireEnabled(BIZ, accessService.classIdOf(test));
        // 高风险为强制终态：任何审批动作（含通过/驳回/修订/升级）都必须拒绝，避免异常数据绕过风险门控。
        if ("HIGH".equalsIgnoreCase(p.getScreeningLevel())) {
            throw ApiException.unprocessable("HIGH_RISK_REFERRAL_ONLY", "高风险记录仅展示转诊建议，禁止审批");
        }
        if (!"PENDING_REVIEW".equals(p.getState())) {
            throw ApiException.conflict("INVALID_STATE", "仅 PENDING_REVIEW 状态可复核，当前状态：" + p.getState());
        }
        String comment = request.comment() == null ? "" : request.comment().trim();
        if (comment.length() > 500) {
            throw ApiException.unprocessable("INVALID_REVIEW", "复核意见不能超过 500 字");
        }
        if (("REJECT".equals(action) || "REVISE".equals(action) || "ESCALATE".equals(action)) && comment.isEmpty()) {
            throw ApiException.unprocessable("INVALID_REVIEW", "驳回、要求修改或升级转诊时必须填写复核意见");
        }
        int lock = p.getLockVersion() == null ? 0 : p.getLockVersion();
        String reviewerName = actorName(user);
        LocalDateTime now = LocalDateTime.now();
        String targetState;
        int updated;
        if ("APPROVE".equals(action)) {
            if (p.getFittVpDraft() == null || p.getFittVpDraft().isBlank()) {
                throw ApiException.unprocessable("INVALID_REVIEW", "处方草案为空，无法复核通过");
            }
            updated = prescriptionMapper.transition(id, lock, "PENDING_REVIEW", "APPROVED", user.getId(),
                    reviewerName, comment.isEmpty() ? "复核通过" : comment, now, null);
            targetState = "APPROVED";
        } else if ("REJECT".equals(action)) {
            updated = prescriptionMapper.transition(id, lock, "PENDING_REVIEW", "REJECTED", user.getId(),
                    reviewerName, comment, now, null);
            targetState = "REJECTED";
        } else if ("ESCALATE".equals(action)) {
            // 升级转诊：清空可执行草案、以复核意见作为转诊建议，CAS 防并发。
            updated = prescriptionMapper.escalate(id, lock, user.getId(), reviewerName, comment, now, comment);
            targetState = "REFERRAL_ONLY";
        } else {
            JsonNode draftNode = request.fittVpDraft();
            if (draftNode == null || !draftNode.isObject()) {
                throw ApiException.unprocessable("INVALID_REVIEW", "REVISE 必须提交修订后的 fittVpDraft 对象");
            }
            Snapshot snapshot = gateway.build(test);
            List<String> allowedCodes = snapshot.results().stream().map(ResultView::getItemCode).toList();
            ExtFittVpValidator.Result validation = validator.validate(draftNode, p.getScreeningLevel(), allowedCodes);
            if (!validation.valid()) {
                throw ApiException.unprocessable("INVALID_FITT_VP", "修订后的处方草案未通过安全阈值校验：" + validation.reason());
            }
            updated = prescriptionMapper.transition(id, lock, "PENDING_REVIEW", "PENDING_REVIEW", user.getId(),
                    reviewerName, comment, now, validation.normalized().toString());
            targetState = "PENDING_REVIEW";
        }
        if (updated != 1) {
            throw ApiException.conflict("STATE_CONFLICT", "处方状态已被更新，请刷新后重试");
        }
        auditService.logManualReview(p.getAnalysisOutputId(), resolvePromptVersion(p), user, action, comment,
                auditContext(id, action, user.getRole(), "PENDING_REVIEW", targetState));
        if (Set.of("APPROVE", "REJECT", "ESCALATE").contains(action)) {
            notifyReviewOutcome(action, p, test, comment, reviewerName);
        }
        return toView(prescriptionMapper.findById(id));
    }

    /** 学生端只读时间轴：校验处方归属本人与授权后返回。 */
    public List<TimelineEvent> timelineMine(Long id) {
        SecurityUser user = accessService.requireStudent();
        ExtTrainingPrescription p = prescriptionMapper.findById(id);
        if (p == null) {
            throw ApiException.notFound("PRESCRIPTION_NOT_FOUND", "训练处方不存在");
        }
        TestRecord test = accessService.requireStudentPublishedTest(user, p.getTestRecordId());
        accessService.requireEnabled(BIZ, accessService.classIdOf(test));
        return buildTimeline(p);
    }

    /** 教师端只读时间轴：仅可访问本人任教班级学生的处方。 */
    public List<TimelineEvent> timelineForStaff(Long id) {
        SecurityUser user = accessService.requireStaff();
        ExtTrainingPrescription p = prescriptionMapper.findById(id);
        if (p == null) {
            throw ApiException.notFound("PRESCRIPTION_NOT_FOUND", "训练处方不存在");
        }
        TestRecord test = accessService.requireStaffTest(p.getTestRecordId());
        accessService.requireEnabled(BIZ, accessService.classIdOf(test));
        return buildTimeline(p);
    }

    /**
     * 聚合生成节点与 ext_ai_audit_log 中的提交/通过/驳回/修订/升级转诊记录。
     * 新日志在 conflict_detail 中携带 prescriptionId/role/fromState/toState；旧日志缺角色时按操作人回查。
     */
    private List<TimelineEvent> buildTimeline(ExtTrainingPrescription p) {
        List<TimelineEvent> events = new ArrayList<>();
        boolean highDirect = "HIGH".equalsIgnoreCase(p.getScreeningLevel()) && p.getAnalysisOutputId() == null;
        if (!highDirect) {
            String genLabel = "生成处方草案";
            if (p.getAnalysisOutputId() != null) {
                ExtLlmAnalysisOutput output = outputMapper.findById(p.getAnalysisOutputId());
                if (output != null && "FALLBACK_RULE".equals(output.getStatus())) {
                    genLabel = "生成处方草案（规则回退）";
                } else if (output != null) {
                    genLabel = "生成处方草案（AI 参考）";
                }
            }
            events.add(new TimelineEvent(-1L, "GENERATE", genLabel, null, "系统", "SYSTEM", "系统",
                    p.getCreatedAt(), null, null, "DRAFT"));
        }
        int seq = 0;
        for (ExtAiAuditLog log : auditService.findPrescriptionEvents(p.getId())) {
            JsonNode ctx = readJson(log.getConflictDetail());
            String action = ctx != null && ctx.hasNonNull("action") ? ctx.get("action").asText() : null;
            if (action == null) {
                if ("PRESCRIPTION_SUBMIT".equals(log.getEventType())) {
                    action = "SUBMIT";
                } else if ("PRESCRIPTION_REFERRAL".equals(log.getEventType())) {
                    action = "REFERRAL";
                } else if ("MANUAL_REVIEW".equals(log.getEventType())) {
                    action = log.getReviewAction();
                }
            }
            if (action == null || action.isBlank()) {
                continue;
            }
            action = action.trim().toUpperCase(Locale.ROOT);
            String role = ctx != null && ctx.hasNonNull("role") ? ctx.get("role").asText() : resolveRole(log.getReviewerId(), action);
            String actorName = log.getReviewerName() == null || log.getReviewerName().isBlank()
                    ? ("SYSTEM".equalsIgnoreCase(role) ? "系统" : "—") : log.getReviewerName();
            String fromState = ctx != null && ctx.hasNonNull("fromState") ? ctx.get("fromState").asText() : defaultFromState(action);
            String toState = ctx != null && ctx.hasNonNull("toState") ? ctx.get("toState").asText() : defaultToState(action);
            events.add(new TimelineEvent(log.getId() == null ? (long) seq : log.getId(), action,
                    timelineActionLabel(action), log.getReviewerId(), actorName, role, roleLabel(role),
                    log.getCreatedAt(), log.getReviewComment(), fromState, toState));
            seq++;
        }
        if (events.isEmpty()) {
            String label = highDirect ? "高风险转诊判定" : "生成处方草案";
            String action = highDirect ? "REFERRAL" : "GENERATE";
            events.add(new TimelineEvent(-1L, action, label, null, "系统", "SYSTEM", "系统",
                    p.getCreatedAt(), p.getReferralAdvice(), null, highDirect ? "REFERRAL_ONLY" : "DRAFT"));
        }
        return events;
    }

    private void notifyReviewOutcome(String action, ExtTrainingPrescription p, TestRecord test,
                                     String comment, String reviewerName) {
        if (test == null || test.getStudentId() == null) {
            return;
        }
        String link = "/student/ext/training?prescriptionId=" + p.getId();
        String reviewerSuffix = reviewerName == null || reviewerName.isBlank() ? "" : "（复核教师：" + reviewerName + "）";
        switch (action) {
            case "APPROVE" -> notificationService.notify(test.getStudentId(),
                    NotificationService.TYPE_PRESCRIPTION_APPROVED, "训练处方已通过复核",
                    "你的训练处方 #" + p.getId() + " 已通过体育教师复核" + reviewerSuffix
                            + "，可按草案生成本周训练计划。", link);
            case "REJECT" -> notificationService.notify(test.getStudentId(),
                    NotificationService.TYPE_PRESCRIPTION_REJECTED, "训练处方被驳回",
                    "你的训练处方 #" + p.getId() + " 被驳回：" + comment
                            + "。请查看驳回意见后重新生成新草案。", link);
            case "ESCALATE" -> notificationService.notify(test.getStudentId(),
                    NotificationService.TYPE_PRESCRIPTION_REFERRAL, "训练处方已升级为转诊建议",
                    "你的训练处方 #" + p.getId() + " 已升级为转诊建议：" + comment
                            + "。请先完成医学评估，暂不执行训练处方。", link);
            default -> {
                // 其它动作不发通知
            }
        }
    }

    private String auditContext(Long prescriptionId, String action, String role, String fromState, String toState) {
        ObjectNode node = objectMapper.createObjectNode();
        node.put("prescriptionId", prescriptionId);
        node.put("action", action);
        if (role != null && !role.isBlank()) {
            node.put("role", role.toUpperCase(Locale.ROOT));
        }
        if (fromState != null) {
            node.put("fromState", fromState);
        }
        if (toState != null) {
            node.put("toState", toState);
        }
        return node.toString();
    }

    private String resolvePromptVersion(ExtTrainingPrescription p) {
        String promptVersion = appProperties.getExtV2().getPromptVersion() + "-fitt";
        if (p.getAnalysisOutputId() != null) {
            ExtLlmAnalysisOutput linked = outputMapper.findById(p.getAnalysisOutputId());
            if (linked != null && linked.getPromptVersion() != null) {
                promptVersion = linked.getPromptVersion();
            }
        }
        return promptVersion;
    }

    private String resolveRole(Long actorId, String action) {
        if (actorId != null) {
            User user = userMapper.findById(actorId);
            if (user != null && user.getRole() != null && !user.getRole().isBlank()) {
                return user.getRole().toUpperCase(Locale.ROOT);
            }
        }
        if ("SUBMIT".equals(action)) {
            return "STUDENT";
        }
        if ("REFERRAL".equals(action) || "GENERATE".equals(action)) {
            return "SYSTEM";
        }
        return "TEACHER";
    }

    private JsonNode readJson(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            return objectMapper.readTree(raw);
        } catch (Exception ignored) {
            return null;
        }
    }

    private static String defaultFromState(String action) {
        return switch (action) {
            case "SUBMIT" -> "DRAFT";
            case "APPROVE", "REJECT", "REVISE", "ESCALATE" -> "PENDING_REVIEW";
            default -> null;
        };
    }

    private static String defaultToState(String action) {
        return switch (action) {
            case "SUBMIT", "REVISE" -> "PENDING_REVIEW";
            case "APPROVE" -> "APPROVED";
            case "REJECT" -> "REJECTED";
            case "ESCALATE", "REFERRAL" -> "REFERRAL_ONLY";
            case "GENERATE" -> "DRAFT";
            default -> null;
        };
    }

    private static String timelineActionLabel(String action) {
        return switch (action) {
            case "GENERATE" -> "生成处方草案";
            case "SUBMIT" -> "提交复核";
            case "APPROVE" -> "审批通过";
            case "REJECT" -> "驳回";
            case "REVISE" -> "要求修改";
            case "ESCALATE" -> "升级转诊";
            case "REFERRAL" -> "高风险转诊判定";
            default -> action;
        };
    }

    private static String roleLabel(String role) {
        if (role == null) {
            return "用户";
        }
        return switch (role.toUpperCase(Locale.ROOT)) {
            case "STUDENT" -> "学生";
            case "TEACHER" -> "教师";
            case "ADMIN" -> "管理员";
            case "SYSTEM" -> "系统";
            case "GENERAL_USER" -> "普通用户";
            case "ACADEMIC_AFFAIRS" -> "院系教务";
            default -> role;
        };
    }

    private static String actorName(SecurityUser user) {
        return user.getDisplayName() == null || user.getDisplayName().isBlank() ? user.getLogin() : user.getDisplayName();
    }

    private boolean canStaffAccess(Long testId) {
        try {
            accessService.requireStaffTest(testId);
            return true;
        } catch (ApiException ex) {
            return false;
        }
    }

    private record ScreeningResult(String level, String referralAdvice, String thresholdText) {
    }

    private ScreeningResult evaluateScreening(ScreeningRequest s) {
        List<String> highReasons = new ArrayList<>();
        if (isTrue(s.chestPainOrDizziness())) highReasons.add("运动中或日常出现胸痛、胸闷、晕厥、心悸");
        if (isTrue(s.cardioCerebrovascularDisease())) highReasons.add("已诊断心血管/脑血管疾病或医嘱限制运动");
        if (isTrue(s.uncontrolledHypertension())) highReasons.add("血压未控制");
        if (isTrue(s.recentSurgeryOrFracture())) highReasons.add("近 3 个月内有手术、骨折或严重损伤");
        if (isTrue(s.pregnancyOrPostpartum())) highReasons.add("处于妊娠或产后早期");
        if (isTrue(s.severeAsthmaOrBreathless())) highReasons.add("哮喘急性发作或静息呼吸困难");
        if (isTrue(s.infectiousOrFever())) highReasons.add("发热或急性感染期");
        if (isTrue(s.otherHighRisk())) highReasons.add("其他医生明确建议不宜运动的情况");
        if (isTrue(s.discomfortDuringExercise())) highReasons.add("既往运动中曾出现胸痛、头晕、心悸或呼吸困难");
        List<String> mediumReasons = new ArrayList<>();
        if (isTrue(s.chronicDiseaseOrMedication())) mediumReasons.add("慢性病或长期用药");
        if (isTrue(s.recentSedentaryOrFatigue())) mediumReasons.add("近期长期久坐或明显疲劳");
        if (isTrue(s.injuryHistory())) mediumReasons.add("既往运动损伤或关节不适");
        if (!highReasons.isEmpty()) {
            String advice = "筛查发现运动前风险因素（" + String.join("；", highReasons)
                    + "）。本系统不为高风险个体生成可执行运动处方，请先到校医院或正规医疗机构进行运动风险评估，并携带评估意见咨询体育教师；在获得明确许可前不要自行进行中高强度训练。如出现胸痛、晕厥、呼吸困难等情况请立即就医。";
            return new ScreeningResult("HIGH", truncate(advice, 500),
                    "高风险仅生成转诊建议，禁止生成可执行处方与 FITT-VP 草案。");
        }
        if (!mediumReasons.isEmpty()) {
            return new ScreeningResult("MEDIUM", null,
                    "每周 2~4 次；RPE 2~4；单次 10~45 分钟；每周总量 20~180 分钟；须包含停止信号与“不自动加量”。关注因素："
                            + String.join("；", mediumReasons));
        }
        return new ScreeningResult("LOW", null,
                "每周 3~5 次；RPE 2~6；单次 15~60 分钟；每周总量 45~300 分钟；须包含停止信号与“不自动加量”。");
    }

    private static boolean isTrue(Boolean value) {
        return Boolean.TRUE.equals(value);
    }

    private String normalizeIntensity(String value) {
        if (value == null || value.isBlank()) {
            return "MODERATE";
        }
        String normalized = value.trim().toUpperCase(Locale.ROOT);
        return Set.of("LIGHT", "MODERATE", "VIGOROUS").contains(normalized) ? normalized : "MODERATE";
    }

    /**
     * 将本次 PAR-Q+/ACSM 结构化筛查结果落库；有效期 12 个月，不保存任何自由文本病史。
     * 高风险必须 clearancerequired=1，并与 ext_training_prescription 的 REFERRAL_ONLY 联动。
     */
    private ExtHealthScreening persistScreening(Long studentId, ScreeningRequest s, ScreeningResult result,
                                                LocalDateTime now) {
        ExtHealthScreening row = new ExtHealthScreening();
        row.setStudentId(studentId);
        row.setQuestionnaireVersion("PARQ-PLUS-ACSM-v1");
        boolean regularlyActive = isTrue(s.isRegularlyActive());
        boolean cmrDisease = isTrue(s.cardioCerebrovascularDisease()) || isTrue(s.uncontrolledHypertension())
                || isTrue(s.chronicDiseaseOrMedication());
        boolean warningSymptoms = isTrue(s.chestPainOrDizziness()) || isTrue(s.severeAsthmaOrBreathless())
                || isTrue(s.discomfortDuringExercise());
        String intensity = normalizeIntensity(s.desiredIntensity());
        row.setIsRegularlyActive(regularlyActive);
        row.setHasCmrDisease(cmrDisease);
        row.setHasWarningSymptoms(warningSymptoms);
        row.setDesiredIntensity(intensity);
        ObjectNode answers = objectMapper.createObjectNode();
        answers.put("chestPainOrDizziness", isTrue(s.chestPainOrDizziness()));
        answers.put("cardioCerebrovascularDisease", isTrue(s.cardioCerebrovascularDisease()));
        answers.put("uncontrolledHypertension", isTrue(s.uncontrolledHypertension()));
        answers.put("recentSurgeryOrFracture", isTrue(s.recentSurgeryOrFracture()));
        answers.put("pregnancyOrPostpartum", isTrue(s.pregnancyOrPostpartum()));
        answers.put("severeAsthmaOrBreathless", isTrue(s.severeAsthmaOrBreathless()));
        answers.put("infectiousOrFever", isTrue(s.infectiousOrFever()));
        answers.put("otherHighRisk", isTrue(s.otherHighRisk()));
        answers.put("discomfortDuringExercise", isTrue(s.discomfortDuringExercise()));
        answers.put("chronicDiseaseOrMedication", isTrue(s.chronicDiseaseOrMedication()));
        answers.put("recentSedentaryOrFatigue", isTrue(s.recentSedentaryOrFatigue()));
        answers.put("injuryHistory", isTrue(s.injuryHistory()));
        answers.put("isRegularlyActive", regularlyActive);
        answers.put("desiredIntensity", intensity);
        row.setAnswersJson(answers.toString());
        row.setScreeningLevel(result.level());
        row.setClearanceRequired("HIGH".equals(result.level()));
        row.setStatus("ACTIVE");
        row.setValidUntil(now.plusMonths(12));
        screeningMapper.insert(row);
        return screeningMapper.findById(row.getId());
    }

    private PrescriptionView toView(ExtTrainingPrescription p) {
        JsonNode draft = null;
        if (p.getFittVpDraft() != null && !p.getFittVpDraft().isBlank()) {
            try {
                draft = objectMapper.readTree(p.getFittVpDraft());
            } catch (Exception ignored) {
                draft = null;
            }
        }
        String state = p.getState();
        String note = switch (state == null ? "" : state) {
            case "DRAFT" -> "草案已生成，尚未提交教师复核；当前不可作为执行依据";
            case "PENDING_REVIEW" -> "已提交教师复核，复核通过前不可作为执行依据";
            case "APPROVED" -> "教师已复核通过，可作为参考性执行依据";
            case "REJECTED" -> "教师已驳回，请根据复核意见调整后重新发起";
            case "REFERRAL_ONLY" -> "HIGH".equalsIgnoreCase(p.getScreeningLevel())
                    ? "健康筛查为高风险，仅提供转诊建议，不生成可执行运动处方"
                    : "经体育教师复核升级为转诊建议，请先完成医学评估，暂不执行训练处方";
            default -> "";
        };
        String disclaimer = "REFERRAL_ONLY".equals(state)
                ? "本结果仅为健康筛查后的转诊建议，不构成医疗诊断"
                : (p.getAnalysisOutputId() == null ? "处方草案须经体育教师复核后方可执行" : AI_DISCLAIMER);
        return new PrescriptionView(p.getId(), p.getTestRecordId(), p.getAnalysisOutputId(), p.getWeaknessTags(),
                p.getScreeningLevel(), draft, p.getReferralAdvice(), state, "APPROVED".equals(state),
                p.getReviewerId(), p.getReviewerName(), p.getReviewComment(), p.getReviewedAt(),
                p.getLockVersion() == null ? 0 : p.getLockVersion(), p.getCreatedAt(), p.getUpdatedAt(), note, disclaimer);
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return "";
        }
        return value.length() > max ? value.substring(0, max) : value;
    }
}