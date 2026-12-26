package com.healthcheck.ext.llm;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

@Component
public class DeepSeekProvider extends OpenAiCompatibleProvider {
    public DeepSeekProvider(ObjectMapper objectMapper) {
        super(objectMapper);
    }

    @Override
    public String providerCode() {
        return "deepseek";
    }
}