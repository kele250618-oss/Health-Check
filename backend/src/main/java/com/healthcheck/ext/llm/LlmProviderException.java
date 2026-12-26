package com.healthcheck.ext.llm;

/**
 * 模型调用异常：区分 HTTP 状态与失败类型，供脱敏审计、熔断器与热切换判断使用。
 */
public class LlmProviderException extends RuntimeException {

    private final String reason;
    private final int httpStatus;
    private final boolean circuitEligible;

    public LlmProviderException(String reason, String message, int httpStatus, boolean circuitEligible) {
        super(message);
        this.reason = reason;
        this.httpStatus = httpStatus;
        this.circuitEligible = circuitEligible;
    }

    public LlmProviderException(String reason, String message, int httpStatus, boolean circuitEligible, Throwable cause) {
        super(message, cause);
        this.reason = reason;
        this.httpStatus = httpStatus;
        this.circuitEligible = circuitEligible;
    }

    public String getReason() {
        return reason;
    }

    public int getHttpStatus() {
        return httpStatus;
    }

    public boolean isCircuitEligible() {
        return circuitEligible;
    }
}