package com.healthcheck.ext.llm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * OpenAI 兼容协议的共享 HTTP 实现；DeepSeek 与智谱均通过该协议调用 chat/completions。
 * 不记录、不打印 API Key。
 */
public abstract class OpenAiCompatibleProvider implements ILLMProvider {

    protected final ObjectMapper objectMapper;

    protected OpenAiCompatibleProvider(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    @Override
    public LlmCallResponse invokeStructured(LlmCallRequest request) {
        return call(request, true);
    }

    @Override
    public LlmCallResponse invokeWithTools(LlmCallRequest request) {
        if (!request.withTools()) {
            throw new LlmProviderException("TOOLS_MISSING", "invokeWithTools 需要至少一个工具定义", 0, false);
        }
        return call(request, false);
    }

    @Override
    public ProviderHealth healthCheck(ExtProviderTarget target) {
        long start = System.nanoTime();
        try {
            LlmCallRequest probe = new LlmCallRequest(target,
                    "你是连通性探针，只回复 OK。",
                    "ping",
                    null);
            HttpResponse<String> response = send(probe, false, 1);
            long ms = (System.nanoTime() - start) / 1_000_000;
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                return new ProviderHealth(true, "连通性校验通过（HTTP " + response.statusCode() + "）", ms,
                        target.modelName());
            }
            return new ProviderHealth(false, "HTTP " + response.statusCode(), ms, target.modelName());
        } catch (LlmProviderException ex) {
            long ms = (System.nanoTime() - start) / 1_000_000;
            return new ProviderHealth(false, ex.getMessage(), ms, target.modelName());
        } catch (Exception ex) {
            long ms = (System.nanoTime() - start) / 1_000_000;
            return new ProviderHealth(false, "探测失败：" + ex.getClass().getSimpleName(), ms, target.modelName());
        }
    }

    private LlmCallResponse call(LlmCallRequest request, boolean structured) {
        int maxAttempts = Math.max(1, Math.min(5, request.target().maxRetries() + 1));
        LlmProviderException last = null;
        for (int attempt = 0; attempt < maxAttempts; attempt++) {
            try {
                HttpResponse<String> response = send(request, structured, null);
                return parseResponse(response, request);
            } catch (LlmProviderException ex) {
                last = ex;
                if (!ex.isCircuitEligible() || attempt == maxAttempts - 1) {
                    throw ex;
                }
                try {
                    Thread.sleep(200L * (attempt + 1));
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    throw new LlmProviderException("TIMEOUT", "模型调用被中断", 0, true, ie);
                }
            }
        }
        throw last == null ? new LlmProviderException("MODEL_ERROR", "模型调用失败", 0, false) : last;
    }

