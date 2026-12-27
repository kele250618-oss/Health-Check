package com.healthcheck.service;

import com.healthcheck.domain.Batch;
import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.User;
import com.healthcheck.dto.AdminTeacherWorkloadResponse;
import com.healthcheck.dto.AnalyticsResponse;
import com.healthcheck.dto.BatchStats;
import com.healthcheck.mapper.BatchMapper;
import com.healthcheck.mapper.ClassMapper;
import com.healthcheck.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * FR-08 管理员只读聚合：按学期统计体测组织进度与教师工作量。
 * 只读取数据，不写审计、通知、成绩或其他业务数据；人数口径全部复用 BatchService.stats。
 */
@Service
@RequiredArgsConstructor
public class TeacherWorkloadService {

    private static final String TEACHER_ROLE = "TEACHER";
    private static final String NO_TERM_BATCH_NOTE = "所选学期暂无体测批次";
    private static final List<String> BASE_NOTES = List.of(
            "人数按批次累计，完成率为已测（当前已发布）人数/应测人数。",
            "教师工作量按批次创建人归属；管理员创建的批次不计入教师工作量，仅计入全校汇总。",
            "本页仅展示聚合计数，不展示学生个人明细，不作为教师绩效考核依据。"
    );

    private final BatchMapper batchMapper;
    private final UserMapper userMapper;
    private final ClassMapper classMapper;
    private final BatchService batchService;

    @Transactional(readOnly = true)
    public AdminTeacherWorkloadResponse teacherWorkload(String term) {
        String selectedTerm = normalizeTerm(term);
        List<Batch> allBatches = batchMapper.findAll();
        List<String> availableTerms = availableTerms(allBatches);
        List<Batch> scopedBatches = selectedTerm == null
                ? allBatches
                : allBatches.stream().filter(batch -> selectedTerm.equals(batch.getTerm())).toList();
        List<User> teacherAccounts = userMapper.findByRole(TEACHER_ROLE);

        if (selectedTerm != null && scopedBatches.isEmpty()) {
            return new AdminTeacherWorkloadResponse(
                    selectedTerm,
                    availableTerms,
                    new AdminTeacherWorkloadResponse.Summary(0, 0, 0, 0, 0, 0, 0, 0, null),
                    List.of(),
                    notes(true)
            );
        }

        Map<Long, TeacherAccumulator> accumulators = new LinkedHashMap<>();
        for (User teacher : teacherAccounts) {
            accumulators.put(teacher.getId(), new TeacherAccumulator(teacher));
        }

        int expectedCount = 0;
        int testedCount = 0;
        int exemptCount = 0;
        int pendingExemptionCount = 0;
        int pendingMakeupCount = 0;
        Set<Long> classIds = new HashSet<>();
        for (Batch batch : scopedBatches) {
            BatchStats stats = batchService.stats(batch.getId());
            expectedCount += stats.expectedCount();
            testedCount += stats.testedCount();
            exemptCount += stats.exemptCount();
            pendingExemptionCount += stats.pendingExemptionCount();
            pendingMakeupCount += stats.pendingMakeupCount();
            classIds.add(batch.getClassId());

            if (batch.getCreatedBy() != null) {
                TeacherAccumulator accumulator = accumulators.get(batch.getCreatedBy());
                if (accumulator != null) {
                    accumulator.add(batch, stats);
                }
            }
        }

        List<AdminTeacherWorkloadResponse.TeacherWorkload> teachers = new ArrayList<>();
        for (TeacherAccumulator accumulator : accumulators.values()) {
            List<String> authorizedClassNames = classMapper.findByMember(
                            accumulator.teacher.getId(), TEACHER_ROLE).stream()
                    .map(ClassEntity::getName)
                    .filter(Objects::nonNull)
                    .distinct()
                    .toList();
            teachers.add(new AdminTeacherWorkloadResponse.TeacherWorkload(
                    accumulator.teacher.getId(),
                    accumulator.teacher.getDisplayName(),
                    accumulator.teacher.getLogin(),
                    Boolean.TRUE.equals(accumulator.teacher.getEnabled()),
                    authorizedClassNames.size(),
                    authorizedClassNames,
                    accumulator.batchCount,
                    accumulator.classIds.size(),
                    accumulator.expectedCount,
                    accumulator.testedCount,
                    accumulator.exemptCount,
                    accumulator.pendingExemptionCount,
                    accumulator.pendingMakeupCount,
                    rate(accumulator.testedCount, accumulator.expectedCount)
            ));
        }
        teachers.sort(Comparator.comparingInt(AdminTeacherWorkloadResponse.TeacherWorkload::batchCount)
                .reversed()
                .thenComparing(AdminTeacherWorkloadResponse.TeacherWorkload::teacherId));

        AdminTeacherWorkloadResponse.Summary summary = new AdminTeacherWorkloadResponse.Summary(
                teacherAccounts.size(),
                scopedBatches.size(),
                classIds.size(),
                expectedCount,
                testedCount,
                exemptCount,
                pendingExemptionCount,
                pendingMakeupCount,
                rate(testedCount, expectedCount)
        );
        return new AdminTeacherWorkloadResponse(
                selectedTerm,
                availableTerms,
                summary,
                teachers,
                notes(false)
        );
    }

    private String normalizeTerm(String term) {
        if (term == null) {
            return null;
        }
        String trimmed = term.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private List<String> availableTerms(List<Batch> batches) {
        LinkedHashSet<String> terms = new LinkedHashSet<>();
        for (Batch batch : batches) {
            if (batch.getTerm() != null) {
                terms.add(batch.getTerm());
            }
        }
        return List.copyOf(terms);
    }

    private List<String> notes(boolean noTermBatches) {
        List<String> notes = new ArrayList<>(BASE_NOTES);
        if (noTermBatches) {
            notes.add(0, NO_TERM_BATCH_NOTE);
        }
        return List.copyOf(notes);
    }

    private AnalyticsResponse.Rate rate(int numerator, int denominator) {
        if (denominator <= 0) {
            return null;
        }
        BigDecimal value = BigDecimal.valueOf(numerator)
                .divide(BigDecimal.valueOf(denominator), 4, RoundingMode.HALF_UP);
        return new AnalyticsResponse.Rate(value, numerator, denominator);
    }

    private static final class TeacherAccumulator {
        private final User teacher;
        private int batchCount;
        private final Set<Long> classIds = new HashSet<>();
        private int expectedCount;
        private int testedCount;
        private int exemptCount;
        private int pendingExemptionCount;
        private int pendingMakeupCount;

        private TeacherAccumulator(User teacher) {
            this.teacher = teacher;
        }

        private void add(Batch batch, BatchStats stats) {
            batchCount++;
            classIds.add(batch.getClassId());
            expectedCount += stats.expectedCount();
            testedCount += stats.testedCount();
            exemptCount += stats.exemptCount();
            pendingExemptionCount += stats.pendingExemptionCount();
            pendingMakeupCount += stats.pendingMakeupCount();
        }
    }
}
