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

    @Test
    void fullAddressIncludesProvinceCityDistrictAndStreet() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        var mapper = new ObjectMapper();
        server.createContext("/", exchange -> {
            var pois = mapper.createArrayNode();
            pois.add(mapper.createObjectNode().put("id", "P1").put("name", "南平场馆")
                    .put("location", "118.177,26.641").put("pname", "福建省").put("cityname", "南平市")
                    .put("adname", "延平区").put("address", "滨江中路461号黄金大厦F2层"));
            pois.add(mapper.createObjectNode().put("id", "P2").put("name", "北京场馆")
                    .put("location", "118.178,26.642").put("pname", "北京市").put("cityname", "北京市")
                    .put("adname", "朝阳区").put("address", "建国路1号"));
            pois.add(mapper.createObjectNode().put("id", "P3").put("name", "已带区县前缀")
                    .put("location", "118.179,26.643").put("pname", "福建省").put("cityname", "南平市")
                    .put("adname", "延平区").put("address", "延平区滨江中路2号"));
            pois.add(mapper.createObjectNode().put("id", "P4").put("name", "仅详细地址")
                    .put("location", "118.180,26.644").put("address", "测试路3号"));
            byte[] data = mapper.createObjectNode().put("status", "1").put("count", pois.size())
                    .set("pois", pois).toString().getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, data.length);
            try (var out = exchange.getResponseBody()) { out.write(data); }
        });
        server.start();
        try {
            var props = new AppProperties();
            props.getExtV2().getAmap().setApiKey("fixture");
            props.getExtV2().getAmap().setBaseUrl("http://127.0.0.1:" + server.getAddress().getPort() + "/");
            var client = new AmapClient(props, mapper);
            var items = client.searchAround(118.177, 26.641, 3000, "", "", 1, 10, 1, java.util.UUID.randomUUID()).items();
            assertThat(items).extracting(AmapClient.RawPoi::address).containsExactly(
                    "福建省南平市延平区滨江中路461号黄金大厦F2层",
                    "北京市朝阳区建国路1号",
                    "福建省南平市延平区滨江中路2号",
                    "测试路3号");
        } finally {
            server.stop(0);
        }
    }
}