    private HttpResponse<String> send(LlmCallRequest request, boolean structured, Integer maxTokens) {
        ExtProviderTarget target = request.target();
        if (target.apiKey() == null || target.apiKey().isBlank()) {
            throw new LlmProviderException("API_KEY_MISSING", "未配置模型 API Key", 0, false);
        }
        int timeoutMs = Math.max(1000, target.timeoutMs());
        try {
            com.healthcheck.ext.service.ExtEndpointGuard.validate(target.baseUrl(), target.allowPrivateEndpoints());
        } catch (IllegalArgumentException ex) {
            throw new LlmProviderException("INVALID_ENDPOINT", ex.getMessage(), 0, false, ex);
        }
        String endpoint = target.baseUrl().replaceAll("/+$", "") + "/chat/completions";
        try {
            HttpClient client = HttpClient.newBuilder()
                    .connectTimeout(Duration.ofMillis(timeoutMs))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build();
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("model", target.modelName());
            body.put("temperature", 0);
            body.put("stream", false);
            body.put("messages", List.of(
                    Map.of("role", "system", "content", request.systemPrompt()),
                    Map.of("role", "user", "content", request.userPayload())));
            if (maxTokens != null) {
                body.put("max_tokens", maxTokens);
            }
            if (request.withTools()) {
                List<Map<String, Object>> tools = new ArrayList<>();
                for (LlmToolSpec spec : request.tools()) {
                    Map<String, Object> function = new LinkedHashMap<>();
                    function.put("name", spec.name());
                    function.put("description", spec.description() == null ? "" : spec.description());
                    function.put("parameters", spec.parameters() == null ? Map.of("type", "object") : spec.parameters());
                    tools.add(Map.of("type", "function", "function", function));
                }
                body.put("tools", tools);
            } else if (structured && maxTokens == null) {
                body.put("response_format", Map.of("type", "json_object"));
            }
            applyProviderParams(body);
            String json = objectMapper.writeValueAsString(body);
            HttpRequest httpRequest = HttpRequest.newBuilder(URI.create(endpoint))
                    .timeout(Duration.ofMillis(timeoutMs))
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .header("Authorization", "Bearer " + target.apiKey())
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            return client.send(httpRequest, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (HttpTimeoutException ex) {
            throw new LlmProviderException("TIMEOUT", "模型调用超时", 0, true, ex);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new LlmProviderException("TIMEOUT", "模型调用被中断", 0, true, ex);
        } catch (java.io.IOException ex) {
            throw new LlmProviderException("NETWORK_ERROR", "模型服务网络异常", 0, true, ex);
        } catch (IllegalArgumentException ex) {
            throw new LlmProviderException("INVALID_ENDPOINT", "模型 Endpoint 不合法", 0, false, ex);
        } catch (LlmProviderException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new LlmProviderException("MODEL_ERROR", "模型调用失败：" + ex.getClass().getSimpleName(), 0, false, ex);
        }
    }

    /**
     * 子类可向请求体追加供应商特有参数（例如智谱的 reasoning_effort）；默认不追加。
     */
    protected void applyProviderParams(Map<String, Object> body) {
    }

    private LlmCallResponse parseResponse(HttpResponse<String> response, LlmCallRequest request) {
        int status = response.statusCode();
        String body = response.body() == null ? "" : response.body();
        if (status < 200 || status >= 300) {
            String errorCode = extractErrorCode(body);
            String detail = extractErrorMessage(body);
            String message = "模型服务返回 HTTP " + status
                    + (errorCode.isBlank() ? "" : "（" + errorCode + "）")
                    + (detail.isBlank() ? "" : "：" + detail);
            String reason;
            boolean eligible;
            if ("1308".equals(errorCode) || "1310".equals(errorCode)) {
                reason = "QUOTA_EXCEEDED";
                eligible = false;
            } else if (status == 429) {
                reason = "RATE_LIMITED";
                eligible = true;
            } else if (status >= 500) {
                reason = "SERVER_ERROR";
                eligible = true;
            } else if (status == 401 || status == 403) {
                reason = "AUTH_ERROR";
                eligible = false;
            } else if (status == 402) {
                reason = "INSUFFICIENT_BALANCE";
                eligible = false;
            } else {
                reason = "HTTP_ERROR";
                eligible = false;
            }
            throw new LlmProviderException(reason, message, status, eligible);
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode message = root.path("choices").path(0).path("message");
            String content = message.path("content").isTextual() ? message.path("content").asText() : "";
            List<LlmToolCall> toolCalls = new ArrayList<>();
            JsonNode calls = message.path("tool_calls");
            if (calls.isArray()) {
                for (JsonNode call : calls) {
                    String id = call.path("id").asText("");
                    JsonNode fn = call.path("function");
                    toolCalls.add(new LlmToolCall(id, fn.path("name").asText(""),
                            fn.path("arguments").isTextual() ? fn.path("arguments").asText() : fn.path("arguments").toString()));
                }
            }
            if (content.isBlank() && toolCalls.isEmpty()) {
                throw new LlmProviderException("EMPTY_RESPONSE", "模型返回内容为空", status, false);
            }
            String version = root.path("model").isTextual() && !root.path("model").asText().isBlank()
                    ? root.path("model").asText() : request.target().modelName();
            return new LlmCallResponse(content, request.target().providerCode(), version, List.copyOf(toolCalls));
        } catch (LlmProviderException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new LlmProviderException("INVALID_RESPONSE", "模型响应不是合法 JSON", status, false, ex);
        }
    }

    private String extractErrorCode(String body) {
        if (body == null || body.isBlank()) {
            return "";
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode codeNode = root.path("error").path("code");
            if (codeNode.isMissingNode() || codeNode.isNull()) {
                codeNode = root.path("code");
            }
            return codeNode.isMissingNode() || codeNode.isNull() ? "" : codeNode.asText("").trim();
        } catch (Exception ex) {
            return "";
        }
    }

    private String extractErrorMessage(String body) {
        if (body == null || body.isBlank()) {
            return "";
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            String msg = root.path("error").path("message").asText("");
            if (msg.isBlank()) {
                msg = root.path("message").asText("");
            }
            if (msg.isBlank()) {
                msg = body;
            }
            return msg.length() > 200 ? msg.substring(0, 200) : msg;
        } catch (Exception ex) {
            String compact = body.replaceAll("\\s+", " ").trim();
            return compact.length() > 200 ? compact.substring(0, 200) : compact;
        }
    }
}