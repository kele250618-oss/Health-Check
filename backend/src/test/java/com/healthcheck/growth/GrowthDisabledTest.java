package com.healthcheck.growth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * P0：扩展默认关闭（app.growth.enabled=false，与 application-test.yml 一致）。
 * 服务端所有 growth 接口必须返回 403 GROWTH_DISABLED，原有体测/登录接口保持可用。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GrowthDisabledTest {

    private static final String CSRF = "X-XSRF-TOKEN";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;

    private record Session(MockHttpSession session, String csrf) {
    }

    private JsonNode body(MvcResult r) throws Exception {
        return objectMapper.readTree(r.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private Session login(String login) throws Exception {
        MockHttpSession session = new MockHttpSession();
        MvcResult csrfResult = mockMvc.perform(get("/api/v1/auth/csrf").session(session)).andReturn();
        String token = body(csrfResult).get("token").asText();
        MvcResult result = mockMvc.perform(post("/api/v1/sessions").session(session).header(CSRF, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"login\":\"" + login + "\",\"password\":\"Demo@1234\"}")).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        MockHttpSession authed = (MockHttpSession) result.getRequest().getSession(false);
        MvcResult csrf2 = mockMvc.perform(get("/api/v1/auth/csrf").session(authed)).andReturn();
        return new Session(authed, body(csrf2).get("token").asText());
    }

    private void assertDisabled(Session s, String method, String path, String payload) throws Exception {
        MvcResult r;
        if ("GET".equals(method)) {
            r = mockMvc.perform(get(path).session(s.session)).andReturn();
        } else {
            var b = post(path).session(s.session).header(CSRF, s.csrf);
            if (payload != null) {
                b.contentType(MediaType.APPLICATION_JSON).content(payload);
            }
            r = mockMvc.perform(b).andReturn();
        }
        assertThat(r.getResponse().getStatus()).as("%s %s body=%s", method, path, r.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .isEqualTo(403);
        assertThat(body(r).path("code").asText()).isEqualTo("GROWTH_DISABLED");
    }

    @Test
    @DisplayName("开关关闭：状态接口可读且 enabled=false；全部 growth 接口 403 GROWTH_DISABLED；原有体测接口正常")
    void allGrowthEndpointsBlockedWhenDisabled() throws Exception {
        Session student = login("student_a");
        Session admin = login("admin");

        MvcResult status = mockMvc.perform(get("/api/v1/growth/status").session(student.session)).andReturn();
        assertThat(status.getResponse().getStatus()).isEqualTo(200);
        JsonNode node = body(status);
        assertThat(node.path("enabled").asBoolean()).isFalse();
        assertThat(node.path("growthModuleVisible").asBoolean()).isFalse();
        assertThat(node.path("featureSwitchNote").asText()).contains("GROWTH_ENABLED=false");

        assertDisabled(student, "GET", "/api/v1/growth/labels", null);
        assertDisabled(student, "GET", "/api/v1/growth/me/consents", null);
        assertDisabled(student, "POST", "/api/v1/growth/me/consents/PROFILE/grant", "{\"version\":\"v1\"}");
        assertDisabled(student, "POST", "/api/v1/growth/me/consents/PROFILE/withdraw", null);
        assertDisabled(student, "GET", "/api/v1/growth/me/profile", null);
        assertDisabled(student, "POST", "/api/v1/growth/me/profile/simulate", "{\"itemCode\":\"run50\",\"value\":7.99}");
        assertDisabled(student, "POST", "/api/v1/growth/me/plans/preview", "{\"focus\":\"run50\"}");
        assertDisabled(student, "POST", "/api/v1/growth/me/plans/confirm", "{\"previewId\":\"x\",\"idempotencyKey\":\"k\"}");
        assertDisabled(student, "GET", "/api/v1/growth/me/plans/current", null);
        assertDisabled(student, "POST", "/api/v1/growth/me/meals/recommend", "{\"mealType\":\"LUNCH\",\"budgetCents\":1000}");
        assertDisabled(student, "GET", "/api/v1/growth/me/reviews?weekStart=2026-12-21", null);
        assertDisabled(student, "POST", "/api/v1/growth/me/reviews/generate", "{\"weekStart\":\"2026-12-21\"}");
        assertDisabled(admin, "GET", "/api/v1/growth/teacher/templates", null);
        assertDisabled(admin, "GET", "/api/v1/growth/admin/dishes", null);
        assertDisabled(admin, "GET", "/api/v1/growth/teacher/classes/1/growth-summary?weekStart=2026-12-21", null);

        // 关闭开关不影响原有体测功能：学生可读自己的体测列表；教师端模板/汇总不可用不影响原班级接口
        MvcResult myTests = mockMvc.perform(get("/api/v1/me/tests").session(student.session)).andReturn();
        assertThat(myTests.getResponse().getStatus()).isEqualTo(200);
    }
}