package com.healthcheck.ext.llm;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.util.Map;

@Component
public class ZhipuProvider extends OpenAiCompatibleProvider {
    /**
     * 智谱 GLM-5.3-Flash 为始终思考的推理模型，默认思考档位下达标 JSON 生成可能需要 60~110 秒；
     * 设为 low 档位可显著降低延迟（实测连通性探测 1.7s → 0.9s），输出仍由既有规则校验兜底。
     */
    private static final Map<String, Object> REASONING_EFFORT_LOW = Map.of("reasoning_effort", "low");

    public ZhipuProvider(ObjectMapper objectMapper) {
        super(objectMapper);
    }

    @Override
    public String providerCode() {
        return "zhipu";
    }

    @Override
    protected void applyProviderParams(Map<String, Object> body) {
        body.putAll(REASONING_EFFORT_LOW);
    }
}