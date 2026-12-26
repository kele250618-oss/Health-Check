package com.healthcheck.dto;

import java.util.List;

/**
 * 统一分页响应。列表类接口只返回当前页数据，避免把成千上万条记录一次性加载到浏览器。
 */
public record PageResponse<T>(List<T> items, long total, int page, int size, int totalPages) {
}
