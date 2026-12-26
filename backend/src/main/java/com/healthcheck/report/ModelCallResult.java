package com.healthcheck.report;

/**
 * 模型调用结果：content 为模型原始输出，provider / modelName 为实际应答的模型信息
 * （默认实现或测试桩未提供时可为 null，调用方应回退到配置的模型名）；
 * manual=true 表示本次调用由用户手动切换指定了该模型（单模型、不自动切换备用）。
 */
public record ModelCallResult(String content, String provider, String modelName, boolean manual) {

    public ModelCallResult(String content, String provider, String modelName) {
        this(content, provider, modelName, false);
    }
}