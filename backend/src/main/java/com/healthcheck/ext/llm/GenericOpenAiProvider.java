package com.healthcheck.ext.llm;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

@Component
public class GenericOpenAiProvider extends OpenAiCompatibleProvider {
    public GenericOpenAiProvider(ObjectMapper objectMapper) {
        super(objectMapper);
    }

    @Override
    public String providerCode() {
        return "openai-compatible";
    }
}