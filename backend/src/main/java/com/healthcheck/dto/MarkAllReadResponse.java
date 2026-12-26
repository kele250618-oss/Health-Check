package com.healthcheck.dto;

/** 全部已读响应：返回本次标记的条数。 */
public record MarkAllReadResponse(int marked) {
}
