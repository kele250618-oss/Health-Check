package com.healthcheck.service;

import com.healthcheck.domain.ClassEntity;
import com.healthcheck.domain.Rule;
import com.healthcheck.domain.RuleSet;
import com.healthcheck.domain.User;
import com.healthcheck.mapper.RuleMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * 按“年级 + 性别”解析学生在本批次规则集中的分组编码。
 * 学生已维护 grade（UG1~UG4）与 sex（MALE/FEMALE），且规则集存在对应分组（如 UG1_M，国标大学组）时使用该分组；
 * 否则回退为班级分组（如 DEMO 演示规则）。
 */
@Service
@RequiredArgsConstructor
public class StudentGroupResolver {

    private final RuleMapper ruleMapper;

    public String resolve(ClassEntity classEntity, User student, RuleSet ruleSet) {
        if (student != null && student.getSex() != null && student.getGrade() != null && ruleSet != null) {
            String grade = student.getGrade().trim().toUpperCase();
            String sexCode = sexCode(student.getSex());
            String candidate = sexCode == null ? null : grade + "_" + sexCode;
            boolean exists = candidate != null && ruleMapper.findByRuleSetId(ruleSet.getId()).stream()
                    .map(Rule::getGroupCode)
                    .anyMatch(candidate::equals);
            if (exists) {
                return candidate;
            }
        }
        return classEntity.getGroupCode();
    }

    /** 国标大学组分组编码中的性别位：MALE→M、FEMALE→F（兼容已存单字母）。 */
    private String sexCode(String sex) {
        String s = sex.trim().toUpperCase();
        return switch (s) {
            case "MALE", "M", "男" -> "M";
            case "FEMALE", "F", "女" -> "F";
            default -> null;
        };
    }
}