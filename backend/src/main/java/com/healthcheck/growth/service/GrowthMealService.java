package com.healthcheck.growth.service;

import com.healthcheck.common.ApiException;
import com.healthcheck.common.FieldErrorItem;
import com.healthcheck.config.AppProperties;
import com.healthcheck.growth.domain.Dish;
import com.healthcheck.growth.domain.MealOffer;
import com.healthcheck.growth.domain.MealSelection;
import com.healthcheck.growth.dto.MealDtos;
import com.healthcheck.growth.mapper.DishMapper;
import com.healthcheck.growth.mapper.MealOfferMapper;
import com.healthcheck.growth.mapper.MealSelectionMapper;
import com.healthcheck.security.SecurityUser;
import com.healthcheck.service.AuditService;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.TemporalAdjusters;
import java.time.DayOfWeek;
import java.util.*;

@Service
@RequiredArgsConstructor
public class GrowthMealService {

    private static final int RECENT_DAYS = 7;

    private final GrowthAccessService accessService;
    private final AppProperties appProperties;
    private final DishMapper dishMapper;
    private final MealOfferMapper offerMapper;
    private final MealSelectionMapper selectionMapper;
    private final AuditService auditService;
    private final Clock clock;

    // ------------------------------------------------------------------ 学生：推荐 / 换菜 / 记录选择

