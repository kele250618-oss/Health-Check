package com.healthcheck.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.healthcheck.domain.Item;
import com.healthcheck.domain.RuleSet;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class MeasurementPrecisionTest {

    private RuleSet gb() {
        RuleSet rules = new RuleSet();
        rules.setCode("GB_2014");
        return rules;
    }

    private Item item(String code, String valueType, int places, boolean allowNonPositive) {
        Item item = new Item();
        item.setCode(code);
        item.setValueType(valueType);
        item.setDecimalPlaces(places);
        item.setAllowNonPositive(allowNonPositive);
        return item;
    }

    @Test
    void jumpRetainsOneDecimalByHalfUp() {
        Item jump = item("jump", "DECIMAL", 1, false);
        assertThat(MeasurementPrecision.normalize(gb(), jump, new BigDecimal("273.9"), false))
                .isEqualByComparingTo("273.9");
        assertThat(MeasurementPrecision.normalize(gb(), jump, new BigDecimal("273.99"), false))
                .isEqualByComparingTo("274.0");
    }

    @Test
    void shuttleRunUsesNonZeroSecondDecimalCeiling() {
        Item shuttle = item("shuttle_run_50x8", "DECIMAL", 1, false);
        assertThat(MeasurementPrecision.normalize(gb(), shuttle, new BigDecimal("10.11"), false))
                .isEqualByComparingTo("10.2");
        assertThat(MeasurementPrecision.normalize(gb(), shuttle, new BigDecimal("10.10"), false))
                .isEqualByComparingTo("10.1");
    }

    @Test
    void integerCountItemsStillTruncate() {
        Item pullup = item("pullup", "INTEGER", 0, true);
        assertThat(MeasurementPrecision.normalize(gb(), pullup, new BigDecimal("19.9"), true))
                .isEqualByComparingTo("19");
    }
}
