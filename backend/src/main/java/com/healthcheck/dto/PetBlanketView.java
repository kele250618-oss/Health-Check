package com.healthcheck.dto;

import java.math.BigDecimal;

/**
 * 小析桌宠小毯子状态视图。坐标以最简数值输出（整数不携带多余小数位）。
 */
public record PetBlanketView(BigDecimal x, BigDecimal y, boolean unlocked, boolean visible) {
}
