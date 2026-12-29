package com.healthcheck.service;

import com.healthcheck.domain.Item;
import com.healthcheck.domain.RuleSet;
import java.math.BigDecimal;
import java.math.RoundingMode;

final class MeasurementPrecision {
    private MeasurementPrecision() {}

    static BigDecimal normalize(RuleSet rules, Item item, BigDecimal raw, boolean allowNonPositive) {
        if (raw == null) throw new IllegalArgumentException("原始值不能为空");
        if (raw.stripTrailingZeros().scale() > 2) throw new IllegalArgumentException("原始值最多保留两位小数");
        BigDecimal value = raw;
        if ("GB_2014".equals(rules.getCode())) {
            if (item == null || item.getDecimalPlaces() == null || "DERIVED".equals(item.getValueType())) {
                throw new IllegalArgumentException("缺少可录入的国标项目精度配置");
            }
            RoundingMode mode = "INTEGER".equals(item.getValueType()) ? RoundingMode.DOWN
                    : ("run50".equals(item.getCode()) || "shuttle_run_50x8".equals(item.getCode()))
                            ? RoundingMode.CEILING : RoundingMode.HALF_UP;
            value = raw.setScale(item.getDecimalPlaces(), mode);
        }
        if (!allowNonPositive && value.signum() <= 0) throw new IllegalArgumentException("原始值必须大于零");
        return value.setScale(2, RoundingMode.UNNECESSARY);
    }
}
