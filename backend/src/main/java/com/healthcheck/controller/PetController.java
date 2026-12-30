package com.healthcheck.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.healthcheck.dto.PetInteractionResultView;
import com.healthcheck.dto.PetStateView;
import com.healthcheck.service.PetService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 小析桌宠接口：当前登录用户维度的状态快照与交互日志。
 * <p>请求体以原始 JSON 接收并在 DTO 中做严格类型校验，以便把字段级错误统一汇总为
 * 422 VALIDATION_ERROR（而非 Jackson 类型错误导致的笼统 422）。</p>
 */
@RestController
@RequestMapping("/api/pet")
@RequiredArgsConstructor
public class PetController {

    private final PetService petService;

    /** 读取当前用户桌宠状态；首次访问返回默认快照（不落库）。 */
    @GetMapping("/state")
    public PetStateView getState() {
        return petService.getState();
    }

    /** 保存当前用户桌宠状态快照（按 user_id upsert）。 */
    @PostMapping("/state")
    public PetStateView saveState(@RequestBody JsonNode body) {
        return petService.saveState(body);
    }

    /** 记录一次桌宠交互（服务端权威亲密度增量 + idempotencyKey 幂等）。 */
    @PostMapping("/interactions")
    public PetInteractionResultView recordInteraction(@RequestBody JsonNode body) {
        return petService.recordInteraction(body);
    }
}
