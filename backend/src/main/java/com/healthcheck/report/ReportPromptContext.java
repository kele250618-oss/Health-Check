package com.healthcheck.report;

import java.math.BigDecimal;
import java.util.List;

public record ReportPromptContext(String groupCode,
                                  List<Fact> facts,
                                  List<Change> changes,
                                  List<Tip> tips) {

    public record Fact(String factCode, String itemCode, String itemName, BigDecimal points) {
    }

    public record Change(String factCode, String itemCode, String itemName, BigDecimal delta) {
    }

    public record Tip(String code, String itemCode, String title, String content) {
    }
}
