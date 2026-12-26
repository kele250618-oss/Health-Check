package com.healthcheck.report;

public interface ReportModelClient {

    /**
     * 调用大模型并返回原始文本。失败时抛出带有可区分原因编码的 ModelCallException。
     */
    String generate(String systemPrompt, String userPayload);

    /**
     * 与 generate 相同，但额外返回实际应答的模型信息（支持路由/备用模型切换的实现会覆盖此方法）。
     */
    default ModelCallResult generateWithMeta(String systemPrompt, String userPayload) {
        return new ModelCallResult(generate(systemPrompt, userPayload), null, null);
    }
}
