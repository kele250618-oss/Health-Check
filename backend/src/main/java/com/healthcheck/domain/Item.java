package com.healthcheck.domain;

import lombok.Data;

import java.time.LocalDateTime;

@Data
public class Item {
    private Long id;
    private String code;
    private String name;
    private String unit;
    private String category;
    private String description;
    /** 原始值类型：DECIMAL 小数 / INTEGER 整数 / DERIVED 派生指标。 */
    private String valueType;
    /** 录入或展示保留的小数位数（0~2）。 */
    private Integer decimalPlaces;
    /** 成绩方向：HIGHER_BETTER / LOWER_BETTER / TARGET_RANGE / NEUTRAL。 */
    private String direction;
    /** 是否允许录入 0 或负数（国标：坐位体前屈可为负，引体向上/仰卧起坐 0 次为有效成绩）。 */
    private Boolean allowNonPositive;
    /** 适用性别：ALL / MALE / FEMALE。 */
    private String sexScope;
    /** 适用学段：ALL 或 PRIMARY,JUNIOR,SENIOR,UNIVERSITY 组合。 */
    private String stageScope;
    /** 标准来源，例如《国家学生体质健康标准（2014年修订）》。 */
    private String standardSource;
    /** 项目字典展示顺序。 */
    private Integer displayOrder;
    private Boolean enabled;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}