    public MealDtos.MealRecommendationResponse recommend(SecurityUser student, MealDtos.MealQueryRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_NUTRITION);
        ValidatedQuery q = validateQuery(request == null ? null : request.date(), request == null ? null : request.mealType(),
                request == null ? null : request.budgetCents(), request == null ? null : request.allergens(),
                request == null ? null : request.avoidDishCodes());
        List<MealOffer> offers = offerMapper.findOffers(q.date(), q.mealType());
        List<MealRecommender.OfferInput> inputs = offers.stream().map(this::toInput).toList();
        Map<Long, Integer> repeat = recentRepeat(student.getId(), q.date());
        MealRecommender.Criteria criteria = new MealRecommender.Criteria(q.budgetCents(), q.allergens(), q.avoid(), validHours(), LocalDateTime.now(clock));
        int maxResults = request == null || request.maxResults() == null ? 5 : request.maxResults();
        MealRecommender.Recommendation rec = MealRecommender.recommend(inputs, criteria, repeat, maxResults);
        List<MealDtos.MealComboView> combos = new ArrayList<>();
        int rank = 1;
        for (MealRecommender.Combo combo : rec.combos()) {
            combos.add(toComboView(combo, rank++, q.allergens()));
        }
        List<String> excluded = summarizeRejected(rec.rejected());
        List<String> notices = notices();
        return new MealDtos.MealRecommendationResponse(q.date(), q.mealType(),
                GrowthLabels.label(GrowthLabels.MEAL_TYPE_LABELS, q.mealType()), q.budgetCents(),
                MealRecommender.yuan(q.budgetCents()), rec.feasible(), rec.message(),
                rec.missingGroups(),
                rec.missingGroups().stream().map(g -> GrowthLabels.label(GrowthLabels.FOOD_GROUP_LABELS, g)).toList(),
                combos,
                rec.filteredOffers().stream().map(o -> toItemView(o, q.allergens())).toList(),
                excluded, notices);
    }

    public MealDtos.MealSwapResponse swap(SecurityUser student, MealDtos.MealSwapRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_NUTRITION);
        if (request == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少换菜请求");
        }
        ValidatedQuery q = validateQuery(request.date(), request.mealType(), request.budgetCents(),
                request.allergens(), request.avoidDishCodes());
        List<Long> lockedIds = request.lockedOfferIds() == null ? List.of() : request.lockedOfferIds();
        if (lockedIds.size() != 2 || request.replaceOfferId() == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "换菜需锁定两道菜并指定一道要替换的菜",
                    List.of(new FieldErrorItem("lockedOfferIds", "需恰好锁定两道菜，并指定 replaceOfferId")));
        }
        Set<Long> distinct = new HashSet<>(lockedIds);
        distinct.add(request.replaceOfferId());
        if (distinct.size() != 3) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "锁定的菜品与替换菜品不能重复",
                    List.of(new FieldErrorItem("lockedOfferIds", "菜品不能重复")));
        }
        List<MealOffer> freshAll = offerMapper.findOffers(q.date(), q.mealType());
        Map<Long, MealOffer> freshById = new LinkedHashMap<>();
        freshAll.forEach(o -> freshById.put(o.getId(), o));
        List<MealRecommender.OfferInput> locked = new ArrayList<>();
        for (Long id : lockedIds) {
            MealOffer o = freshById.get(id);
            if (o == null) {
                return new MealDtos.MealSwapResponse(false, "锁定菜品在当前餐次已不可供应（可能已下架或售罄）。", null,
                        List.of("锁定菜品不在当前在售列表中"), List.of(), notices());
            }
            locked.add(toInput(o));
        }
        MealOffer replacedOffer = freshById.get(request.replaceOfferId());
        MealRecommender.OfferInput replaced = replacedOffer == null ? null : toInput(replacedOffer);
        if (replaced == null) {
            return new MealDtos.MealSwapResponse(false, "被替换的菜品在当前餐次已不可供应，请重新选择。", null,
                    List.of("被替换菜品不在当前在售列表中"), List.of(), notices());
        }
        List<MealRecommender.OfferInput> inputs = freshAll.stream().map(this::toInput).toList();
        MealRecommender.Criteria criteria = new MealRecommender.Criteria(q.budgetCents(), q.allergens(), q.avoid(), validHours(), LocalDateTime.now(clock));
        MealRecommender.SwapResult result = MealRecommender.swap(inputs, locked, replaced, criteria, recentRepeat(student.getId(), q.date()));
        List<String> excluded = new ArrayList<>();
        for (MealRecommender.OfferInput o : inputs) {
            if (o.offerId().equals(request.replaceOfferId())) continue;
            String reason = MealRecommender.hardRejectReason(o, criteria);
            if (reason != null) {
                excluded.add(o.dishName() + "：" + reason.split("\\|", 2)[1]);
            }
        }
        if (!result.feasible()) {
            return new MealDtos.MealSwapResponse(false, result.message(), null, result.reasons(), excluded, notices());
        }
        return new MealDtos.MealSwapResponse(true,
                "已将「" + replaced.dishName() + "」替换为「" + result.combo().items().stream()
                        .filter(i -> !locked.contains(i)).map(MealRecommender.OfferInput::dishName).findFirst().orElse("新菜品")
                        + "」，并重新校验整餐（食物组、预算、供应状态与忌口）。",
                toComboView(result.combo(), 1, q.allergens()), List.of(), excluded, notices());
    }

    @Transactional
    public Map<String, Object> select(SecurityUser student, MealDtos.MealSelectionRequest request) {
        accessService.requireEnabled();
        accessService.requireConsent(student.getId(), GrowthLabels.P_NUTRITION);
        if (request == null || request.date() == null || request.mealType() == null || request.offerIds() == null
                || request.offerIds().isEmpty() || request.offerIds().size() > 4) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请选择 1 至 4 道菜品后再记录",
                    List.of(new FieldErrorItem("offerIds", "菜品数量需为 1 至 4")));
        }
        String mealType = request.mealType().trim().toUpperCase();
        if (!GrowthLabels.MEAL_TYPE_LABELS.containsKey(mealType)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "未知的餐次类型",
                    List.of(new FieldErrorItem("mealType", "未知的餐次类型")));
        }
        List<MealOffer> offers = offerMapper.findRawByIds(request.offerIds());
        if (offers.size() != new HashSet<>(request.offerIds()).size()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "所选菜品不存在",
                    List.of(new FieldErrorItem("offerIds", "包含不存在的供应记录")));
        }
        for (MealOffer o : offers) {
            if (!o.getOfferDate().equals(request.date()) || !o.getMealType().equals(mealType)) {
                throw ApiException.unprocessable("VALIDATION_ERROR", "所选菜品不属于该日期与餐次",
                        List.of(new FieldErrorItem("offerIds", "菜品与所选日期/餐次不一致")));
            }
        }
        MealSelection selection = new MealSelection();
        selection.setStudentId(student.getId());
        selection.setOfferDate(request.date());
        selection.setMealType(mealType);
        List<Long> ids = new ArrayList<>(new LinkedHashSet<>(request.offerIds()));
        StringBuilder sb = new StringBuilder();
        for (Long id : ids) {
            if (sb.length() > 0) sb.append(',');
            sb.append(id);
        }
        selection.setOfferIds(sb.toString());
        selectionMapper.insert(selection);
        return Map.of("recorded", true, "selectionId", selection.getId());
    }

    // ------------------------------------------------------------------ 管理端：菜品与供应

    public List<Dish> listDishes() {
        accessService.requireEnabled();
        accessService.requireStaff();
        return dishMapper.listAll();
    }

    @Transactional
    public Dish createDish(SecurityUser staff, MealDtos.DishRequest request) {
        accessService.requireEnabled();
        requireAdmin(staff);
        Dish dish = new Dish();
        applyDishRequest(dish, request, true);
        try {
            dishMapper.insert(dish);
        } catch (DataIntegrityViolationException ex) {
            throw ApiException.conflict("DISH_CODE_EXISTS", "菜品编码已存在");
        }
        auditService.log(staff.getId(), "GROWTH_DISH_CREATE", "dish", dish.getId(), dish.getCode());
        return dishMapper.findById(dish.getId());
    }

    @Transactional
    public Dish updateDish(SecurityUser staff, Long id, MealDtos.DishRequest request) {
        accessService.requireEnabled();
        requireAdmin(staff);
        Dish dish = dishMapper.findByIdForUpdate(id);
        if (dish == null) {
            throw ApiException.notFound("DISH_NOT_FOUND", "菜品不存在");
        }
        applyDishRequest(dish, request, false);
        int expected = request.expectedLockVersion() == null ? dish.getLockVersion() : request.expectedLockVersion();
        int updated = dishMapper.update(dish, expected);
        if (updated == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "菜品信息已被其他操作更新，请刷新后重试");
        }
        auditService.log(staff.getId(), "GROWTH_DISH_UPDATE", "dish", id, dish.getCode());
        return dishMapper.findById(id);
    }

    private void applyDishRequest(Dish dish, MealDtos.DishRequest r, boolean create) {
        if (r == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少菜品内容");
        }
        List<FieldErrorItem> errors = new ArrayList<>();
        if (create) {
            if (r.code() == null || r.code().isBlank() || r.code().length() > 40) {
                errors.add(new FieldErrorItem("code", "菜品编码不能为空且不超过 40 个字符"));
            } else {
                dish.setCode(r.code().trim().toUpperCase());
            }
        }
        if (r.name() == null || r.name().isBlank()) {
            errors.add(new FieldErrorItem("name", "菜品名称不能为空"));
        } else {
            dish.setName(r.name().trim());
        }
        if (r.stall() == null || r.stall().isBlank()) {
            errors.add(new FieldErrorItem("stall", "档口不能为空"));
        } else {
            dish.setStall(r.stall().trim());
        }
        String group = r.foodGroup() == null ? null : r.foodGroup().trim().toUpperCase();
        if (group == null || !GrowthLabels.FOOD_GROUP_LABELS.containsKey(group)) {
            errors.add(new FieldErrorItem("foodGroup", "食物组仅支持 STAPLE、PROTEIN、VEGETABLE、MIXED"));
        } else {
            dish.setFoodGroup(group);
        }
        Set<String> mapping = new LinkedHashSet<>();
        if (r.groupMapping() != null) {
            for (String g : r.groupMapping()) {
                if (g != null && !g.isBlank()) mapping.add(g.trim().toUpperCase());
            }
        }
        if ("MIXED".equals(group)) {
            mapping.retainAll(List.of("STAPLE", "PROTEIN", "VEGETABLE"));
            if (mapping.size() < 2) {
                errors.add(new FieldErrorItem("groupMapping", "复合菜需映射至少两个基础食物组（STAPLE/PROTEIN/VEGETABLE）"));
            }
            dish.setGroupMapping(String.join(",", mapping));
        } else {
            dish.setGroupMapping(null);
        }
        if (r.ingredients() == null || r.ingredients().isBlank()) {
            errors.add(new FieldErrorItem("ingredients", "配料不能为空"));
        } else {
            dish.setIngredients(r.ingredients().trim());
        }
        Set<String> allergens = new LinkedHashSet<>();
        if (r.allergens() != null) {
            for (String a : r.allergens()) {
                if (a == null || a.isBlank()) continue;
                String code = a.trim().toUpperCase();
                if (!GrowthLabels.ALLERGEN_LABELS.containsKey(code) && !"NONE".equals(code)) {
                    errors.add(new FieldErrorItem("allergens", "未知的过敏原编码：" + code));
                } else if (!"NONE".equals(code)) {
                    allergens.add(code);
                }
            }
        }
        dish.setAllergens(allergens.isEmpty() ? "NONE" : String.join(",", allergens));
        dish.setAllergenInfoComplete(r.allergenInfoComplete() == null ? Boolean.TRUE : r.allergenInfoComplete());
        String cross = r.crossContact() == null ? "NONE" : r.crossContact().trim().toUpperCase();
        if (!GrowthLabels.CROSS_CONTACT_LABELS.containsKey(cross)) {
            errors.add(new FieldErrorItem("crossContact", "交叉接触信息仅支持 NONE、SHARED_EQUIPMENT、UNKNOWN"));
        } else {
            dish.setCrossContact(cross);
        }
        applyDishNutrition(dish, r, errors);
        dish.setEnabled(r.enabled() == null ? Boolean.TRUE : r.enabled());
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "菜品信息不符合要求", errors);
        }
    }

    /** 每份营养成分表：可整体不维护（全部留空）；维护时能量/蛋白质/脂肪/碳水化合物必填，钠与参考重量可选；最多 1 位小数。 */
    private void applyDishNutrition(Dish dish, MealDtos.DishRequest r, List<FieldErrorItem> errors) {
        Integer serving = r.servingSizeG();
        if (serving != null && (serving < 0 || serving > 2000)) {
            errors.add(new FieldErrorItem("servingSizeG", "每份参考重量需为 0~2000 克之间的整数"));
            serving = null;
        }
        BigDecimal energy = checkNutrition(errors, "energyKcal", "能量", r.energyKcal(), 5000);
        BigDecimal protein = checkNutrition(errors, "proteinG", "蛋白质", r.proteinG(), 500);
        BigDecimal fat = checkNutrition(errors, "fatG", "脂肪", r.fatG(), 500);
        BigDecimal carb = checkNutrition(errors, "carbG", "碳水化合物", r.carbG(), 500);
        BigDecimal sodium = checkNutrition(errors, "sodiumMg", "钠", r.sodiumMg(), 20000);
        boolean anyCoreRequested = r.energyKcal() != null || r.proteinG() != null || r.fatG() != null || r.carbG() != null;
        boolean coreCompleteRequested = r.energyKcal() != null && r.proteinG() != null && r.fatG() != null && r.carbG() != null;
        if (anyCoreRequested && !coreCompleteRequested) {
            errors.add(new FieldErrorItem("nutrition",
                    "营养成分表需同时填写能量、蛋白质、脂肪与碳水化合物（钠、每份参考重量可选）；不维护请全部留空"));
        } else if (!anyCoreRequested && r.sodiumMg() != null) {
            errors.add(new FieldErrorItem("nutrition", "填写钠之前需先填写能量、蛋白质、脂肪与碳水化合物"));
        }
        dish.setServingSizeG(serving);
        dish.setEnergyKcal(energy);
        dish.setProteinG(protein);
        dish.setFatG(fat);
        dish.setCarbG(carb);
        dish.setSodiumMg(sodium);
    }

    private BigDecimal checkNutrition(List<FieldErrorItem> errors, String field, String label, BigDecimal value, int max) {
        if (value == null) {
            return null;
        }
        if (value.signum() < 0 || value.compareTo(BigDecimal.valueOf(max)) > 0) {
            errors.add(new FieldErrorItem(field, label + "需为 0~" + max + " 之间的数值"));
            return null;
        }
        if (value.stripTrailingZeros().scale() > 1) {
            errors.add(new FieldErrorItem(field, label + "最多保留 1 位小数"));
            return null;
        }
        return value.setScale(1, RoundingMode.HALF_UP);
    }

    public List<MealOffer> listOffers(LocalDate date, String mealType) {
        accessService.requireEnabled();
        accessService.requireStaff();
        LocalDate d = date == null ? LocalDate.now(clock) : date;
        String mt = mealType == null || mealType.isBlank() ? "LUNCH" : mealType.trim().toUpperCase();
        if (!GrowthLabels.MEAL_TYPE_LABELS.containsKey(mt)) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "未知的餐次类型",
                    List.of(new FieldErrorItem("mealType", "未知的餐次类型")));
        }
        return offerMapper.findOffers(d, mt);
    }

    @Transactional
    public MealOffer createOffer(SecurityUser staff, MealDtos.MealOfferRequest request) {
        accessService.requireEnabled();
        requireAdmin(staff);
        if (request == null || request.dishId() == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "请选择菜品",
                    List.of(new FieldErrorItem("dishId", "菜品不能为空")));
        }
        Dish dish = dishMapper.findById(request.dishId());
        if (dish == null) {
            throw ApiException.notFound("DISH_NOT_FOUND", "菜品不存在");
        }
        List<FieldErrorItem> errors = new ArrayList<>();
        LocalDate date = request.offerDate() == null ? LocalDate.now(clock) : request.offerDate();
        String mealType = request.mealType() == null ? "LUNCH" : request.mealType().trim().toUpperCase();
        if (!GrowthLabels.MEAL_TYPE_LABELS.containsKey(mealType)) {
            errors.add(new FieldErrorItem("mealType", "未知的餐次类型"));
        }
        if (request.priceCents() == null || request.priceCents() < 0 || request.priceCents() > 100000) {
            errors.add(new FieldErrorItem("priceCents", "价格（分）需为 0 至 100000 的整数"));
        }
        String status = request.status() == null ? "ON_SALE" : request.status().trim().toUpperCase();
        if (!"ON_SALE".equals(status) && !"SOLD_OUT".equals(status)) {
            errors.add(new FieldErrorItem("status", "供应状态仅支持 ON_SALE 或 SOLD_OUT"));
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "供应信息不符合要求", errors);
        }
        MealOffer offer = new MealOffer();
        offer.setDishId(dish.getId());
        offer.setOfferDate(date);
        offer.setMealType(mealType);
        offer.setStall(request.stall() == null || request.stall().isBlank() ? dish.getStall() : request.stall().trim());
        offer.setPriceCents(request.priceCents());
        offer.setStatus(status);
        offer.setVerifiedAt(LocalDateTime.now(clock));
        offer.setVerifiedBy(staff.getId());
        try {
            offerMapper.insert(offer);
        } catch (DataIntegrityViolationException ex) {
            throw ApiException.conflict("OFFER_EXISTS", "该菜品在当日该餐次该档口的供应记录已存在，请直接修改");
        }
        auditService.log(staff.getId(), "GROWTH_OFFER_CREATE", "meal_offer", offer.getId(), "CREATE");
        return offerMapper.findById(offer.getId());
    }

    @Transactional
    public MealOffer updateOffer(SecurityUser staff, Long id, MealDtos.MealOfferRequest request) {
        accessService.requireEnabled();
        requireAdmin(staff);
        MealOffer offer = offerMapper.findRawByIdForUpdate(id);
        if (offer == null) {
            throw ApiException.notFound("OFFER_NOT_FOUND", "供应记录不存在");
        }
        if (request == null) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "缺少供应信息");
        }
        List<FieldErrorItem> errors = new ArrayList<>();
        int price = request.priceCents() == null ? offer.getPriceCents() : request.priceCents();
        if (price < 0 || price > 100000) {
            errors.add(new FieldErrorItem("priceCents", "价格（分）需为 0 至 100000 的整数"));
        }
        String status = request.status() == null ? offer.getStatus() : request.status().trim().toUpperCase();
        if (!"ON_SALE".equals(status) && !"SOLD_OUT".equals(status)) {
            errors.add(new FieldErrorItem("status", "供应状态仅支持 ON_SALE 或 SOLD_OUT"));
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "供应信息不符合要求", errors);
        }
        LocalDateTime verifiedAt = Boolean.TRUE.equals(request.reverify()) ? LocalDateTime.now(clock) : offer.getVerifiedAt();
        int expected = request.expectedLockVersion() == null ? offer.getLockVersion() : request.expectedLockVersion();
        int updated = offerMapper.update(id, price, status, verifiedAt, staff.getId(), expected);
        if (updated == 0) {
            throw ApiException.conflict("VERSION_CONFLICT", "供应记录已被其他操作更新，请刷新后重试");
        }
        auditService.log(staff.getId(), "GROWTH_OFFER_UPDATE", "meal_offer", id, status);
        return offerMapper.findById(id);
    }

    // ------------------------------------------------------------------ 内部工具

    private record ValidatedQuery(LocalDate date, String mealType, int budgetCents, Set<String> allergens,
                                  Set<String> avoid) {
    }

    private ValidatedQuery validateQuery(LocalDate date, String mealTypeRaw, Integer budgetCents, List<String> allergens,
                                         List<String> avoidDishCodes) {
        List<FieldErrorItem> errors = new ArrayList<>();
        LocalDate d = date == null ? LocalDate.now(clock) : date;
        String mealType = mealTypeRaw == null ? "LUNCH" : mealTypeRaw.trim().toUpperCase();
        if (!GrowthLabels.MEAL_TYPE_LABELS.containsKey(mealType)) {
            errors.add(new FieldErrorItem("mealType", "餐次仅支持 BREAKFAST、LUNCH、DINNER"));
        }
        if (budgetCents == null) {
            errors.add(new FieldErrorItem("budgetCents", "请填写本次预算（单位：分）"));
        } else if (budgetCents < 100 || budgetCents > 100000) {
            errors.add(new FieldErrorItem("budgetCents", "预算需在 1.00 元至 1000.00 元之间"));
        }
        Set<String> allergenSet = new LinkedHashSet<>();
        if (allergens != null) {
            for (String a : allergens) {
                if (a == null || a.isBlank()) continue;
                String code = a.trim().toUpperCase();
                if (!GrowthLabels.ALLERGEN_LABELS.containsKey(code)) {
                    errors.add(new FieldErrorItem("allergens", "未知的过敏原编码：" + code));
                } else {
                    allergenSet.add(code);
                }
            }
        }
        Set<String> avoid = new LinkedHashSet<>();
        if (avoidDishCodes != null) {
            for (String c : avoidDishCodes) {
                if (c != null && !c.isBlank()) avoid.add(c.trim().toUpperCase());
            }
        }
        if (!errors.isEmpty()) {
            throw ApiException.unprocessable("VALIDATION_ERROR", "选餐条件不符合要求", errors);
        }
        return new ValidatedQuery(d, mealType, budgetCents, allergenSet, avoid);
    }

    private void requireAdmin(SecurityUser user) {
        if (!"ADMIN".equals(user.getRole())) {
            throw ApiException.forbidden("FORBIDDEN", "仅系统管理员可维护食堂菜品与供应");
        }
    }

    private int validHours() {
        return Math.max(1, appProperties.getGrowth().getOfferVerifyValidHours());
    }

    private Map<Long, Integer> recentRepeat(Long studentId, LocalDate date) {
        List<String> strings = selectionMapper.findRecentOfferIdStrings(studentId, date.minusDays(RECENT_DAYS - 1L));
        Map<Long, Integer> repeats = new HashMap<>();
        if (strings == null || strings.isEmpty()) {
            return repeats;
        }
        List<Long> ids = new ArrayList<>();
        for (String s : strings) {
            if (s == null) continue;
            for (String part : s.split(",")) {
                try {
                    ids.add(Long.parseLong(part.trim()));
                } catch (NumberFormatException ignored) {
                    // 忽略异常格式
                }
            }
        }
        if (ids.isEmpty()) {
            return repeats;
        }
        for (MealOffer offer : offerMapper.findRawByIds(ids)) {
            repeats.merge(offer.getDishId(), 1, Integer::sum);
        }
        return repeats;
    }

    private MealRecommender.OfferInput toInput(MealOffer o) {
        Set<String> groups = new LinkedHashSet<>();
        if ("MIXED".equals(o.getFoodGroup()) && o.getGroupMapping() != null && !o.getGroupMapping().isBlank()) {
            groups.addAll(GrowthPlanService.splitCodes(o.getGroupMapping()));
        } else {
            groups.add(o.getFoodGroup());
        }
        Set<String> allergens = new LinkedHashSet<>();
        if (o.getAllergens() != null && !o.getAllergens().isBlank() && !"NONE".equalsIgnoreCase(o.getAllergens())) {
            allergens.addAll(GrowthPlanService.splitCodes(o.getAllergens()));
        }
        return new MealRecommender.OfferInput(o.getId(), o.getDishId(), o.getDishCode(), o.getDishName(), o.getStall(),
                o.getMealType(), o.getPriceCents(), o.getStatus(), Boolean.TRUE.equals(o.getDishEnabled()), o.getVerifiedAt(),
                o.getFoodGroup(), groups, o.getIngredients(), allergens,
                Boolean.TRUE.equals(o.getAllergenInfoComplete()), o.getCrossContact(), toNutrition(o));
    }

    private MealDtos.NutritionView toNutrition(MealOffer o) {
        if (o.getEnergyKcal() == null && o.getProteinG() == null && o.getFatG() == null
                && o.getCarbG() == null && o.getSodiumMg() == null && o.getServingSizeG() == null) {
            return null;
        }
        return new MealDtos.NutritionView(o.getServingSizeG(), o.getEnergyKcal(), o.getProteinG(), o.getFatG(),
                o.getCarbG(), o.getSodiumMg());
    }

    private MealDtos.MealItemView toItemView(MealRecommender.OfferInput o, Set<String> declaredAllergens) {
        List<String> covers = new ArrayList<>(o.coversGroups());
        covers.sort(Comparator.comparingInt(MealRecommender.REQUIRED_GROUPS::indexOf));
        List<String> coversLabels = covers.stream().map(g -> GrowthLabels.label(GrowthLabels.FOOD_GROUP_LABELS, g)).toList();
        List<String> allergens = new ArrayList<>(o.allergens());
        Collections.sort(allergens);
        List<String> allergenLabels = allergens.stream().map(a -> GrowthLabels.label(GrowthLabels.ALLERGEN_LABELS, a)).toList();
        String caveat = "";
        if (!o.allergenInfoComplete()) {
            caveat = "过敏原信息不完整，如有过敏请现场核实";
        } else if ("SHARED_EQUIPMENT".equals(o.crossContact())) {
            caveat = "共用厨具，可能交叉接触，请现场核实";
        } else if ("UNKNOWN".equals(o.crossContact())) {
            caveat = "交叉接触信息未知，请现场核实";
        }
        return new MealDtos.MealItemView(o.offerId(), o.dishId(), o.dishCode(), o.dishName(), o.stall(), o.mealType(),
                o.priceCents(), o.foodGroup(), GrowthLabels.label(GrowthLabels.FOOD_GROUP_LABELS, o.foodGroup()),
                covers, coversLabels, allergens, allergenLabels, o.allergenInfoComplete(), o.crossContact(),
                GrowthLabels.label(GrowthLabels.CROSS_CONTACT_LABELS, o.crossContact()), o.verifiedAt(), caveat,
                o.nutrition());
    }

    private MealDtos.MealComboView toComboView(MealRecommender.Combo combo, int rank, Set<String> declaredAllergens) {
        List<MealDtos.MealItemView> items = combo.items().stream().map(o -> toItemView(o, declaredAllergens)).toList();
        List<String> cautions = new ArrayList<>();
        for (MealDtos.MealItemView item : items) {
            if (item.caveat() != null && !item.caveat().isBlank()) {
                cautions.add("「" + item.dishName() + "」：" + item.caveat());
            }
        }
        List<String> coveredLabels = combo.coveredGroups().stream()
                .map(g -> GrowthLabels.label(GrowthLabels.FOOD_GROUP_LABELS, g)).toList();
        String explanation = "覆盖" + String.join("、", coveredLabels) + " 共 " + combo.coveredGroupCount() + " 类食物组；总价 "
                + MealRecommender.yuan(combo.totalPriceCents()) + "；近期重复次数（近 " + RECENT_DAYS + " 天记录）为 "
                + combo.repeatCount() + "。";
        return new MealDtos.MealComboView(rank, items, combo.totalPriceCents(), MealRecommender.yuan(combo.totalPriceCents()),
                combo.coveredGroupCount(), combo.coveredGroups(), coveredLabels, explanation, cautions);
    }

    private List<String> summarizeRejected(List<MealRecommender.Rejected> rejected) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (MealRecommender.Rejected r : rejected) {
            counts.merge(r.reasonText(), 1, Integer::sum);
        }
        List<String> list = new ArrayList<>();
        counts.forEach((k, v) -> list.add(k + "：" + v + " 项"));
        return list;
    }

    private List<String> notices() {
        return List.of(
                "预算与忌口仅用于本次请求筛选，不保存、不写入地址栏或日志，也不会发送给外部模型。",
                "推荐仅依据模拟菜单的供应状态、价格、食物组与过敏原信息筛选，不保证无过敏风险，请在档口现场再次核实。",
                "系统不根据 BMI、体测成绩或打卡量生成热量缺口、减重目标或补剂建议。");
    }
}