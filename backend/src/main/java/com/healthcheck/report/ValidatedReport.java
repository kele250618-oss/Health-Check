package com.healthcheck.report;

public record ValidatedReport(String focus, String strength, java.util.List<String> facts, String tip, String summary) {

    public record Result(boolean valid, String reason, String detail, ValidatedReport report) {
        public static Result ok(ValidatedReport report) {
            return new Result(true, null, null, report);
        }

        public static Result fail(String reason, String detail) {
            return new Result(false, reason, detail, null);
        }
    }
}
