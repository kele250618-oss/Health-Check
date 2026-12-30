package com.healthcheck.dto;

/**
 * 状态保存请求中的小毯子快照（仅当请求携带 blanket 对象时存在）。
 */
public record PetBlanketRequest(double x, double y, boolean unlocked, boolean visible) {
}
