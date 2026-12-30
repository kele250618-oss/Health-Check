package com.healthcheck.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.domain.PetInteractionLog;
import com.healthcheck.domain.PetState;
import com.healthcheck.dto.PetBlanketRequest;
import com.healthcheck.dto.PetBlanketView;
import com.healthcheck.dto.PetInteractionRequest;
import com.healthcheck.dto.PetInteractionResultView;
import com.healthcheck.dto.PetInteractionView;
import com.healthcheck.dto.PetStateRequest;
import com.healthcheck.dto.PetStateView;
import com.healthcheck.mapper.PetInteractionMapper;
import com.healthcheck.mapper.PetStateMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;

/**
 * 小析桌宠持久化与业务结算：
 * <ul>
 *   <li>状态快照按登录用户隔离（user_id）；首次读取返回默认快照且不落库；</li>
 *   <li>交互日志幂等（user_id + idempotency_key），亲密度增量由服务端权威计算；</li>
 *   <li>交互结算在同一事务中持有状态行锁（SELECT ... FOR UPDATE），并发不同 key 串行累加、
 *       并发同 key 仅生效一次；唯一键 (user_id, idempotency_key) 作为最后兜底，捕获
 *       DuplicateKeyException 后回查原始记录并返回 duplicate=true。</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class PetService {

    /** recentInteractions 最多返回的条数。 */
    public static final int RECENT_INTERACTION_LIMIT = 10;

    /** 服务端权威亲密度增量；客户端仅提交 type，不参与增量计算。 */
    public static final Map<String, Integer> INTIMACY_DELTAS = Map.of(
            "sleep_with_blanket", 5,
            "wake_up", 2,
            "drag_drop", 1,
            "fall_recover", 3,
            "comfort", 4,
            "reset_position", 0);

    private final PetStateMapper petStateMapper;
    private final PetInteractionMapper petInteractionMapper;
    private final ObjectMapper objectMapper;
    private final TransactionTemplate transactionTemplate;

    // ==================== 状态快照 ====================

    /** GET /api/pet/state：首次访问返回默认快照（persisted=false），不落库。 */
    public PetStateView getState() {
        SecurityUser user = SecurityUtils.requireUser();
        return loadStateView(user.getId());
    }

    /** POST /api/pet/state：校验后按 user_id upsert，返回与 GET 同构的完整视图。 */
    @Transactional
    public PetStateView saveState(JsonNode body) {
        SecurityUser user = SecurityUtils.requireUser();
        PetStateRequest request = PetStateRequest.from(body);
        LocalDateTime now = now();

        PetState state = new PetState();
        state.setUserId(user.getId());
        state.setX(request.x());
        state.setY(request.y());
        state.setState(request.state());
        state.setFacing(request.facing());
        state.setSleeping(request.sleeping());
        state.setScale(request.scale());
        PetBlanketRequest blanket = request.blanket();
        state.setBlanketProvided(blanket != null);
        if (blanket != null) {
            state.setBlanketX(blanket.x());
            state.setBlanketY(blanket.y());
            state.setBlanketUnlocked(blanket.unlocked());
            state.setBlanketVisible(blanket.visible());
        } else {
            // 仅 INSERT 分支使用默认 blanket；ON DUPLICATE KEY 时由 blanketProvided=false 保留已有 blanket。
            state.setBlanketX(PetStateRequest.DEFAULT_BLANKET_X);
            state.setBlanketY(PetStateRequest.DEFAULT_BLANKET_Y);
            state.setBlanketUnlocked(PetStateRequest.DEFAULT_BLANKET_UNLOCKED);
            state.setBlanketVisible(PetStateRequest.DEFAULT_BLANKET_VISIBLE);
        }
        state.setCreatedAt(now);
        state.setUpdatedAt(now);
        petStateMapper.upsert(state);

        return loadStateView(user.getId());
    }

    // ==================== 交互日志 ====================

    /**
     * POST /api/pet/interactions：幂等记录交互并按服务端权威增量结算亲密度。
     * <p>事务边界由 {@link TransactionTemplate} 控制：唯一键冲突必须在事务回滚后回查已有记录，
     * 避免把“重复插入失败”与“亲密度已累加”混在同一事务里。</p>
     */
    public PetInteractionResultView recordInteraction(JsonNode body) {
        SecurityUser user = SecurityUtils.requireUser();
        PetInteractionRequest request = PetInteractionRequest.from(body);
        Long userId = user.getId();
        String key = request.idempotencyKey();
        int delta = INTIMACY_DELTAS.get(request.type());
        String payloadJson = serializePayload(request.payload());
        LocalDateTime now = now();

        try {
            InteractionOutcome outcome = transactionTemplate.execute(status ->
                    settleInteraction(userId, request.type(), key, payloadJson, delta, now));
            if (outcome == null) {
                throw new IllegalStateException("交互结算事务未返回结果");
            }
            return toResultView(outcome.log(), outcome.duplicate());
        } catch (DuplicateKeyException ex) {
            // 并发重复由唯一键 (user_id, idempotency_key) 兜底：回查原始记录并返回 duplicate=true。
            PetInteractionLog existing = petInteractionMapper.findByUserAndKey(userId, key);
            if (existing == null) {
                throw ex;
            }
            return toResultView(existing, true);
        }
    }

    private InteractionOutcome settleInteraction(Long userId, String type, String key, String payloadJson,
                                                 int delta, LocalDateTime now) {
        // 1) 确保状态行存在（不存在则以默认快照创建），随后锁定该行，串行化同一用户的交互结算。
        petStateMapper.ensureDefaultRow(userId, now);
        PetState state = petStateMapper.findByUserIdForUpdate(userId);
        if (state == null) {
            throw new IllegalStateException("桌宠状态行创建失败");
        }
        // 2) 幂等检查（当前读）：并发同 key 的后来者在此看到已提交的原始记录。
        PetInteractionLog existing = petInteractionMapper.findByUserAndKeyForUpdate(userId, key);
        if (existing != null) {
            return new InteractionOutcome(existing, true);
        }
        // 3) 服务端权威结算：新累计 = 当前累计 + 增量；先插入流水再更新状态（同一事务）。
        int previousIntimacy = state.getIntimacy() == null ? 0 : state.getIntimacy();
        int newTotal = previousIntimacy + delta;

        PetInteractionLog log = new PetInteractionLog();
        log.setUserId(userId);
        log.setType(type);
        log.setIdempotencyKey(key);
        log.setPayload(payloadJson);
        log.setIntimacyDelta(delta);
        log.setIntimacyTotal(newTotal);
        log.setCreatedAt(now);
        petInteractionMapper.insert(log);
        petStateMapper.updateIntimacy(userId, newTotal, now);
        return new InteractionOutcome(log, false);
    }

    // ==================== 视图组装 ====================

    private PetStateView loadStateView(Long userId) {
        PetState state = petStateMapper.findByUserId(userId);
        if (state == null) {
            return defaultStateView();
        }
        List<PetInteractionView> recentInteractions = petInteractionMapper
                .findRecent(userId, RECENT_INTERACTION_LIMIT)
                .stream()
                .map(this::toInteractionView)
                .toList();
        int interactionCount = petInteractionMapper.countByUserId(userId);
        return new PetStateView(
                normalizeNumber(state.getX()),
                normalizeNumber(state.getY()),
                state.getState(),
                state.getFacing(),
                Boolean.TRUE.equals(state.getSleeping()),
                normalizeNumber(state.getScale()),
                new PetBlanketView(
                        normalizeNumber(state.getBlanketX()),
                        normalizeNumber(state.getBlanketY()),
                        Boolean.TRUE.equals(state.getBlanketUnlocked()),
                        Boolean.TRUE.equals(state.getBlanketVisible())),
                state.getIntimacy() == null ? 0 : state.getIntimacy(),
                true,
                state.getUpdatedAt(),
                recentInteractions,
                interactionCount);
    }

    private PetStateView defaultStateView() {
        return new PetStateView(
                normalizeNumber(PetStateRequest.DEFAULT_X),
                normalizeNumber(PetStateRequest.DEFAULT_Y),
                PetStateRequest.DEFAULT_STATE,
                PetStateRequest.DEFAULT_FACING,
                PetStateRequest.DEFAULT_SLEEPING,
                normalizeNumber(PetStateRequest.DEFAULT_SCALE),
                new PetBlanketView(
                        normalizeNumber(PetStateRequest.DEFAULT_BLANKET_X),
                        normalizeNumber(PetStateRequest.DEFAULT_BLANKET_Y),
                        PetStateRequest.DEFAULT_BLANKET_UNLOCKED,
                        PetStateRequest.DEFAULT_BLANKET_VISIBLE),
                0,
                false,
                null,
                List.of(),
                0);
    }

    private PetInteractionView toInteractionView(PetInteractionLog log) {
        return new PetInteractionView(
                log.getId(),
                log.getType(),
                log.getIdempotencyKey(),
                log.getIntimacyDelta(),
                log.getIntimacyTotal(),
                parsePayload(log.getPayload()),
                log.getCreatedAt());
    }

    private PetInteractionResultView toResultView(PetInteractionLog log, boolean duplicate) {
        return new PetInteractionResultView(
                log.getId(),
                log.getType(),
                log.getIdempotencyKey(),
                log.getIntimacyDelta(),
                log.getIntimacyTotal(),
                duplicate,
                parsePayload(log.getPayload()),
                log.getCreatedAt());
    }

    // ==================== 工具 ====================

    /** 统一时间来源：与服务端时区（Asia/Shanghai）一致，并截断到毫秒以匹配 DATETIME(3) 存储精度。 */
    private LocalDateTime now() {
        return LocalDateTime.now().truncatedTo(ChronoUnit.MILLIS);
    }

    /**
     * 坐标/缩放以最简数值输出：1120.0 -> 1120、1.00 -> 1、1.25 -> 1.25。
     * 使用 BigDecimal 避免 double 序列化产生 1120.0 这类与契约示例不一致的字面量。
     */
    private BigDecimal normalizeNumber(Double value) {
        if (value == null) {
            return BigDecimal.ZERO;
        }
        BigDecimal decimal = BigDecimal.valueOf(value).stripTrailingZeros();
        return decimal.scale() < 0 ? decimal.setScale(0) : decimal;
    }

    private String serializePayload(JsonNode payload) {
        if (payload == null || payload.isNull()) {
            return "{}";
        }
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("payload 序列化失败", ex);
        }
    }

    private JsonNode parsePayload(String payloadJson) {
        if (payloadJson == null || payloadJson.isBlank()) {
            return objectMapper.createObjectNode();
        }
        try {
            JsonNode node = objectMapper.readTree(payloadJson);
            return node != null && node.isObject() ? node : objectMapper.createObjectNode();
        } catch (JsonProcessingException ex) {
            return objectMapper.createObjectNode();
        }
    }

    private record InteractionOutcome(PetInteractionLog log, boolean duplicate) {
    }
}
