package com.healthcheck.dto;

/** 受理申诉并创建更正修订后的返回：申诉最新状态与新建修订 id。 */
public record ScoreAppealAcceptResponse(ScoreAppealView appeal, Long revisionTestId) {
}
