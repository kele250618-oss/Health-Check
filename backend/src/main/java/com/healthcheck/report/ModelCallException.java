package com.healthcheck.report;

public class ModelCallException extends RuntimeException {

    private final String reason;

    public ModelCallException(String reason, String message) {
        super(message);
        this.reason = reason;
    }

    public ModelCallException(String reason, String message, Throwable cause) {
        super(message, cause);
        this.reason = reason;
    }

    public String getReason() {
        return reason;
    }
}
