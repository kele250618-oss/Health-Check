package com.healthcheck.ext;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthcheck.config.AppProperties;
import com.healthcheck.ext.service.AmapClient;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class AmapPagingTest {
    @Test
    void pageLocalCountDoesNotHideLaterResults() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        var mapper = new ObjectMapper();
        var calls = new java.util.concurrent.atomic.AtomicInteger();
        server.createContext("/", exchange -> {
            calls.incrementAndGet();
            int start = exchange.getRequestURI().getQuery().contains("page_num=1") ? 0 : 25;
            // 第一个窗口内重复 P0，第二个窗口再次返回 P23。
            var pois = IntStream.range(start, Math.min(30, start + 25))
                    .map(i -> i == 0 ? 0 : i <= 24 ? i - 1 : i - 2)
                    .mapToObj(i -> mapper.createObjectNode().put("id", "P" + i)
                            .put("name", "Venue").put("location", "119.4,26.08")).toList();
            byte[] data = mapper.createObjectNode().put("status", "1").put("count", pois.size())
                    .set("pois", mapper.valueToTree(pois)).toString().getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, data.length);
            try (var out = exchange.getResponseBody()) { out.write(data); }
        });
        server.start();
        try {
            var props = new AppProperties();
            props.getExtV2().getAmap().setApiKey("fixture");
            props.getExtV2().getAmap().setBaseUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/");
            var client = new AmapClient(props, mapper);
            var search = java.util.UUID.randomUUID();
            for (int page = 1; page <= 6; page++) {
                var result = client.searchAround(119.4, 26.08, 3000, "", "", page, 5, 1, search);
                assertThat(result.lowerBound()).isEqualTo(page < 5);
                assertThat(result.total()).isEqualTo(page < 5 ? 24 : 28);
                assertThat(result.items()).hasSize(page == 6 ? 3 : 5);
                assertThat(result.items().get(0).poiId()).isEqualTo("P" + (page - 1) * 5);
            }
            assertThat(client.searchAround(119.4, 26.08, 3000, "", "", 1, 5, 1, search).total()).isEqualTo(28);
            assertThat(calls.get()).isEqualTo(2);
            client.searchAround(119.4, 26.08, 3000, "", "", 1, 5, 2, search);
            client.searchAround(119.4, 26.08, 5000, "", "", 1, 5, 1, search);
            client.searchAround(119.4, 26.08, 3000, "", "", 1, 5, 1, java.util.UUID.randomUUID());
            assertThat(calls.get()).isEqualTo(5);
        } finally {
            server.stop(0);
        }
    }
}
