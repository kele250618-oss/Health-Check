package com.healthcheck.ext.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import java.util.List;
import static org.assertj.core.api.Assertions.assertThat;

class ChatExpressionTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void acceptsAllFifteenCombinations() {
        for (String emotion : List.of("neutral", "happy", "angry", "sad", "surprised")) {
            for (int level = 1; level <= 3; level++) {
                var node = mapper.createObjectNode().put("emotion", emotion).put("intensity", level);
                assertThat(ChatExpression.parse(node)).isEqualTo(new ChatExpression(emotion, level));
            }
        }
    }

    @Test
    void rejectsUnknownActionsAndInvalidLevels() throws Exception {
        for (String level : List.of("0", "4", "1.5", "4294967298", "\"3\"", "null", "true")) {
            var node = mapper.readTree("{\"emotion\":\"happy\",\"intensity\":" + level + "}");
            assertThat(ChatExpression.parse(node)).isEqualTo(ChatExpression.DEFAULT);
        }
        assertThat(ChatExpression.parse(mapper.createObjectNode().put("emotion", "run").put("intensity", 3)))
                .isEqualTo(ChatExpression.DEFAULT);
        assertThat(ChatExpression.parse(mapper.createObjectNode())).isEqualTo(ChatExpression.DEFAULT);
    }
}
