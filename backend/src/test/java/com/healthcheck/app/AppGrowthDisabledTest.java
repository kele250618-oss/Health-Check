package com.healthcheck.app;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * APP-01 一期：GROWTH_ENABLED=false 时小程序侧的功能开关口径。
 * 登录与身份接口仍可用；状态接口返回 enabled=false（供首页展示“未启用”）；训练适配接口统一 403 GROWTH_DISABLED。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class AppGrowthDisabledTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;
    @Autowired
    private Flyway flyway;

    @BeforeAll
    void migrate() {
        flyway.clean();
        flyway.migrate();
    }

    private String json(Object value) throws Exception {
        return objectMapper.writeValueAsString(value);
    }

    private JsonNode body(MvcResult r) throws Exception {
        return objectMapper.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    @Test
    @DisplayName("GROWTH_ENABLED=false：登录可用、status 返回 enabled=false、训练接口 403 GROWTH_DISABLED")
    void growthDisabledKeepsAuthAndBlocksTraining() throws Exception {
        Map<String, Object> login = new LinkedHashMap<>();
        login.put("login", "student_a");
        login.put("password", "Demo@1234");
        login.put("clientType", "H5");
        login.put("deviceId", "disabled-test");
        MvcResult loginResult = mockMvc.perform(post("/api/v1/app/auth/student/login")
                .contentType(MediaType.APPLICATION_JSON).content(json(login))).andReturn();
        assertThat(loginResult.getResponse().getStatus()).isEqualTo(200);
        String token = body(loginResult).path("accessToken").asText();
        assertThat(token).isNotBlank();

        MvcResult me = mockMvc.perform(get("/api/v1/app/me").header("Authorization", "Bearer " + token)).andReturn();
        assertThat(me.getResponse().getStatus()).isEqualTo(200);
        assertThat(body(me).path("growthEnabled").asBoolean()).isFalse();

        MvcResult status = mockMvc.perform(get("/api/v1/app/student/growth/status")
                .header("Authorization", "Bearer " + token)).andReturn();
        assertThat(status.getResponse().getStatus()).isEqualTo(200);
        JsonNode statusBody = body(status);
        assertThat(statusBody.path("enabled").asBoolean()).isFalse();
        assertThat(statusBody.path("growthModuleVisible").asBoolean()).isFalse();

        for (String path : new String[]{"/api/v1/app/student/growth/consents",
                "/api/v1/app/student/growth/plans/current",
                "/api/v1/app/student/growth/plans/calendar",
                "/api/v1/app/student/growth/logs"}) {
            MvcResult blocked = mockMvc.perform(get(path).header("Authorization", "Bearer " + token)).andReturn();
            assertThat(blocked.getResponse().getStatus()).as("path %s: %s", path,
                    blocked.getResponse().getContentAsString(StandardCharsets.UTF_8)).isEqualTo(403);
            assertThat(body(blocked).path("code").asText()).isEqualTo("GROWTH_DISABLED");
        }

        MvcResult logBlocked = mockMvc.perform(post("/api/v1/app/student/growth/sessions/1/log")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(json(Map.of("outcome", "DONE", "actualMinutes", 10, "rpe", 5)))).andReturn();
        assertThat(logBlocked.getResponse().getStatus()).isEqualTo(403);
        assertThat(body(logBlocked).path("code").asText()).isEqualTo("GROWTH_DISABLED");
    }
}
