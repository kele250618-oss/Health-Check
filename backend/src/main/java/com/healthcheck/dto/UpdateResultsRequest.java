package com.healthcheck.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public record UpdateResultsRequest(@NotNull(message = "results 不能为空") List<@Valid ResultInput> results) {
}
