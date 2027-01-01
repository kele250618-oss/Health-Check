package com.healthcheck.ext.controller;

import com.healthcheck.ext.service.AmapWeatherService;
import com.healthcheck.ext.service.ExtAssistantService;
import com.healthcheck.security.SecurityUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * 桌面 AI 小助手「小康」轻量接口：
 * - GET  /api/v1/ext/assistant/weather       高德 v3 天气后端代理（登录用户可用）
 * - GET  /api/v1/ext/assistant/daily-summary 当前登录学生的每日摘要（仅 STUDENT）
 * - POST /api/v1/ext/assistant/mood-hint     状态相关性参考提示（仅 STUDENT，支持纯规则回退）
 * - POST /api/v1/ext/assistant/chat          本人脱敏摘要的轻量对话问答（已登录用户，支持规则回退与红旗安全引导）
 * 鉴权与 CSRF 复用既有 Spring Security 会话机制；模型调用复用 ExtLlmRouterService。
 */
@RestController
@RequestMapping("/api/v1/ext/assistant")
public class ExtAssistantController {

    private final AmapWeatherService weatherService;
    private final ExtAssistantService assistantService;

    public ExtAssistantController(AmapWeatherService weatherService, ExtAssistantService assistantService) {
        this.weatherService = weatherService;
        this.assistantService = assistantService;
    }

    @GetMapping("/weather")
    public AmapWeatherService.WeatherView weather(
            @RequestParam(required = false) String adcode,
            @RequestParam(required = false) Double longitude,
            @RequestParam(required = false) Double latitude,
            @RequestParam(required = false) String coordinateSystem) {
        SecurityUtils.requireUser();
        if (longitude != null || latitude != null) {
            if (longitude == null || latitude == null) {
                throw com.healthcheck.common.ApiException.unprocessable(
                        "INVALID_COORDINATES", "请同时提供经纬度（longitude/latitude）");
            }
            return weatherService.weatherByLocation(longitude, latitude, coordinateSystem);
        }
        return weatherService.weather(adcode);
    }

    @GetMapping("/status")
    public ExtAssistantService.AssistantStatusView status() {
        return assistantService.assistantStatus();
    }

    @GetMapping("/daily-summary")
    public ExtAssistantService.DailySummaryView dailySummary() {
        return assistantService.dailySummary();
    }

    @PostMapping("/mood-hint")
    public ExtAssistantService.MoodHintView moodHint(
            @RequestBody(required = false) ExtAssistantService.MoodHintRequest request) {
        return assistantService.moodHint(request);
    }

    @PostMapping("/chat")
    public ExtAssistantService.ChatView chat(
            @RequestBody(required = false) ExtAssistantService.ChatRequest request) {
        return assistantService.chat(request);
    }
}