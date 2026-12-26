package com.healthcheck.ext.llm;

import java.util.List;
import java.util.Map;

/**
 * V2.0 多模型统一抽象：屏蔽 DeepSeek / 智谱（及其它 OpenAI 兼容服务）的协议、鉴权与错误码差异。
 */
public interface ILLMProvider {

    String providerCode();

    LlmCallResponse invokeStructured(LlmCallRequest request);

    LlmCallResponse invokeWithTools(LlmCallRequest request);

    ProviderHealth healthCheck(ExtProviderTarget target);

    record ExtProviderTarget(String providerCode, String baseUrl, String modelName, String apiKey,
                             int timeoutMs, int maxRetries, boolean allowPrivateEndpoints) {
        public ExtProviderTarget(String providerCode, String baseUrl, String modelName, String apiKey,
                                 int timeoutMs, int maxRetries) {
            this(providerCode, baseUrl, modelName, apiKey, timeoutMs, maxRetries, false);
        }
    }

    record LlmToolSpec(String name, String description, Map<String, Object> parameters) {
    }

    record LlmToolCall(String id, String name, String arguments) {
    }

    record LlmCallRequest(ExtProviderTarget target, String systemPrompt, String userPayload,
                          List<LlmToolSpec> tools) {
        public boolean withTools() {
            return tools != null && !tools.isEmpty();
        }
    }

    record LlmCallResponse(String content, String providerCode, String actualModelVersion,
                           List<LlmToolCall> toolCalls) {
    }

    record ProviderHealth(boolean healthy, String message, long latencyMs, String actualModelVersion) {
    }
}